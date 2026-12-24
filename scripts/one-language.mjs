#!/usr/bin/env node
// Turns a finished build into the copy for one language's self-hosted image (docs/i18n.md, #73):
// that language plus English, opening in that language. Changes dist/ in place.
//
//   npm run build:selfhost && node scripts/one-language.mjs es   (the Dockerfile's SITE_LANGUAGE does this)
//   node scripts/one-language.mjs --list                         every language that gets an image
//
// The pages, the picker's links and the hashed files stay as they were built. This takes out the other
// languages, adds a line to the start page, and writes a new sw.js. It stops if any trace of another
// language is left, so a change to the markup can't slip through.
import { readdir, readFile, rm, utimes, writeFile } from 'node:fs/promises';
import { join, relative } from 'node:path';
import { LANGUAGES, prefixOf } from '../packages/tools/src/i18n/languages.js';

const live = LANGUAGES.filter((l) => l.live && l.code !== 'en');
/** 'pt-br': the tag's ending, the address and the start of its file names. */
const slugOf = (l) => prefixOf(l.code).slice(1);
const [asked] = process.argv.slice(2);
if (asked === '--list') {
  console.log(live.map(slugOf).join('\n'));
  process.exit(0);
}
const own = live.find((l) => slugOf(l) === asked?.toLowerCase());
if (!own) {
  console.error(`one-language: "${asked ?? ''}" is not a live language. Choose one of: ${live.map(slugOf).join(', ')}`);
  process.exit(1);
}
const others = live.filter((l) => l !== own);
const DIST = new URL(`../${process.env.TB_DIST ?? 'dist'}/`, import.meta.url).pathname;

// ---------- Files of the other languages ----------

const chunks = await readdir(join(DIST, '_astro'));
for (const l of others) {
  await rm(join(DIST, slugOf(l)), { recursive: true });
  for (const f of chunks.filter((f) => f.startsWith(`i18n.${slugOf(l)}.`))) await rm(join(DIST, '_astro', f));
}

// ---------- Links to them ----------

const each = (make) => (text) => others.reduce((t, l) => t.replace(...make(l.code, slugOf(l))), text);
const steps = [
  // <head>: this page in other languages.
  each((code) => [new RegExp(`<link rel="alternate" hreflang="${code}"[^>]*>`, 'g'), '']),
  // The picker, and the note that offers a language (src/components/Language*.astro).
  each((code) => [new RegExp(`<li><a class="tb-lang-link"[^>]* data-lang-choice="${code}"[^>]*>[^<]*</a></li>`, 'g'), '']),
  each((code) => [new RegExp(`<section class="tb-offer" lang="${code}".*?</section>`, 'gs'), '']),
  // The list in Settings, in the properties of its component.
  each((code) => [new RegExp(`,\\[0,\\{&quot;code&quot;:\\[0,&quot;${code}&quot;\\][^{}]*\\}\\]`, 'g'), '']),
  // 404.html: each language's block, and its words for the scripts.
  each((_, slug) => [new RegExp(`<div data-missing="/${slug}/".*?(?=<div data-missing=|<script>)`, 'gs'), '']),
  (html) => html.replace(/(const own = )(\[\{"home":.*\])(;\n)/, (_, start, list, end) =>
    start + JSON.stringify(JSON.parse(list).filter((o) => !others.some((l) => l.code === o.code))).replaceAll('<', '\\u003c') + end),
  // News about another language: its title stays, without the link.
  each((_, slug) => [new RegExp(`<a href="/${slug}/">([^<]*)</a>`, 'g'), '$1']),
];
const sitemap = [
  each((_, slug) => [new RegExp(`<url><loc>[^<]*//[^/<]+/${slug}/.*?</url>`, 'gs'), '']),
  each((code) => [new RegExp(`<xhtml:link rel="alternate" hreflang="${code}"[^>]*/>`, 'g'), '']),
];
const LEFT = others.flatMap((l) => [
  new RegExp(`(["';]|//[^/"'<>]+)/${slugOf(l)}/`), // an address, also in properties (&quot;) and in full
  new RegExp(`(hreflang|lang|data-offer|data-lang-choice)="${l.code}"`),
  new RegExp(`\\\\?"(code|language)\\\\?":\\\\?"${l.code}\\\\?"|&quot;code&quot;:\\[0,&quot;${l.code}&quot;`),
]);

// ---------- The start page ----------

// `/` stays the English home page, so every English page keeps its links. It goes on to the language's
// own, unless the person came from a page of this site (the picker, the name in the header) or picked
// English before. In the page, not a redirect by the server: this also works offline and in the
// installed app, and the back button skips it. Only at `/`: offline, sw.js can show this page elsewhere.
const START = `<script>if (location.pathname === '/' && !document.referrer.startsWith(location.origin + '/')) {
  let kept; try { kept = localStorage.getItem('tb-lang'); } catch { /* blocked */ }
  if (kept !== 'en') { document.documentElement.style.visibility = 'hidden'; location.replace('/${slugOf(own)}/' + location.search + location.hash); }
}</script>`;

const problems = [];
for (const entry of await readdir(DIST, { recursive: true, withFileTypes: true })) {
  if (!entry.isFile()) continue;
  const file = join(entry.parentPath, entry.name);
  const rel = relative(DIST, file);
  if (/^(_astro|vendor|models)\//.test(rel)) continue;
  if (/\.html$|^sitemap.*\.xml$/.test(rel)) {
    const before = await readFile(file, 'utf8');
    let text = (rel.endsWith('.xml') ? sitemap : steps).reduce((t, step) => step(t), before);
    if (rel === 'index.html') text = text.replace('<head>', `<head>${START}`);
    if (text !== before) await writeFile(file, text);
    for (const re of LEFT) if (re.test(text)) problems.push(`${rel}: ${re.exec(text)[0]}`);
    if (rel === 'index.html' && !text.includes(START)) problems.push('index.html: no <head>');
  }
  // The server compares only dates ("not modified since"), so someone changing between `latest` and a
  // language image at the same address would keep the old pages and the old sw.js. It sends no date
  // for a file from 1970, and always sends the file.
  await utimes(file, 0, 0);
}
if (problems.length) {
  console.error(`one-language: other languages are still in the ${own.code} copy:\n${problems.slice(0, 20).map((p) => `  ${p}`).join('\n')}`);
  process.exit(1);
}

// The offline copy: only what is left, and always this language, because the start page is in it.
process.env.TB_START_LANGUAGE = slugOf(own);
await import('./build-sw.mjs');
await utimes(join(DIST, 'sw.js'), 0, 0);
console.log(`one-language: ${own.name} and English`);
