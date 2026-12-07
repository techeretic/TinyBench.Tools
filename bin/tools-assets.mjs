#!/usr/bin/env node
// Copies the runtime files the tools load at run time into a site's public folder, so
// nothing is fetched from a CDN and everything works offline:
//   <publicDir>/vendor/pdfjs/   pdf.js fonts, cmaps, wasm decoders and ICC profiles (PDF rendering)
//   <publicDir>/vendor/qpdf/    qpdf compiled to WASM (Protect / Unlock PDF)
//   <publicDir>/qpdf-worker.js  runs qpdf off the main thread
//   <publicDir>/vendor/fonts/   Noto Sans chunks for non-Latin text in PDF tools
// Usage: tools-assets [publicDir]   (default: ./public). Serve them under configureTools({ assetBase }).
// Add the copied paths to .gitignore: vendor/ and qpdf-worker.js.
import { cp, mkdir } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';

const require = createRequire(import.meta.url);
const pkgDir = (name) => dirname(require.resolve(`${name}/package.json`));

const publicDir = resolve(process.argv[2] ?? 'public');
const vendor = resolve(publicDir, 'vendor');

const pdfjs = resolve(vendor, 'pdfjs');
await mkdir(pdfjs, { recursive: true });
for (const dir of ['cmaps', 'standard_fonts', 'wasm', 'iccs']) {
  await cp(resolve(pkgDir('pdfjs-dist'), dir), resolve(pdfjs, dir), { recursive: true });
}

const qpdf = resolve(vendor, 'qpdf');
await mkdir(qpdf, { recursive: true });
for (const f of ['qpdf.js', 'qpdf.wasm']) await cp(resolve(pkgDir('@neslinesli93/qpdf-wasm'), 'dist', f), resolve(qpdf, f));
await cp(new URL('../assets/qpdf-worker.js', import.meta.url), resolve(publicDir, 'qpdf-worker.js'));

process.env.TOOLS_FONTS_OUT = resolve(vendor, 'fonts');
await import('../scripts/build-pdf-fonts.mjs');

console.log(`tools-assets: copied pdfjs, qpdf and fonts to ${publicDir}`);
