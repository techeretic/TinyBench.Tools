// Portrait Blur (TOOL-118). The real depth model (26 MB, 8-bit) was checked natively against the
// full-precision export (correlation 0.999) and in the browser on a 12 MP photo (see the ticket).
// Here a tiny stand-in (tests/assets/depth-double: the same input and output; "depth" is the red
// channel) is seeded into browser storage, so CI checks the whole path: depth, auto focus, tap
// to focus, blur levels, full-size download and the 16 MP limit.
import AxeBuilder from '@axe-core/playwright';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import type { Page } from '@playwright/test';
import { test, expect, openTool, download } from './helpers';
import {
  autoFocus, blurAmount, depthAt, depthInputSize, levelAlpha, LEVELS, normalizeDepth, weightedBlur,
} from '../src/lib/portrait';

const MODEL = fileURLToPath(new URL('./assets/depth-double/model.onnx', import.meta.url));

async function seed(page: Page) {
  const bytes = Array.from(readFileSync(MODEL));
  await page.evaluate(async (bytes) => {
    const root = await (await navigator.storage.getDirectory()).getDirectoryHandle('ai-models', { create: true });
    const dir = await root.getDirectoryHandle('depth-v1', { create: true });
    const put = async (name: string, b: Uint8Array) => { const w = await (await dir.getFileHandle(name, { create: true })).createWritable(); await w.write(b as BlobPart); await w.close(); };
    await put('onnx__model_quantized.onnx', new Uint8Array(bytes));
    await put('meta.json', new TextEncoder().encode(JSON.stringify({ id: 'depth-v1', name: 'x', bytes: 1, savedAt: new Date().toISOString() })));
  }, bytes);
}

/**
 * A w × h checkerboard (8 px squares): the left half red and white (near, for the stand-in), the
 * right half black and cyan (far). Sharp areas keep the pattern; blurred ones turn flat.
 */
function photo(w: number, h: number) {
  const px = Buffer.alloc(w * h * 3);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const on = ((x >> 3) + (y >> 3)) & 1, o = (y * w + x) * 3;
    if (x < w / 2) { px[o] = 255; px[o + 1] = px[o + 2] = on ? 255 : 0; }
    else { px[o] = 0; px[o + 1] = px[o + 2] = on ? 255 : 0; }
  }
  return sharp(px, { raw: { width: w, height: h, channels: 3 } }).png().toBuffer();
}

async function open(page: Page, w: number, h: number) {
  await openTool(page, 'portrait-blur');
  await seed(page);
  await page.reload();
  await expect(page.getByTestId('model-panel').first()).toHaveAttribute('data-status', 'ready', { timeout: 30_000 });
  await page.locator('.dropzone input[type=file]').setInputFiles({ name: 'photo.png', mimeType: 'image/png', buffer: await photo(w, h) });
  await expect(page.getByTestId('pb-info')).toContainText('Depth ready', { timeout: 30_000 });
}

/** Standard deviation of the green channel in a 64 × 64 block centred on (x, y). */
async function detail(file: string, x: number, y: number) {
  const { data, info } = await sharp(file).raw().toBuffer({ resolveWithObject: true });
  const v: number[] = [];
  for (let j = y - 32; j < y + 32; j++) for (let i = x - 32; i < x + 32; i++) v.push(data[(j * info.width + i) * info.channels + 1]);
  const m = v.reduce((a, b) => a + b, 0) / v.length;
  return Math.sqrt(v.reduce((a, b) => a + (b - m) ** 2, 0) / v.length);
}

test('auto focus keeps the near half sharp and blurs the far half; tap to refocus; full size', async ({ page }) => {
  await open(page, 3000, 2000);
  await page.getByRole('radio', { name: 'PNG' }).click();
  let d = await download(page, () => page.getByRole('button', { name: 'Download' }).click());
  expect(d.name).toBe('photo-portrait.png');
  const m = await sharp(d.path).metadata();
  expect([m.width, m.height]).toEqual([3000, 2000]);
  expect(await detail(d.path, 600, 1000)).toBeGreaterThan(100); // near: the pattern is intact
  expect(await detail(d.path, 2400, 1000)).toBeLessThan(15); // far: flattened

  // Tap the far half: now it is sharp and the near half blurs.
  const v = page.getByRole('img', { name: /background blurred/ });
  await v.click({ position: { x: ((await v.boundingBox())!.width * 3) / 4, y: 40 } });
  d = await download(page, () => page.getByRole('button', { name: 'Download' }).click());
  expect(await detail(d.path, 2400, 1000)).toBeGreaterThan(100);
  expect(await detail(d.path, 600, 1000)).toBeLessThan(15);

  // Strength 0 keeps everything sharp; auto focus goes back to the near half.
  await page.getByRole('button', { name: 'Auto focus' }).click();
  await page.locator('#pb-strength').fill('0');
  d = await download(page, () => page.getByRole('button', { name: 'Download' }).click());
  expect(await detail(d.path, 2400, 1000)).toBeGreaterThan(100);
  expect(await detail(d.path, 600, 1000)).toBeGreaterThan(100);
});

test('depth map preview, and the subject option offers its model', async ({ page }) => {
  await open(page, 1200, 800);
  await page.getByRole('button', { name: 'Show depth map' }).click();
  await expect(page.getByRole('img', { name: /Depth map/ })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Show photo' })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Show photo' }).click();
  await expect(page.getByTestId('model-panel')).toHaveCount(1);
  await page.getByLabel(/Sharper subject edges/).check();
  await expect(page.getByTestId('model-panel')).toHaveCount(2);
});

test('the depth model download notice shows its size', async ({ page }) => {
  await openTool(page, 'portrait-blur');
  await expect(page.getByTestId('model-panel')).toContainText(/depth model \(2\d\.\d MB\)/);
});

test('a 24 MP photo is saved at the phone canvas limit, with a note', async ({ page }) => {
  await open(page, 6000, 4000);
  await expect(page.getByText('larger than phones can edit')).toBeVisible();
  const d = await download(page, () => page.getByRole('button', { name: 'Download' }).click());
  const m = await sharp(d.path).metadata();
  expect(m.width! * m.height!).toBeLessThanOrEqual(16_000_000);
  expect(m.width! / m.height!).toBeCloseTo(1.5, 2);
});

test('depth and blur maths', () => {
  expect(depthInputSize(4000, 3000)).toEqual({ w: 686, h: 518 });
  expect(depthInputSize(1000, 3000)).toEqual({ w: 518, h: 1554 });
  const n = normalizeDepth(Float32Array.from({ length: 1000 }, (_, i) => i));
  expect(n[0]).toBe(0); expect(n[999]).toBe(1); expect(n[500]).toBeCloseTo(0.5, 1);
  // A 10 × 10 map: left half near (1), right half far (0).
  const map = Float32Array.from({ length: 100 }, (_, i) => (i % 10 < 5 ? 1 : 0));
  expect(depthAt(map, 10, 10, 2, 5, 1)).toBe(1);
  expect(depthAt(map, 10, 10, 8, 5, 1)).toBe(0);
  expect(autoFocus(map, 10, 10)).toBe(1);
  const subject = Uint8ClampedArray.from({ length: 100 }, (_, i) => (i % 10 >= 5 ? 255 : 0));
  expect(autoFocus(map, 10, 10, subject)).toBe(0);
  const a = blurAmount(map, { focus: 1, falloff: 0.4 });
  expect(a[0]).toBe(0); expect(a[9]).toBe(1);
  // Nearer than the focus blurs at half the rate; the subject mask keeps pixels sharp.
  const half = blurAmount(Float32Array.of(0.5, 0.7), { focus: 0.4, falloff: 1 });
  expect(half[1]).toBeGreaterThan(half[0]);
  expect(blurAmount(map, { focus: 1, falloff: 0.4, subject })[9]).toBe(0);
  // Level alphas build up one after another.
  const amt = Float32Array.of(0, 0.5, 1);
  expect(Array.from(levelAlpha(amt, 1))).toEqual([0, 255, 255]);
  expect(Array.from(levelAlpha(amt, LEVELS))).toEqual([0, 0, 255]);
});

test('weighted blur keeps the sharp subject from bleeding into the background', () => {
  const w = 40, h = 1, rgba = new Uint8ClampedArray(w * 4), weight = new Uint8ClampedArray(w);
  for (let x = 0; x < w; x++) { const white = x < 20; rgba.set(white ? [255, 255, 255, 255] : [0, 0, 0, 255], x * 4); weight[x] = white ? 0 : 255; }
  const out = weightedBlur(rgba, weight, w, h, 10);
  expect(out[22 * 4]).toBe(0); // next to the white subject, the background stays black
  const plain = weightedBlur(rgba, new Uint8ClampedArray(w).fill(255), w, h, 10);
  expect(plain[22 * 4]).toBeGreaterThan(50); // an ordinary blur would have a halo
  expect(out[3]).toBe(255);
});

for (const scheme of ['light', 'dark'] as const) {
  test(`accessibility (${scheme})`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await open(page, 1200, 800);
    await page.evaluate((s) => { document.documentElement.dataset.scheme = s; }, scheme);
    await page.waitForTimeout(300);
    const v = await new AxeBuilder({ page }).include('.tool-root').withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
    expect(v.violations.map((x) => `${x.id}: ${x.nodes[0]?.target}`)).toEqual([]);
  });
}
