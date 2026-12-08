// Object Eraser (TOOL-117). The real model (88 MB) was checked natively: it removed a dog's
// tail cleanly against grass, and matched the full-precision export closely (see the ticket).
// Here a 1 KB stand-in (tests/assets/inpaint-double: the same inputs and output; it fills the
// masked pixels with green) is seeded into browser storage, so CI checks the whole path:
// painting, the square around the stroke, scaling, blending back, undo/redo and the download.
import AxeBuilder from '@axe-core/playwright';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import type { Page } from '@playwright/test';
import { test, expect, openTool, download } from './helpers';
import { SIDE, blend, cropFor, dilate, feather, fitPixels, maskBox, modelInputs } from '../src/lib/inpaint';

const MODEL = fileURLToPath(new URL('./assets/inpaint-double/model.onnx', import.meta.url));

async function seed(page: Page) {
  const bytes = Array.from(readFileSync(MODEL));
  await page.evaluate(async (bytes) => {
    const root = await (await navigator.storage.getDirectory()).getDirectoryHandle('ai-models', { create: true });
    const dir = await root.getDirectoryHandle('inpaint-v1', { create: true });
    const put = async (name: string, b: Uint8Array) => { const w = await (await dir.getFileHandle(name, { create: true })).createWritable(); await w.write(b as BlobPart); await w.close(); };
    await put('inpainting_lama_2025jan.onnx', new Uint8Array(bytes));
    await put('meta.json', new TextEncoder().encode(JSON.stringify({ id: 'inpaint-v1', name: 'x', bytes: 1, savedAt: new Date().toISOString() })));
  }, bytes);
}

/** A grey photo (w × h) as PNG. */
const photo = (w: number, h: number) => sharp({ create: { width: w, height: h, channels: 3, background: { r: 128, g: 128, b: 128 } } }).png().toBuffer();

async function open(page: Page, w: number, h: number) {
  await openTool(page, 'object-eraser');
  await seed(page);
  await page.reload();
  await expect(page.getByTestId('model-panel')).toHaveAttribute('data-status', 'ready', { timeout: 30_000 });
  await page.locator('.dropzone input[type=file]').setInputFiles({ name: 'street.png', mimeType: 'image/png', buffer: await photo(w, h) });
  await expect(page.locator('.oe-mask')).toBeVisible();
}

/** Drags across the photo from (fx0, fy0) to (fx1, fy1), as fractions of its on-screen size. */
async function stroke(page: Page, fx0: number, fy0: number, fx1: number, fy1: number) {
  await page.locator('.oe-mask').scrollIntoViewIfNeeded();
  const r = (await page.locator('.oe-mask').boundingBox())!;
  await page.mouse.move(r.x + r.width * fx0, r.y + r.height * fy0);
  await page.mouse.down();
  for (let i = 1; i <= 8; i++) await page.mouse.move(r.x + r.width * (fx0 + ((fx1 - fx0) * i) / 8), r.y + r.height * (fy0 + ((fy1 - fy0) * i) / 8));
  await page.mouse.up();
}

const pixel = async (file: string, x: number, y: number) => {
  const { data, info } = await sharp(file).raw().toBuffer({ resolveWithObject: true });
  const o = (y * info.width + x) * info.channels;
  return [data[o], data[o + 1], data[o + 2]];
};

test('paint, fill at full resolution, undo and redo, download at the original size', async ({ page }) => {
  await open(page, 3000, 2000);
  await stroke(page, 0.45, 0.5, 0.55, 0.5);
  await expect(page.getByTestId('oe-info')).toContainText('Filled in', { timeout: 30_000 });

  let d = await download(page, () => page.getByRole('button', { name: 'Download' }).click());
  expect(d.name).toBe('street-edited.png');
  expect(await sharp(d.path).metadata()).toMatchObject({ width: 3000, height: 2000 });
  // Filled where painted, untouched elsewhere.
  const [r, g, b] = await pixel(d.path, 1500, 1000);
  expect(g).toBeGreaterThan(180); expect(r).toBeLessThan(30); expect(b).toBeLessThan(30);
  expect(await pixel(d.path, 200, 200)).toEqual([128, 128, 128]);
  expect(await pixel(d.path, 1500, 1300)).toEqual([128, 128, 128]);

  // Undo puts the grey back; redo the fill.
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(page.getByRole('button', { name: 'Download' })).toBeDisabled();
  await page.getByRole('button', { name: 'Redo' }).click();
  d = await download(page, () => page.getByRole('button', { name: 'Download' }).click());
  expect((await pixel(d.path, 1500, 1000))[1]).toBeGreaterThan(180);

  // Undo, then paint somewhere else: only the new area is filled.
  await page.getByRole('button', { name: 'Undo' }).click();
  await stroke(page, 0.2, 0.35, 0.25, 0.35);
  await expect(page.getByTestId('oe-info')).toContainText('Filled in', { timeout: 30_000 });
  d = await download(page, () => page.getByRole('button', { name: 'Download' }).click());
  expect(await pixel(d.path, 1500, 1000)).toEqual([128, 128, 128]);
  // The new stroke, at about 35% down (where exactly depends on scrolling).
  const column = await Promise.all(Array.from({ length: 30 }, (_, i) => pixel(d.path, 675, 550 + i * 10)));
  expect(column.some(([r, g]) => g > 180 && r < 30)).toBe(true);

  // Compare shows the original and stops painting.
  await page.getByRole('button', { name: 'Show original' }).click();
  await expect(page.getByRole('img', { name: 'The original photo' })).toBeVisible();
  await page.getByRole('button', { name: 'Show edited' }).click();
});

test('a 24 MP photo is scaled to the phone canvas limit, with a note', async ({ page }) => {
  await open(page, 6000, 4000);
  await expect(page.getByText('larger than phones can edit')).toBeVisible();
  await stroke(page, 0.1, 0.1, 0.15, 0.1);
  await expect(page.getByTestId('oe-info')).toContainText('Filled in', { timeout: 30_000 });
  const d = await download(page, () => page.getByRole('button', { name: 'Download' }).click());
  const m = await sharp(d.path).metadata();
  expect(m.width! * m.height!).toBeLessThanOrEqual(16_000_000);
  expect(m.width! / m.height!).toBeCloseTo(1.5, 2);
});

test('the download notice; no painting until the model is there', async ({ page }) => {
  await openTool(page, 'object-eraser');
  await expect(page.getByTestId('model-note')).toContainText(/inpainting model \(8\d\.\d MB\)/);
  await page.locator('.dropzone input[type=file]').setInputFiles({ name: 'p.png', mimeType: 'image/png', buffer: await photo(800, 600) });
  await expect(page.getByText('Download the model above to start erasing.')).toBeVisible();
});

test('crop squares, masks and blending', () => {
  // A small stroke: a 512 square at the photo's own scale, centred and inside the photo.
  expect(cropFor({ x: 1000, y: 800, w: 40, h: 30 }, 4000, 3000)).toEqual({ x: 764, y: 559, w: 512, h: 512 });
  // Near a corner: moved inside.
  expect(cropFor({ x: 5, y: 5, w: 20, h: 20 }, 4000, 3000)).toEqual({ x: 0, y: 0, w: 512, h: 512 });
  // A big stroke: twice its size for context.
  expect(cropFor({ x: 1000, y: 1000, w: 600, h: 300 }, 4000, 3000)).toEqual({ x: 700, y: 550, w: 1200, h: 1200 });
  // A small photo: the largest square it has.
  expect(cropFor({ x: 10, y: 10, w: 50, h: 50 }, 300, 200)).toEqual({ x: 0, y: 0, w: 200, h: 200 });
  // A stroke wider than the photo is tall: covered, not cropped off.
  const wide = cropFor({ x: 100, y: 50, w: 1800, h: 20 }, 2000, 600);
  expect(wide.w).toBeGreaterThanOrEqual(1800); expect(wide.h).toBe(600); expect(wide.x).toBeLessThanOrEqual(100);

  const m = new Uint8Array(10 * 10); m[55] = 255;
  expect(maskBox(m, 10, 10)).toEqual({ x: 5, y: 5, w: 1, h: 1 });
  expect(maskBox(new Uint8Array(4), 2, 2)).toBeNull();
  const g = dilate(m, 10, 10, 2);
  expect(maskBox(g, 10, 10)).toEqual({ x: 3, y: 3, w: 5, h: 5 });
  const f = feather(g, 10, 10, 1);
  expect(f[55]).toBe(255); expect(f[0]).toBe(0); expect(f[33]).toBeGreaterThan(0); expect(f[33]).toBeLessThan(255);

  const rgba = new Uint8ClampedArray(SIDE * SIDE * 4).fill(255);
  const mask = new Uint8Array(SIDE * SIDE); mask[0] = 255;
  const { image, mask: mk } = modelInputs(rgba, mask);
  expect(image[0]).toBe(0); expect(image[1]).toBe(1); expect(mk[0]).toBe(1); expect(mk[1]).toBe(0);

  const base = new Uint8ClampedArray([100, 100, 100, 255, 100, 100, 100, 255]);
  blend(base, new Uint8ClampedArray([200, 0, 0, 255, 200, 0, 0, 255]), new Uint8Array([255, 128]));
  expect(Array.from(base)).toEqual([200, 0, 0, 255, 150, 50, 50, 255]);
  expect(fitPixels(6000, 4000, 16_000_000)).toMatchObject({ w: 4898, h: 3265 });
});

for (const scheme of ['light', 'dark'] as const) {
  test(`accessibility (${scheme})`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await open(page, 1200, 800);
    await page.evaluate((s) => { document.documentElement.dataset.scheme = s; }, scheme);
    await stroke(page, 0.4, 0.4, 0.6, 0.4);
    await expect(page.getByTestId('oe-info')).toContainText('Filled in', { timeout: 30_000 });
    await page.waitForTimeout(300);
    const v = await new AxeBuilder({ page }).include('.tool-root').withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
    expect(v.violations.map((x) => `${x.id}: ${x.nodes[0]?.target}`)).toEqual([]);
  });
}
