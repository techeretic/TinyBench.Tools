#!/usr/bin/env node
// Copies the runtime files the tools load at run time into a site's public folder, so
// nothing is fetched from a CDN and everything works offline:
//   <publicDir>/vendor/pdfjs/   pdf.js fonts, cmaps, wasm decoders and ICC profiles (PDF rendering)
//   <publicDir>/vendor/qpdf/    qpdf compiled to WASM (Protect / Unlock PDF)
//   <publicDir>/qpdf-worker.js  runs qpdf off the main thread
//   <publicDir>/vendor/fonts/   Noto Sans chunks for non-Latin text in PDF tools
//   <publicDir>/vendor/ort/     ONNX Runtime Web (module, glue and WebAssembly engine) for on-device AI tools
//   <publicDir>/vendor/tesseract/ the OCR engine (worker + WebAssembly), for Image to Text and Make PDF Searchable
//   <publicDir>/vendor/avif/    an AVIF encoder (WebAssembly), for browsers that can't encode AVIF themselves
//   <publicDir>/vendor/heif/    the HEIC/HEIF decoder (libheif, LGPL-3.0), for HEIC & RAW Converter
//   <publicDir>/vendor/libraw/  the camera RAW decoder (LibRaw, LGPL-2.1/CDDL-1.0), for HEIC & RAW Converter
//   <publicDir>/models/<id>/    the small AI models the site serves itself (decision TOOL-139),
//                               fetched once at their pinned revision, SHA-256 checked, cached
// Usage: tools-assets [publicDir]   (default: ./public). Serve them under configureTools({ assetBase }).
// Add the copied paths to .gitignore: vendor/, models/ and qpdf-worker.js.
import { cp, mkdir, readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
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

// On-device AI: the runtime's engine, and the site-served models.
const ort = resolve(vendor, 'ort');
await mkdir(ort, { recursive: true });
// Loaded at run time from here, never bundled: one copy of the 28 MB engine, served by the site.
const ortDist = dirname(require.resolve('onnxruntime-web/ort-wasm-simd-threaded.asyncify.wasm'));
for (const f of ['ort.webgpu.min.mjs', 'ort-wasm-simd-threaded.asyncify.mjs', 'ort-wasm-simd-threaded.asyncify.wasm']) await cp(resolve(ortDist, f), resolve(ort, f));

// OCR engine (TOOL-109): its worker loads the WebAssembly build next to itself.
const tess = resolve(vendor, 'tesseract');
await mkdir(tess, { recursive: true });
for (const f of ['tesseract-worker.js', 'tesseract-core.wasm', 'tesseract-core-fallback.wasm']) await cp(resolve(dirname(require.resolve('tesseract-wasm')), f), resolve(tess, f));

// AVIF encoder (TOOL-122): the single-thread build; its module loads the .wasm next to itself.
const avif = resolve(vendor, 'avif');
await mkdir(avif, { recursive: true });
const avifEnc = resolve(dirname(require.resolve('@jsquash/avif')), 'codec/enc');
for (const f of ['avif_enc.js', 'avif_enc.wasm']) await cp(resolve(avifEnc, f), resolve(avif, f));

// HEIC & RAW Converter (TOOL-129): the decoders, unmodified, with their licence notices (LGPL).
const heif = resolve(vendor, 'heif');
await mkdir(heif, { recursive: true });
await cp(resolve(pkgDir('libheif-js'), 'libheif-wasm/libheif-bundle.mjs'), resolve(heif, 'libheif-bundle.mjs'));
await cp(resolve(pkgDir('libheif-js'), 'libheif-wasm/LICENSE'), resolve(heif, 'COPYING-LGPL-3.0.txt'));
await cp(new URL('../assets/LIBHEIF-NOTICE.txt', import.meta.url), resolve(heif, 'NOTICE.txt'));
const libraw = resolve(vendor, 'libraw');
await mkdir(libraw, { recursive: true });
for (const f of ['worker.js', 'libraw.wasm']) await cp(resolve(pkgDir('libraw-wasm'), 'dist', f), resolve(libraw, f));
await cp(new URL('../assets/LIBRAW-NOTICE.txt', import.meta.url), resolve(libraw, 'NOTICE.txt'));

const { models } = await import('../src/lib/ai-catalog.js');
const cache = resolve(process.env.TOOLS_MODELS_CACHE ?? 'node_modules/.cache/tools-models');
const sha = (b) => createHash('sha256').update(b).digest('hex');
for (const m of models.filter((x) => x.source === 'site')) {
  for (const f of m.files) {
    const cached = resolve(cache, f.sha256);
    if (!existsSync(cached)) {
      // TinyBench's copy on the model hub first (TOOL-159), then the original source.
      const urls = [
        ...(m.mirror ? [`https://huggingface.co/${m.mirror.repo}/resolve/${m.mirror.revision}/${f.path}`] : []),
        m.from === 'github'
          ? `https://raw.githubusercontent.com/${m.repo}/${m.revision}/${f.path}`
          : `https://huggingface.co/${m.repo}/resolve/${m.revision}/${f.path}`,
      ];
      console.log(`tools-assets: fetching ${m.id}/${f.path} (${(f.bytes / 2 ** 20).toFixed(1)} MB)`);
      let bytes = null;
      for (const url of urls) {
        try {
          const res = await fetch(url);
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          const b = Buffer.from(await res.arrayBuffer());
          if (b.length !== f.bytes || sha(b) !== f.sha256) throw new Error('size or SHA-256 mismatch');
          bytes = b;
          break;
        } catch (e) {
          console.warn(`tools-assets: ${url} failed (${e.message})${url === urls.at(-1) ? '' : ', trying the next source'}`);
        }
      }
      if (!bytes) throw new Error(`tools-assets: ${m.id}/${f.path} could not be fetched from any source`);
      await mkdir(cache, { recursive: true });
      await writeFile(cached, bytes);
    }
    const out = resolve(publicDir, 'models', m.id, f.path);
    await mkdir(dirname(out), { recursive: true });
    if (!existsSync(out) || sha(await readFile(out)) !== f.sha256) await cp(cached, out);
  }
}

process.env.TOOLS_FONTS_OUT = resolve(vendor, 'fonts');
await import('../scripts/build-pdf-fonts.mjs');

console.log(`tools-assets: copied pdfjs, qpdf, fonts, the AI runtime and ${models.filter((x) => x.source === 'site').length} AI models to ${publicDir}`);
