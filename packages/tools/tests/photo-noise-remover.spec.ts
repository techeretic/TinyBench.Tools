// Photo Noise Remover (#12). The real AI model (124 MB, from the model hub) isn't downloaded in
// CI: a stand-in (tests/assets/photo-denoise-double) with the same input and output is seeded
// into browser storage. It blurs with zero padding, so its tile edges come out dark, and the
// tiling must hide them. The real model's quality against the classic filter is checked by the
// last test, which runs only when TB_PHOTO_DENOISE_MODEL points to a local copy of it.
import AxeBuilder from '@axe-core/playwright';
import { createReadStream, readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { fileURLToPath } from 'node:url';
import { deflateSync } from 'node:zlib';
import type { Page } from '@playwright/test';
import { unzlibSync } from 'fflate';
import { test, expect, openTool, download, unzip, dng, FIXTURES } from './helpers';
import {
  blend, denoiseTiles, estimateNoise, fade, imageExif, isoOf, mixForIso, png16, png16Rows, tiff16, tileStarts, EDGE, OVERLAP, TILE, type Img16,
} from '../src/lib/photo-denoise';
import { fromCamera, jpegWithExif, readTiff, writeTiff, type Exif } from '../src/lib/photo-exif';

const DOUBLE = fileURLToPath(new URL('./assets/photo-denoise-double/model.onnx', import.meta.url));
const REAL = process.env.TB_PHOTO_DENOISE_MODEL;
const SLUG = 'photo-noise-remover';

/* ---------------- helpers ---------------- */

let seedState = 1;
/** mulberry32: small, fast and uncorrelated enough for noise. */
const rnd = () => { let t = (seedState = (seedState + 0x6d2b79f5) | 0); t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const gauss = () => { const u = Math.max(1e-9, rnd()), v = rnd(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };

const img = (w: number, h: number, f: (x: number, y: number, c: number) => number): Img16 => {
  const data = new Uint16Array(w * h * 3);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) for (let c = 0; c < 3; c++) data[(y * w + x) * 3 + c] = Math.round(Math.min(1, Math.max(0, f(x, y, c))) * 65535);
  return { w, h, data };
};

/** Reads back a 16-bit PNG written by png16 (Sub-filtered rows). */
function readPng16(b: Uint8Array): Img16 {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  let w = 0, h = 0;
  const idat: Uint8Array[] = [];
  for (let i = 8; i < b.length;) {
    const len = v.getUint32(i), type = String.fromCharCode(...b.subarray(i + 4, i + 8));
    if (type === 'IHDR') { w = v.getUint32(i + 8); h = v.getUint32(i + 12); expect(b[i + 16]).toBe(16); expect(b[i + 17]).toBe(2); }
    if (type === 'IDAT') idat.push(b.subarray(i + 8, i + 8 + len));
    i += 12 + len;
  }
  const raw = unzlibSync(Buffer.concat(idat)), stride = w * 6 + 1, out = new Uint16Array(w * h * 3);
  for (let y = 0; y < h; y++) {
    expect(raw[y * stride]).toBe(1);
    const row = raw.slice(y * stride + 1, (y + 1) * stride);
    for (let i = 6; i < row.length; i++) row[i] = (row[i] + row[i - 6]) & 0xff;
    for (let i = 0; i < w * 3; i++) out[y * w * 3 + i] = (row[i * 2] << 8) | row[i * 2 + 1];
  }
  return { w, h, data: out };
}

/** The image tags and EXIF of a TIFF written by tiff16. */
function readTiffImage(b: Uint8Array) {
  const le = b[0] === 0x49, v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const u16 = (o: number) => v.getUint16(o, le), u32 = (o: number) => v.getUint32(o, le);
  const ifd = u32(4), n = u16(ifd), tags = new Map<number, number[]>();
  for (let k = 0; k < n; k++) {
    const e = ifd + 2 + k * 12, tag = u16(e), type = u16(e + 2), count = u32(e + 4);
    const size = type === 3 ? 2 : 4, at = size * count <= 4 ? e + 8 : u32(e + 8);
    tags.set(tag, Array.from({ length: type === 3 || type === 4 ? count : 0 }, (_, i) => (type === 3 ? u16(at + i * 2) : u32(at + i * 4))));
  }
  return { tags, exif: readTiff(b) };
}

const psnr = (a: Img16, b: Img16) => { let e = 0; for (let i = 0; i < a.data.length; i++) { const d = (a.data[i] - b.data[i]) / 65535; e += d * d; } return 10 * Math.log10(1 / (e / a.data.length)); };
/** Mean SSIM of luminance over 8 × 8 windows. */
function ssim(a: Img16, b: Img16) {
  const Y = (m: Img16, i: number) => (0.299 * m.data[i * 3] + 0.587 * m.data[i * 3 + 1] + 0.114 * m.data[i * 3 + 2]) / 65535;
  const C1 = 0.01 ** 2, C2 = 0.03 ** 2;
  let s = 0, k = 0;
  for (let y = 0; y + 8 <= a.h; y += 4) for (let x = 0; x + 8 <= a.w; x += 4) {
    let ma = 0, mb = 0, va = 0, vb = 0, cov = 0;
    for (let j = 0; j < 8; j++) for (let i = 0; i < 8; i++) { const p = (y + j) * a.w + x + i; ma += Y(a, p); mb += Y(b, p); }
    ma /= 64; mb /= 64;
    for (let j = 0; j < 8; j++) for (let i = 0; i < 8; i++) { const p = (y + j) * a.w + x + i, da = Y(a, p) - ma, db = Y(b, p) - mb; va += da * da; vb += db * db; cov += da * db; }
    va /= 63; vb /= 63; cov /= 63;
    s += ((2 * ma * mb + C1) * (2 * cov + C2)) / ((ma * ma + mb * mb + C1) * (va + vb + C2)); k++;
  }
  return s / k;
}

/** Puts a model file into the page's model storage, as if it had been downloaded. The file is
 * streamed from a throwaway local server (a big model can't go through Playwright's own calls). */
async function seed(page: Page, file = DOUBLE) {
  const server = createServer((_q, r) => { r.writeHead(200, { 'access-control-allow-origin': '*', 'content-type': 'application/octet-stream' }); createReadStream(file).pipe(r); });
  await new Promise<void>((res) => server.listen(0, '127.0.0.1', res));
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/model.onnx`;
  try {
    await page.evaluate(async (url) => {
      const root = await (await navigator.storage.getDirectory()).getDirectoryHandle('ai-models', { create: true });
      const dir = await root.getDirectoryHandle('photo-denoise-v1', { create: true });
      const w = await (await dir.getFileHandle('nafnet_sidd_width32_fp16.onnx', { create: true })).createWritable();
      await (await fetch(url)).body!.pipeTo(w);
      const m = await (await dir.getFileHandle('meta.json', { create: true })).createWritable();
      await m.write(JSON.stringify({ id: 'photo-denoise-v1', name: 'x', bytes: 1, savedAt: new Date().toISOString() })); await m.close();
    }, url);
  } finally { server.close(); }
}

async function open(page: Page, opts: { model?: string | false } = {}) {
  await openTool(page, SLUG);
  if (opts.model !== false) { await seed(page, opts.model ?? DOUBLE); await page.reload(); await page.waitForFunction(() => !document.querySelector('.tool-loading')); }
}
const drop = (page: Page, files: { name: string; mimeType: string; buffer: Buffer }[]) => page.locator('.dropzone input[type=file]').setInputFiles(files);

/** A noisy photo-like PNG, made in the page: shapes, text and fine stripes, plus camera-like noise. */
async function noisyPng(page: Page, w: number, h: number, sigma: number, seed = 7, photo?: Buffer): Promise<{ noisy: Buffer; clean: Img16 }> {
  const r = await page.evaluate(async ({ w, h, sigma, seed, photo }) => {
    const c = new OffscreenCanvas(w, h), x = c.getContext('2d')!;
    if (photo) {
      // A real photo (centre crop) with the standard benchmark noise: white Gaussian, the same σ everywhere.
      const bmp = await createImageBitmap(new Blob([new Uint8Array(photo)]));
      x.drawImage(bmp, -Math.round((bmp.width - w) / 2), -Math.round((bmp.height - h) / 2));
    } else {
    const g = x.createLinearGradient(0, 0, w, h); g.addColorStop(0, '#2a3b66'); g.addColorStop(1, '#d9a35b');
    x.fillStyle = g; x.fillRect(0, 0, w, h);
    x.fillStyle = '#e8e2d0'; x.beginPath(); x.arc(w * 0.3, h * 0.4, h * 0.2, 0, 7); x.fill();
    x.fillStyle = '#7a1f2b'; x.fillRect(w * 0.55, h * 0.2, w * 0.3, h * 0.5);
    x.strokeStyle = '#101010'; x.lineWidth = 1;
    for (let i = 0; i < 30; i++) { x.beginPath(); x.moveTo(w * 0.6 + i * 3, h * 0.75); x.lineTo(w * 0.6 + i * 3, h * 0.95); x.stroke(); }
    x.fillStyle = '#ffffff'; x.font = `${Math.round(h / 12)}px sans-serif`; x.fillText('Low light 6400', w * 0.05, h * 0.9);
    }
    const clean = x.getImageData(0, 0, w, h).data;
    let s = seed;
    const rnd = () => { let t = (s = (s + 0x6d2b79f5) | 0); t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    const gauss = () => { const u = Math.max(1e-9, rnd()), v = rnd(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };
    const noisy = new Uint8ClampedArray(clean.length);
    for (let i = 0; i < clean.length; i += 4) {
      // Signal-dependent grain (brighter areas get more) plus colour noise from the sensor's colour filters.
      const lum = gauss() * sigma;
      for (let k = 0; k < 3; k++) { const v = clean[i + k] / 255; noisy[i + k] = 255 * (photo ? v + gauss() * sigma : v + (lum + gauss() * sigma * 0.8) * Math.sqrt(0.15 + v)); }
      noisy[i + 3] = 255;
    }
    x.putImageData(new ImageData(noisy, w, h), 0, 0);
    const blob = await c.convertToBlob({ type: 'image/png' });
    return { png: Array.from(new Uint8Array(await blob.arrayBuffer())), clean: Array.from(clean) };
  }, { w, h, sigma, seed, photo: photo ? Array.from(photo) : undefined });
  const clean = new Uint16Array(w * h * 3);
  for (let i = 0; i < w * h; i++) for (let k = 0; k < 3; k++) clean[i * 3 + k] = r.clean[i * 4 + k] * 257;
  return { noisy: Buffer.from(r.png), clean: { w, h, data: clean } };
}

async function runOnce(page: Page) {
  await page.getByRole('button', { name: /^Remove noise/ }).click();
  await expect(page.getByTestId('pn-result')).toBeVisible({ timeout: 120_000 });
}

async function choose(page: Page, group: string, option: string) {
  await page.getByRole('radiogroup', { name: group }).getByRole('radio', { name: option }).click();
}

/* ---------------- maths, without a browser ---------------- */

test('tiles cover the photo with overlaps, and the fade hides tile edges', () => {
  for (const n of [1, 100, 255, 256, 600, 6000]) {
    const s = tileStarts(n);
    expect(s[0]).toBeLessThanOrEqual(0);
    expect(s[s.length - 1] + TILE).toBeGreaterThanOrEqual(n);
    for (let i = 1; i < s.length; i++) expect(s[i - 1] + TILE - s[i]).toBeGreaterThanOrEqual(OVERLAP);
  }
  expect(fade(0, OVERLAP)).toBe(0);
  expect(fade(EDGE - 1, OVERLAP)).toBe(0);
  expect(fade(OVERLAP - EDGE, OVERLAP)).toBe(1);
});

test('tiling leaves no seams: a model that darkens its tile edges still gives a flat photo back', async () => {
  const flat = img(700, 530, () => 0.5);
  // Identity, except the outer 3 pixels of every tile come out black.
  const model = async (t: Float32Array) => {
    const o = t.slice();
    for (let c = 0; c < 3; c++) for (let j = 0; j < TILE; j++) for (let i = 0; i < TILE; i++) {
      if (i < 3 || j < 3 || i >= TILE - 3 || j >= TILE - 3) o[c * TILE * TILE + j * TILE + i] = 0;
    }
    return o;
  };
  const out = await denoiseTiles(flat, model);
  let worst = 0;
  for (let i = 0; i < out.data.length; i++) worst = Math.max(worst, Math.abs(out.data[i] - flat.data[i]));
  expect(worst).toBeLessThanOrEqual(1);
});

test('strengths: ISO sets the starting point, and the sliders mix original and cleaned copy', () => {
  expect(mixForIso(100).luma).toBeLessThan(mixForIso(800).luma);
  expect(mixForIso(800).luma).toBeLessThan(mixForIso(6400).luma);
  expect(mixForIso(6400).color).toBeGreaterThanOrEqual(mixForIso(6400).luma);
  expect(mixForIso(undefined)).toEqual({ luma: 0.6, color: 0.8, detail: 0.3 });
  const o = img(40, 30, (x, y, c) => 0.3 + 0.2 * Math.sin(x + c) + 0.1 * Math.cos(y));
  const d = img(40, 30, () => 0.5);
  expect(blend(o, d, { luma: 0, color: 0, detail: 0 }).data.every((v, i) => Math.abs(v - o.data[i]) <= 2)).toBe(true);
  expect(blend(o, d, { luma: 1, color: 1, detail: 0 }).data.every((v, i) => Math.abs(v - d.data[i]) <= 2)).toBe(true);
  // Only colour: the luminance of the original is kept.
  const lum = (m: Img16, i: number) => 0.299 * m.data[i * 3] + 0.587 * m.data[i * 3 + 1] + 0.114 * m.data[i * 3 + 2];
  const c = blend(o, d, { luma: 0, color: 1, detail: 0 });
  for (let i = 0; i < 40 * 30; i++) expect(Math.abs(lum(c, i) - lum(o, i))).toBeLessThan(40);
});

test('noise is measured close to what was added, edges aside', () => {
  seedState = 3;
  for (const sigma of [0.01, 0.04]) {
    // The same grain in all three channels, so luminance carries all of it.
    const g = Float32Array.from({ length: 400 * 300 }, () => gauss() * sigma);
    const n = img(400, 300, (x, y) => (x < 200 ? 0.3 : 0.7) + (y > 150 ? 0.1 : 0) + g[y * 400 + x]);
    const e = estimateNoise(n);
    expect(e.luma).toBeGreaterThan(sigma * 0.75);
    expect(e.luma).toBeLessThan(sigma * 1.25);
  }
});

test('16-bit PNG and TIFF keep every bit, and the TIFF carries the EXIF', () => {
  seedState = 5;
  const p = img(37, 23, () => rnd());
  expect(readPng16(png16(p.w, p.h, deflateSync(png16Rows(p)))).data).toEqual(p.data);
  const exif = fromCamera({ make: 'TestCam', model: 'Model 1', iso: 6400 });
  const t = readTiffImage(tiff16(p, exif, { dropGps: false }, writeTiff));
  expect(t.tags.get(256)).toEqual([37]);
  expect(t.tags.get(257)).toEqual([23]);
  expect(t.tags.get(258)).toEqual([16, 16, 16]);
  expect(t.tags.get(277)).toEqual([3]);
  const b = tiff16(p, exif, { dropGps: false }, writeTiff), off = t.tags.get(273)![0], dv = new DataView(b.buffer);
  expect(Array.from({ length: p.data.length }, (_, i) => dv.getUint16(off + i * 2, b[0] === 0x49))).toEqual(Array.from(p.data));
  expect(isoOf(t.exif)).toBe(6400);
  expect(new TextDecoder().decode(t.exif!.ifd0.find((e) => e.tag === 0x010f)!.bytes).replace(/\0+$/, '')).toBe('TestCam');
});

test('EXIF is found in JPEG files', () => {
  const jpg = readFileSync(`${FIXTURES}gps.jpg`);
  const x = readTiff(imageExif(new Uint8Array(jpg))!);
  expect(new TextDecoder().decode(x!.ifd0.find((e) => e.tag === 0x010f)!.bytes)).toContain('TestCam');
});

/* ---------------- the tool ---------------- */

test('shows the speed note, the model notice, and passes an accessibility check', async ({ page }) => {
  await open(page, { model: false });
  await expect(page.getByTestId('model-note')).toContainText('photo noise removal model (118 MB)');
  await expect(page.getByTestId('model-note')).toContainText('huggingface.co');
  await drop(page, [{ name: 'a.jpg', mimeType: 'image/jpeg', buffer: readFileSync(`${FIXTURES}landscape.jpg`) }]);
  await expect(page.getByTestId('pn-speed')).toContainText('depends entirely on this device');
  const a11y = await new AxeBuilder({ page }).include('.tool-root').analyze();
  expect(a11y.violations.map((v) => v.id)).toEqual([]);
});

test('AI mode on a JPEG: cleaner result, ISO-based strength, EXIF kept, 100% view moves', async ({ page }) => {
  // The AI runs on the processor in CI (no graphics chip there), so allow it more time.
  test.setTimeout(180_000);
  await open(page);
  const { noisy } = await noisyPng(page, 900, 600, 0.05);
  // Make it a JPEG shot at ISO 6400 by a known camera.
  const jpg = await page.evaluate(async (png) => {
    const bmp = await createImageBitmap(new Blob([new Uint8Array(png)]));
    const c = new OffscreenCanvas(bmp.width, bmp.height); c.getContext('2d')!.drawImage(bmp, 0, 0);
    return Array.from(new Uint8Array(await (await c.convertToBlob({ type: 'image/jpeg', quality: 0.95 })).arrayBuffer()));
  }, Array.from(noisy));
  const withIso = jpegWithExif(new Uint8Array(jpg), writeTiff(fromCamera({ make: 'TestCam', model: 'Night 1', iso: 6400 }), { dropGps: false }));
  await drop(page, [{ name: 'night.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(withIso) }]);
  await runOnce(page);
  await expect(page.getByTestId('pn-info')).toContainText('900 × 600');
  await expect(page.getByTestId('pn-info')).toContainText('ISO 6400');
  await expect(page.locator('#pn-luma')).toHaveValue(String(Math.round(mixForIso(6400).luma * 100)));
  // The 100% view follows a click on the preview.
  const before = await page.locator('[data-testid=pn-loupe] canvas').first().evaluate((c: HTMLCanvasElement) => c.toDataURL());
  await page.locator('.pn-stage').click({ position: { x: 5, y: 5 } });
  await expect.poll(() => page.locator('[data-testid=pn-loupe] canvas').first().evaluate((c: HTMLCanvasElement) => c.toDataURL())).not.toBe(before);
  const { path, name } = await download(page, () => page.getByRole('button', { name: /^Download JPEG/ }).click());
  expect(name).toBe('night-denoised.jpg');
  const out = readFileSync(path);
  const x = readTiff(imageExif(new Uint8Array(out))!) as Exif;
  expect(isoOf(x)).toBe(6400);
  expect(new TextDecoder().decode(x.ifd0.find((e) => e.tag === 0x0110)!.bytes)).toContain('Night 1');
  // Smoother than what went in (the stand-in model blurs).
  // Measured in the page, so only one number comes back (not every pixel).
  const rough = (buf: Uint8Array) => page.evaluate(async (b64) => {
    const bytes = Uint8Array.from(atob(b64), (ch) => ch.charCodeAt(0));
    const bmp = await createImageBitmap(new Blob([bytes]));
    const c = new OffscreenCanvas(bmp.width, bmp.height); const x = c.getContext('2d')!; x.drawImage(bmp, 0, 0);
    const d = x.getImageData(0, 0, c.width, c.height).data;
    let s = 0; for (let i = 4; i < d.length; i += 4) s += Math.abs(d[i] - d[i - 4]);
    return s / (d.length / 4);
  }, Buffer.from(buf).toString('base64'));
  expect(await rough(out)).toBeLessThan((await rough(withIso)) * 0.8);
});

test('a camera RAW (DNG) is cleaned at 16 bits and saved as a 16-bit TIFF with its camera data', async ({ page }) => {
  await open(page);
  await choose(page, 'Method', 'Classic (fast)');
  await drop(page, [{ name: 'sensor.dng', mimeType: 'image/x-adobe-dng', buffer: dng() }]);
  await runOnce(page);
  await expect(page.getByTestId('pn-info')).toContainText('16-bit RAW');
  await expect(page.getByTestId('pn-info')).toContainText('TestCam Model 1');
  await choose(page, 'Save as', 'TIFF 16-bit');
  const { path, name } = await download(page, () => page.getByRole('button', { name: 'Download TIFF' }).click());
  expect(name).toBe('sensor-denoised.tif');
  const b = new Uint8Array(readFileSync(path));
  const t = readTiffImage(b);
  expect(t.tags.get(258)).toEqual([16, 16, 16]);
  const w = t.tags.get(256)![0], h = t.tags.get(257)![0];
  expect(w * h).toBeGreaterThan(1000);
  expect(new TextDecoder().decode(t.exif!.ifd0.find((e) => e.tag === 0x010f)!.bytes)).toContain('TestCam');
  // Left half red, right half blue, as in the sensor data; and real 16-bit values (not 8-bit × 257).
  const le = b[0] === 0x49, dv = new DataView(b.buffer), off = t.tags.get(273)![0];
  const at = (x: number, y: number, c: number) => dv.getUint16(off + ((y * w + x) * 3 + c) * 2, le);
  const y = Math.floor(h / 2);
  expect(at(Math.floor(w / 4), y, 0)).toBeGreaterThan(at(Math.floor(w / 4), y, 2));
  expect(at(Math.floor((3 * w) / 4), y, 2)).toBeGreaterThan(at(Math.floor((3 * w) / 4), y, 0));
  let not8 = 0;
  for (let i = 0; i < w * h * 3; i++) if (dv.getUint16(off + i * 2, le) % 257) not8++;
  expect(not8).toBeGreaterThan(0);
});

test('AI mode on a big photo uses many tiles with no seams, and saves a 16-bit PNG', async ({ page }) => {
  await open(page);
  // A flat grey photo: any tile edge would show as a line.
  const png = await page.evaluate(async () => { const c = new OffscreenCanvas(1100, 700); const x = c.getContext('2d')!; x.fillStyle = '#808080'; x.fillRect(0, 0, 1100, 700); return Array.from(new Uint8Array(await (await c.convertToBlob({ type: 'image/png' })).arrayBuffer())); });
  await drop(page, [{ name: 'flat.png', mimeType: 'image/png', buffer: Buffer.from(png) }]);
  await page.locator('#pn-detail').fill('0');
  await page.locator('#pn-luma').fill('100');
  await page.locator('#pn-color').fill('100');
  await runOnce(page);
  await choose(page, 'Save as', 'PNG 16-bit');
  const { path } = await download(page, () => page.getByRole('button', { name: 'Download PNG' }).click());
  const out = readPng16(new Uint8Array(readFileSync(path)));
  expect([out.w, out.h]).toEqual([1100, 700]);
  let worst = 0;
  for (let i = 0; i < out.data.length; i++) worst = Math.max(worst, Math.abs(out.data[i] - 0x80 * 257));
  expect(worst).toBeLessThanOrEqual(300); // < 0.5% of full scale anywhere
});

test('several photos come back as a ZIP, each with its EXIF', async ({ page }) => {
  await open(page);
  await choose(page, 'Method', 'Classic (fast)');
  await drop(page, [
    { name: 'one.jpg', mimeType: 'image/jpeg', buffer: readFileSync(`${FIXTURES}gps.jpg`) },
    { name: 'two.dng', mimeType: 'image/x-adobe-dng', buffer: dng() },
  ]);
  const { path, name } = await download(page, () => page.getByRole('button', { name: /All 2 photos/ }).click());
  expect(name).toBe('denoised-photos.zip');
  const files = unzip(path);
  expect(Object.keys(files).sort()).toEqual(['one-denoised.jpg', 'two-denoised.jpg']);
  const x = readTiff(imageExif(files['one-denoised.jpg'])!);
  expect(new TextDecoder().decode(x!.ifd0.find((e) => e.tag === 0x010f)!.bytes)).toContain('TestCam');
  await expect(page.getByTestId('pn-summary')).toContainText('2 of 2');
});

test('fits a phone screen with a result showing', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page);
  await choose(page, 'Method', 'Classic (fast)');
  await drop(page, [{ name: 'a.jpg', mimeType: 'image/jpeg', buffer: readFileSync(`${FIXTURES}landscape.jpg`) }]);
  await runOnce(page);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  await page.getByTestId('pn-result').evaluate((e) => Promise.all(e.getAnimations({ subtree: true }).map((a) => a.finished)));
  const a11y = await new AxeBuilder({ page }).include('.tool-root').analyze();
  expect(a11y.violations.map((v) => v.id)).toEqual([]);
});

/* ---------------- the real model (local only) ---------------- */

/** Camera-like noise on a clean 8-bit picture: to linear light, an RGGB sensor mosaic with photon
 * (Poisson, approximated) and read noise, bilinear demosaicing, back to sRGB. Returns 16-bit RGB. */
function cameraNoise(clean: Img16, gain: number, read: number): Img16 {
  const { w, h } = clean, lin = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  const enc = (v: number) => { v = Math.min(1, Math.max(0, v)); return v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055; };
  const ch = (x: number, y: number) => (y % 2 === 0 ? (x % 2 === 0 ? 0 : 1) : x % 2 === 0 ? 1 : 2);
  const m = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const v = lin(clean.data[(y * w + x) * 3 + ch(x, y)] / 65535);
    m[y * w + x] = v + gauss() * Math.sqrt(v * gain + read * read);
  }
  const out = new Uint16Array(w * h * 3);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) for (let c = 0; c < 3; c++) {
    let s = 0, n = 0;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
      const xx = x + i, yy = y + j;
      if (xx < 0 || yy < 0 || xx >= w || yy >= h || ch(xx, yy) !== c) continue;
      const wt = (i ? 0.5 : 1) * (j ? 0.5 : 1); s += wt * m[yy * w + xx]; n += wt;
    }
    out[(y * w + x) * 3 + c] = Math.round(enc(s / n) * 65535);
  }
  return { w, h, data: out };
}

test('the real AI model beats the classic filter on noisy/clean pairs (PSNR and SSIM)', async ({ page }) => {
  test.skip(!REAL, 'set TB_PHOTO_DENOISE_MODEL to a local copy of the model to run this');
  test.setTimeout(900_000);
  await open(page, { model: REAL });
  const photo = readFileSync(fileURLToPath(new URL('./assets/portrait.jpg', import.meta.url)));
  const result = async (file: Buffer, mode: string) => {
    const clear = page.getByRole('button', { name: 'Clear' });
    if (await clear.isVisible()) await clear.click();
    await drop(page, [{ name: 'pair.png', mimeType: 'image/png', buffer: file }]);
    await choose(page, 'Method', mode);
    await page.locator('#pn-detail').fill('0');
    await page.locator('#pn-luma').fill('100');
    await page.locator('#pn-color').fill('100');
    console.log('run', mode, new Date().toISOString());
    await page.getByRole('button', { name: /^Remove noise/ }).click();
    await expect(page.getByTestId('pn-result').or(page.locator('.tool-root p.error'))).toBeVisible({ timeout: 600_000 });
    if (!(await page.getByTestId('pn-result').isVisible())) throw new Error(`The tool said: ${await page.locator('.tool-root').innerText()}`);
    await choose(page, 'Save as', 'PNG 16-bit');
    const { path } = await download(page, () => page.getByRole('button', { name: 'Download PNG' }).click());
    return readPng16(new Uint8Array(readFileSync(path)));
  };
  const asPng16 = (m: Img16) => Buffer.from(png16(m.w, m.h, deflateSync(png16Rows(m))));
  const to8 = (m: Img16): Img16 => ({ ...m, data: m.data.map((v) => Math.round(v / 257) * 257) });
  // 1. The standard synthetic benchmark: a public-domain portrait (tests/assets/README.md), 512 × 512, white Gaussian noise σ = 20/255.
  const g = await noisyPng(page, 512, 512, 20 / 255, 11, photo);
  // 2. Camera-like high-ISO noise on the same picture (what the tool is for).
  seedState = 21;
  const cam = to8(cameraNoise(g.clean, 0.012, 0.006));
  // Its clean reference: the same sensor and demosaicing with no noise.
  const camClean = cameraNoise(g.clean, 0, 0);
  const pairs: [string, Buffer, Img16, Img16][] = [
    ['gaussian σ20', g.noisy, g.clean, await (async () => { const px = await page.evaluate(async (b) => { const bmp = await createImageBitmap(new Blob([new Uint8Array(b)])); const c = new OffscreenCanvas(bmp.width, bmp.height); const x = c.getContext('2d')!; x.drawImage(bmp, 0, 0); return Array.from(x.getImageData(0, 0, c.width, c.height).data); }, Array.from(g.noisy)); const d = new Uint16Array(512 * 512 * 3); for (let i = 0; i < 512 * 512; i++) for (let k = 0; k < 3; k++) d[i * 3 + k] = px[i * 4 + k] * 257; return { w: 512, h: 512, data: d }; })()],
    ['camera high ISO', asPng16(cam), camClean, cam],
  ];
  const all: Record<string, Record<string, number[]>> = {};
  for (const [label, file, clean, noisy] of pairs) {
    const ai = await result(file, 'AI (best quality)');
    const classic = await result(file, 'Classic (fast)');
    all[label] = { noisy: [psnr(noisy, clean), ssim(noisy, clean)], classic: [psnr(classic, clean), ssim(classic, clean)], ai: [psnr(ai, clean), ssim(ai, clean)] };
  }
  console.log('PSNR dB / SSIM', JSON.stringify(all));
  const cam2 = all['camera high ISO'];
  expect(cam2.classic[0]).toBeGreaterThan(cam2.noisy[0]);
  expect(cam2.ai[0]).toBeGreaterThan(cam2.classic[0]);
  expect(cam2.ai[1]).toBeGreaterThan(cam2.classic[1]);
});
