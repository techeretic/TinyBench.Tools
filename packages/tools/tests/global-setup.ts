// Builds every test fixture from scratch, so nothing binary is checked in.
// Images are drawn on a canvas in headless Chromium; PDFs are made with pdf-lib.
import { chromium } from '@playwright/test';
import { PDFDocument, StandardFonts, degrees } from 'pdf-lib';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { FIXTURES } from './helpers';

/** Draws a colorful "photo" (gradients + shapes + noise) and encodes it in the browser. */
async function drawImages() {
  const browser = await chromium.launch();
  const page = await browser.newPage();
  const out = await page.evaluate(async () => {
    const make = async (w: number, h: number, type: string, quality: number, noiseOnly = false) => {
      const c = document.createElement('canvas');
      c.width = w; c.height = h;
      const g = c.getContext('2d')!;
      // Deterministic PRNG so fixtures are stable between runs.
      let s = w * 7919 + h;
      const rnd = () => ((s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
      if (!noiseOnly) {
        const grad = g.createLinearGradient(0, 0, w, h);
        grad.addColorStop(0, '#1e3a8a'); grad.addColorStop(0.5, '#f59e0b'); grad.addColorStop(1, '#10b981');
        g.fillStyle = grad; g.fillRect(0, 0, w, h);
        for (let i = 0; i < 60; i++) {
          g.fillStyle = `hsla(${rnd() * 360},70%,55%,0.6)`;
          g.beginPath(); g.arc(rnd() * w, rnd() * h, 10 + rnd() * w * 0.12, 0, Math.PI * 2); g.fill();
        }
      }
      const img = g.getImageData(0, 0, w, h);
      for (let i = 0; i < img.data.length; i += 4) {
        const n = noiseOnly ? 255 : 40;
        for (let k = 0; k < 3; k++) img.data[i + k] = noiseOnly ? rnd() * n : Math.min(255, Math.max(0, img.data[i + k] + (rnd() - 0.5) * n));
        img.data[i + 3] = 255;
      }
      g.putImageData(img, 0, 0);
      const blob: Blob = await new Promise((r) => c.toBlob((b) => r(b!), type, quality));
      return Array.from(new Uint8Array(await blob.arrayBuffer()));
    };
    return {
      landscape: await make(1600, 1000, 'image/jpeg', 0.92),
      portrait: await make(800, 1200, 'image/webp', 0.9),
      noise: await make(400, 300, 'image/png', 1, true),
      photo: await make(2000, 1400, 'image/jpeg', 0.98),
      blocks: await (async () => {
        // Three flat colors with known shares: left half, top-right quarter, bottom-right quarter.
        const c = document.createElement('canvas'); c.width = 200; c.height = 100;
        const g = c.getContext('2d')!;
        g.fillStyle = '#e63946'; g.fillRect(0, 0, 100, 100);
        g.fillStyle = '#457b9d'; g.fillRect(100, 0, 100, 50);
        g.fillStyle = '#2a9d8f'; g.fillRect(100, 50, 100, 50);
        const blob: Blob = await new Promise((r) => c.toBlob((b) => r(b!), 'image/png'));
        return Array.from(new Uint8Array(await blob.arrayBuffer()));
      })(),
    };
  });
  await browser.close();
  return Object.fromEntries(Object.entries(out).map(([k, v]) => [k, Buffer.from(v)])) as Record<keyof typeof out, Buffer>;
}

/** Inserts an EXIF block (camera, orientation, date, GPS 37.7749 N 122.4194 W) and a comment into a JPEG. */
function withExif(jpg: Buffer) {
  const buf = Buffer.alloc(400);
  let p = 0;
  const w16 = (v: number) => { buf.writeUInt16BE(v, p); p += 2; };
  const w32 = (v: number) => { buf.writeUInt32BE(v >>> 0, p); p += 4; };
  const ent = (tag: number, type: number, count: number, val: number) => {
    w16(tag); w16(type); w32(count);
    if (type === 3) { w16(val); w16(0); } else w32(val);
  };
  buf.write('MM', 0); p = 2; w16(42); w32(8);
  const make = 'TestCam\0', model = 'Model X\0';
  let d = 8 + 2 + 5 * 12 + 4;
  p = 8; w16(5);
  ent(0x010f, 2, make.length, d); buf.write(make, d, 'latin1'); d += make.length;
  ent(0x0110, 2, model.length, d); buf.write(model, d, 'latin1'); d += model.length;
  ent(0x0112, 3, 1, 6);
  ent(0x8769, 4, 1, 120);
  ent(0x8825, 4, 1, 200);
  w32(0);
  const dto = '2026:07:04 12:34:56\0';
  p = 120; w16(1); ent(0x9003, 2, dto.length, 150); w32(0); buf.write(dto, 150, 'latin1');
  p = 200; w16(4);
  ent(1, 2, 2, 0x4e000000); // 'N'
  ent(2, 5, 3, 300);
  ent(3, 2, 2, 0x57000000); // 'W'
  ent(4, 5, 3, 330);
  w32(0);
  const rat = (o: number, vals: [number, number][]) => vals.forEach(([a, b], i) => { buf.writeUInt32BE(a, o + i * 8); buf.writeUInt32BE(b, o + i * 8 + 4); });
  rat(300, [[37, 1], [46, 1], [2964, 100]]);
  rat(330, [[122, 1], [25, 1], [984, 100]]);
  const app1 = Buffer.concat([Buffer.from([0xff, 0xe1, 0, 0]), Buffer.from('Exif\0\0', 'latin1'), buf.subarray(0, 360)]);
  app1.writeUInt16BE(app1.length - 2, 2);
  const com = Buffer.from([0xff, 0xfe, 0, 11, ...Buffer.from('secret!!!')]);
  return Buffer.concat([jpg.subarray(0, 2), app1, com, jpg.subarray(2)]);
}

/** Runs qpdf (the same WASM build the site uses) in Node on /in.pdf, returning /out.pdf. */
async function qpdf(args: string[], input: Uint8Array) {
  const require = createRequire(import.meta.url);
  const createModule = require('@neslinesli93/qpdf-wasm');
  const wasm = require.resolve('@neslinesli93/qpdf-wasm/dist/qpdf.wasm');
  const log = console.log, err = console.error;
  console.log = console.error = () => {}; // qpdf is chatty
  try {
    const m = await createModule({ locateFile: () => wasm, noInitialRun: true });
    m.FS.writeFile('/in.pdf', input);
    m.callMain(args);
    return m.FS.readFile('/out.pdf') as Uint8Array;
  } finally { console.log = log; console.error = err; }
}

async function textPdf(pages: number, size: [number, number], label: string) {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  for (let i = 1; i <= pages; i++) doc.addPage(size).drawText(`${label} page ${i}`, { x: 40, y: size[1] - 80, size: 28, font });
  return doc.save();
}

export default async function globalSetup() {
  mkdirSync(FIXTURES, { recursive: true });
  const img = await drawImages();
  const put = (name: string, data: Uint8Array) => writeFileSync(FIXTURES + name, data);
  put('landscape.jpg', img.landscape);
  put('portrait.webp', img.portrait);
  put('noise.png', img.noise);
  put('blocks.png', img.blocks);
  put('gps.jpg', withExif(img.landscape));
  // A public-domain group photo (tests/assets/README.md) with GPS added, for Blur Faces.
  put('group-gps.jpg', withExif(readFileSync(new URL('./assets/group-photo.jpg', import.meta.url))));

  put('alpha.pdf', await textPdf(5, [595, 842], 'Alpha'));
  put('beta.pdf', await textPdf(3, [612, 792], 'Beta'));

  // Three pages of large high-quality photos, for compression.
  const photos = await PDFDocument.create();
  const jpg = await photos.embedJpg(img.photo);
  for (let i = 0; i < 3; i++) photos.addPage([842, 595]).drawImage(jpg, { x: 0, y: 0, width: 842, height: 595 });
  put('photos.pdf', await photos.save());

  // Portrait, rotated portrait, landscape: for rotate/stamp tests.
  const mixed = await PDFDocument.create();
  mixed.addPage([595, 842]);
  mixed.addPage([595, 842]).setRotation(degrees(90));
  mixed.addPage([842, 595]);
  put('mixed.pdf', await mixed.save());

  // Encrypted: needs a password to open / only restricts printing and copying.
  const alpha = await textPdf(5, [595, 842], 'Alpha');
  put('locked.pdf', await qpdf(['--encrypt', '--user-password=open sesame', '--owner-password=owner', '--bits=256', '--', '/in.pdf', '/out.pdf'], alpha));
  put('restricted.pdf', await qpdf(['--encrypt', '--user-password=', '--owner-password=owner', '--bits=256', '--print=none', '--extract=n', '--', '/in.pdf', '/out.pdf'], alpha));

  // An AcroForm with one field of each kind, for Sign & Fill.
  const form = await PDFDocument.create();
  const fp = form.addPage([595, 842]);
  const fh = await form.embedFont(StandardFonts.Helvetica);
  fp.drawText('Application form', { x: 50, y: 780, size: 20, font: fh });
  const f = form.getForm();
  f.createTextField('Full name').addToPage(fp, { x: 50, y: 700, width: 250, height: 24 });
  const notes = f.createTextField('Notes');
  notes.enableMultiline();
  notes.addToPage(fp, { x: 50, y: 600, width: 250, height: 70 });
  f.createCheckBox('Agree').addToPage(fp, { x: 50, y: 560, width: 16, height: 16 });
  const country = f.createDropdown('Country');
  country.addOptions(['Canada', 'India', 'United States']);
  country.addToPage(fp, { x: 50, y: 510, width: 150, height: 22 });
  const plan = f.createRadioGroup('Plan');
  plan.addOptionToPage('Basic', fp, { x: 50, y: 470, width: 14, height: 14 });
  plan.addOptionToPage('Pro', fp, { x: 100, y: 470, width: 14, height: 14 });
  put('form.pdf', await form.save());

  // Real text and metadata, for PDF to Text / PDF Metadata.
  const text = await PDFDocument.create();
  const font = await text.embedFont(StandardFonts.Helvetica);
  for (const t of ['Hello page one\nsecond line', 'Invoice total 42.00\nThank you']) {
    const pg = text.addPage([400, 300]);
    t.split('\n').forEach((l, i) => pg.drawText(l, { x: 40, y: 250 - i * 20, size: 14, font }));
  }
  text.setTitle('Secret Plan'); text.setAuthor('Jane Doe'); text.setKeywords(['alpha', 'beta']);
  put('text.pdf', await text.save());

}
