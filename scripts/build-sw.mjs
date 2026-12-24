// Post-build: writes dist/sw.js with a precache list of every built file,
// so the whole site (all tools) works offline after the first visit.
//
// Two tiers (TOOL-29): CORE (pages, shell, small chunks) is cached during install, so the
// worker activates quickly; LATER (big engine chunks such as pdf.js, fontkit, SVGO) is
// fetched in the background once a page asks for it ('warm' message), and on first use.
// Budgets below fail the build if the offline copy grows past them.
//
// Languages (#66): everyone gets the shared files and the English pages. Pages and messages in
// another language are a list of their own, saved once someone opens a page in it. English stays
// because pages that aren't translated yet are read in English, offline too.
// The cache name is a hash of the file list + contents, so each deploy
// gets a fresh cache and old ones are deleted on activate.
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { join, relative, sep } from 'node:path';
import { LANGUAGES, prefixOf } from '../packages/tools/src/i18n/languages.js';

// TB_DIST=dist-langs is the copy with the test language (npm run build:langs).
const RELEASE = !process.env.TB_DIST;
const DIST = new URL(`../${process.env.TB_DIST ?? 'dist'}/`, import.meta.url).pathname;
// Saved for everyone, whatever page they open first: the language of a one-language copy (scripts/one-language.mjs).
const START = process.env.TB_START_LANGUAGE;
const PREFIXES = [...LANGUAGES.map((l) => prefixOf(l.code).slice(1)).filter(Boolean), 'en-xa'];
/** 'es' for es/about/index.html and _astro/i18n.es.merge-pdf.x1y2.js, 'all' for what every other language needs. */
const languageOf = (rel) => {
  const first = /^_astro\/i18n\.([\w-]+)\./.exec(rel)?.[1] ?? rel.split('/')[0];
  return first === 'all' && rel.startsWith('_astro/') ? 'all' : PREFIXES.find((p) => p === first);
};
// vendor/qpdf (1.3 MB WASM) is only for Protect/Unlock PDF, and vendor/fonts/*.ttf (~30 MB of
// Noto chunks) only for non-Latin text in PDF tools: both cached on first use, not up front.
// vendor/ort (the 28 MB on-device AI engine) is cached on first use too. models/ never goes
// through this cache: AI tools keep models in OPFS themselves (TOOL-106). vendor/heif and
// vendor/libraw (the HEIC and RAW decoders, TOOL-129) are cached on first use as well.
const SKIP = [/^vendor\/pdfjs\/(cmaps|wasm|iccs)\//, /^vendor\/qpdf\//, /^vendor\/ort\//, /^vendor\/tesseract\//, /^vendor\/avif\//, /^vendor\/heif\//, /^vendor\/libraw\//, /^models\//, /^vendor\/fonts\/.*\.ttf$/, /^og\//, /^screenshots\//, /^[0-9a-f]{32}\.txt$/, /^sw\.js$/, /^CNAME$/, /^robots\.txt$/, /^sitemap.*\.xml$/, /\.map$/, /(^|\/)LICENSE[^/]*$/, /^third-party-licenses\.txt$/];
// Files larger than this are cached on first use instead of up front.
const MAX_PRECACHE_BYTES = 2 * 1024 * 1024;
// Non-page files at least this big go in the background tier.
const LATER_MIN_BYTES = 150 * 1024;
const CORE_BUDGET = 10 * 1024 * 1024; // raw bytes; pages are most of it (~65 KB each, ~10 KB gzipped)
const TOTAL_BUDGET = 20 * 1024 * 1024;
const LANGUAGE_BUDGET = 8 * 1024 * 1024; // one language's own pages and messages; the test language's are 5.7 MB

async function walk(dir) {
  const out = [];
  for (const e of await readdir(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) out.push(...(await walk(p)));
    else out.push(p);
  }
  return out;
}

// The test language (docs/i18n.md) is for `npm run build:langs`, never for a release.
if (RELEASE && (existsSync(join(DIST, 'en-xa')) || (await readdir(join(DIST, '_astro'))).some((f) => f.startsWith('test-language')))) {
  console.error('sw.js: dist/ has the test language (en-XA). Build without PUBLIC_TB_TEST_LANG.');
  process.exit(1);
}

const hash = createHash('sha256');
const urls = [];
const later = [];
/** Per language: what is saved on top of the rest. */
const languages = {};
let coreBytes = 0;
let laterBytes = 0;
const sizes = [];
for (const file of (await walk(DIST)).sort()) {
  const rel = relative(DIST, file).split(sep).join('/');
  if (SKIP.some((re) => re.test(rel))) continue;
  const buf = await readFile(file);
  if (buf.length > MAX_PRECACHE_BYTES) continue;
  hash.update(rel).update(buf);
  // Serve directory-style URLs: tools/foo/index.html -> /tools/foo/
  const url = '/' + rel.replace(/(^|\/)index\.html$/, '$1');
  const language = languageOf(rel);
  if (language) {
    const l = (languages[language] ??= { urls: [], bytes: 0 });
    l.urls.push(url);
    l.bytes += buf.length;
    continue;
  }
  sizes.push([buf.length, url]);
  if (buf.length >= LATER_MIN_BYTES && !rel.endsWith('.html')) { later.push(url); laterBytes += buf.length; }
  else { urls.push(url); coreBytes += buf.length; }
}
const mb = (n) => (n / 1048576).toFixed(2) + ' MB';
if (coreBytes > CORE_BUDGET || coreBytes + laterBytes > TOTAL_BUDGET) {
  const top = sizes.sort((a, b) => b[0] - a[0]).slice(0, 10).map(([n, u]) => `  ${(n / 1024).toFixed(0).padStart(6)} KB  ${u}`).join('\n');
  console.error(`sw.js: offline copy over budget: core ${mb(coreBytes)} (budget ${mb(CORE_BUDGET)}), total ${mb(coreBytes + laterBytes)} (budget ${mb(TOTAL_BUDGET)}).\nLargest files:\n${top}\nSee TOOL-29: move big, rarely used files to cache-on-use (SKIP) or raise the budget deliberately.`);
  process.exit(1);
}
// Only languages with pages count: a language being worked on has messages but no pages yet.
const all = languages.all ?? { urls: [], bytes: 0 };
for (const [l, { urls: own, bytes }] of Object.entries(languages)) {
  if (!own.includes(`/${l}/`)) { delete languages[l]; continue; }
  languages[l] = { urls: [...own, ...all.urls], bytes: bytes + all.bytes };
  if (languages[l].bytes > LANGUAGE_BUDGET) {
    console.error(`sw.js: offline copy over budget: ${l} adds ${mb(languages[l].bytes)} (budget ${mb(LANGUAGE_BUDGET)} per language).`);
    process.exit(1);
  }
}
const version = hash.digest('hex').slice(0, 12);

const sw = `// Generated by scripts/build-sw.mjs — do not edit.
const CACHE = 'tb-${version}';
const PRECACHE = ${JSON.stringify(urls)};
const LATER = ${JSON.stringify(later)};
const BYTES = ${coreBytes + laterBytes};
// Other languages by the start of their addresses: { es: { urls, bytes } }.
const LANGUAGES = ${JSON.stringify(languages)};

const languageOf = (url) => { const l = new URL(url).pathname.split('/')[1]; return LANGUAGES[l] ? l : ''; };

self.addEventListener('install', (e) => {
  // Cache files one by one so a single failed request can't block the install.
  e.waitUntil(
    savedLanguages()
      .then((saved) => fill(PRECACHE.concat(...saved.map((l) => LANGUAGES[l].urls))))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('tb-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

/** Fetches whatever of these isn't cached yet. */
async function fill(urls) {
  const c = await caches.open(CACHE);
  const missing = [];
  for (const u of urls) if (!(await c.match(u))) missing.push(u);
  await Promise.allSettled(missing.map((u) => c.add(u)));
}

/** Languages an earlier version had saved, so an update keeps them. */
async function savedLanguages() {
  const out = [];
  for (const l of Object.keys(LANGUAGES)) if (${START ? `l === '${START}' || ` : ''}await caches.match('/' + l + '/')) out.push(l);
  return out;
}

/** How much is saved, for a page in this language. */
async function status(language) {
  const own = LANGUAGES[language] || { urls: [], bytes: 0 };
  const c = await caches.open(CACHE);
  const urls = PRECACHE.concat(LATER, own.urls);
  let have = 0;
  for (const u of urls) if (await c.match(u)) have++;
  return { type: 'tb:offline', have, total: urls.length, bytes: BYTES + own.bytes };
}

/** A page for someone offline: as saved, or the English one, or "not found". */
async function offlinePage(req) {
  const options = { ignoreSearch: true, ignoreVary: true };
  const l = languageOf(req.url);
  return (await caches.match(req, options))
    || (l && (await caches.match(new URL(req.url).pathname.slice(l.length + 1), options)))
    || (await caches.match('/404.html')) || Response.error();
}

self.addEventListener('message', (e) => {
  const language = e.source ? languageOf(e.source.url) : '';
  if (e.data === 'warm') e.waitUntil(fill(LATER.concat(language ? LANGUAGES[language].urls : [])));
  else if (e.data === 'status') e.waitUntil(status(language).then((s) => e.source && e.source.postMessage(s)));
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin) return;
  // AI models: the tool downloads them (with Range resumes) into its own storage.
  if (url.pathname.startsWith('/models/')) return;

  // Pages: network first so updates show up, cache as offline fallback.
  if (req.mode === 'navigate') {
    e.respondWith(
      fetch(req)
        .then((res) => { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); return res; })
        .catch(() => offlinePage(req)),
    );
    return;
  }

  // Assets: cache first (filenames are content-hashed), fill cache on miss.
  e.respondWith(
    caches.match(req, { ignoreSearch: true, ignoreVary: true }).then((hit) =>
      hit ||
      fetch(req).then((res) => {
        if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); }
        return res;
      }),
    ),
  );
});
`;
await writeFile(join(DIST, 'sw.js'), sw);
console.log(`sw.js: ${urls.length} core files (${mb(coreBytes)}) + ${later.length} in the background (${mb(laterBytes)}), cache ${version}`);
for (const [l, { urls: own, bytes }] of Object.entries(languages)) console.log(`sw.js: ${l} adds ${own.length} files (${mb(bytes)})`);
