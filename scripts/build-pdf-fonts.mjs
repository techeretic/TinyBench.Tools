// Builds the Unicode fonts that PDF tools fall back to when text can't be drawn with the
// built-in Helvetica (non-Latin scripts: Devanagari, Arabic, CJK, Cyrillic, ...).
//
// Source: Noto Sans from @fontsource, which ships each family as small per-script /
// per-frequency WOFF2 chunks. pdf-lib's fontkit can't subset WOFF2, so each chunk is
// decompressed to TTF here. <publicDir>/vendor/fonts/manifest-<weight>.json lists, in priority
// order, every chunk with the code points it adds over earlier chunks; src/lib/pdf-fonts.ts
// reads it and downloads only the chunks a piece of text needs.
// Output is git-ignored; files that already exist are reused, so only the first run is slow.
import { readFile, writeFile, mkdir, access, readdir, rm } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname } from 'node:path';
import { pathToFileURL } from 'node:url';

const require = createRequire(import.meta.url);
const fontkit = require('@pdf-lib/fontkit');
const { decompress } = require('wawoff2');

// Priority order: the first chunk that has a glyph wins. Noto Sans (Latin, Greek, Cyrillic,
// Vietnamese) first, then Indic and other scripts, then CJK (SC for Han, JP for kana, KR for Hangul).
const FAMILIES = [
  'noto-sans', 'noto-sans-devanagari', 'noto-sans-bengali', 'noto-sans-gujarati', 'noto-sans-gurmukhi',
  'noto-sans-tamil', 'noto-sans-telugu', 'noto-sans-kannada', 'noto-sans-malayalam', 'noto-sans-thai',
  'noto-sans-arabic', 'noto-sans-hebrew', 'noto-sans-sc', 'noto-sans-jp', 'noto-sans-kr',
];
const WEIGHTS = [400, 700];

// Resolved from this package, so it works whether npm hoisted @fontsource or nested it.
const nm = pathToFileURL(dirname(dirname(require.resolve('@fontsource/noto-sans/package.json'))) + '/');
if (!process.env.TOOLS_FONTS_OUT) throw new Error('Run through tools-assets (bin/tools-assets.mjs).');
const out = pathToFileURL(process.env.TOOLS_FONTS_OUT.replace(/\/?$/, '/'));
await mkdir(out, { recursive: true });
const exists = (u) => access(u).then(() => true, () => false);

/** Sorted code points to [[start, end], ...]. */
function toRanges(cps) {
  const r = [];
  for (const c of cps) {
    const last = r[r.length - 1];
    if (last && c === last[1] + 1) last[1] = c;
    else r.push([c, c]);
  }
  return r.map(([a, b]) => (a === b ? a : [a, b]));
}

const manifest = {};
let built = 0, reused = 0, skipped = 0;
for (const weight of WEIGHTS) {
  const covered = new Set();
  const list = [];
  for (const fam of FAMILIES) {
    const css = await readFile(new URL(`${fam}/${weight}.css`, nm), 'utf8');
    // Latin chunks first, so Latin letters and punctuation stay in one font next to other scripts.
    const files = [...css.matchAll(/url\(\.\/files\/([^)]+\.woff2)\)/g)].map((m) => m[1]);
    const rank = (f) => (/-latin-\d/.test(f) ? 0 : /-latin-ext-/.test(f) ? 1 : 2);
    files.sort((a, b) => rank(a) - rank(b));
    for (const file of files) {
      const name = file.replace(/\.woff2$/, '.ttf');
      const dest = new URL(name, out);
      const had = await exists(dest);
      const ttf = had ? await readFile(dest) : Buffer.from(await decompress(await readFile(new URL(`${fam}/files/${file}`, nm))));
      const cps = [...new Set(fontkit.create(ttf).characterSet)].filter((c) => c >= 0x20).sort((a, b) => a - b);
      // Skip chunks that add nothing over higher-priority ones (e.g. JP's kanji chunks after SC).
      if (!cps.some((c) => !covered.has(c))) { skipped++; continue; }
      if (had) reused++;
      else { await writeFile(dest, ttf); built++; }
      list.push({ f: name, r: toRanges(cps.filter((c) => !covered.has(c))) });
      cps.forEach((c) => covered.add(c));
    }
  }
  manifest[weight] = list;
  await writeFile(new URL(`manifest-${weight}.json`, out), JSON.stringify(list));
}
// Drop chunks left over from earlier runs that no manifest lists any more.
const keep = new Set(Object.values(manifest).flat().map((c) => c.f));
for (const f of await readdir(out)) if (f.endsWith('.ttf') && !keep.has(f)) await rm(new URL(f, out));

console.log(`pdf fonts: ${manifest[400].length + manifest[700].length} chunks (${built} built, ${reused} reused, ${skipped} redundant skipped)`);
