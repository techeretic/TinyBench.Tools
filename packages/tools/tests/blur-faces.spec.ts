// Blur Faces & Plates (TOOL-111), with the real detectors served by the playground and a
// public-domain group photo (tests/assets/README.md) that has GPS data added.
import AxeBuilder from '@axe-core/playwright';
import { readFileSync } from 'node:fs';
import type { Page } from '@playwright/test';
import { test, expect, openTool, download, unzip, FIXTURES } from './helpers';
import { decodeFaces, nms, priors, runs, type Box } from '../src/lib/detect';

const GROUP = FIXTURES + 'group-gps.jpg';
/** One face in the 2400 × 1920 group photo (the man on the far left), in its pixels. */
const FACE = { x: 791, y: 513, w: 116, h: 143 };

async function getModel(page: Page, name: RegExp) {
  const panel = page.getByTestId('model-panel').last();
  await expect(panel).not.toHaveAttribute('data-status', 'checking');
  await expect(page.getByTestId('model-note').last()).toContainText(name);
  await panel.getByRole('button', { name: /Download the model/ }).click();
  await expect(panel).toHaveAttribute('data-status', 'ready', { timeout: 60_000 });
}

/** Detail (mean absolute difference between neighbours) inside a box of an image. */
async function detail(page: Page, bytes: Buffer, b: typeof FACE) {
  return page.evaluate(async ([arr, b]) => {
    const bmp = await createImageBitmap(new Blob([new Uint8Array(arr as number[])]));
    const c = document.createElement('canvas'); c.width = bmp.width; c.height = bmp.height;
    const g = c.getContext('2d')!; g.drawImage(bmp, 0, 0);
    const box = b as { x: number; y: number; w: number; h: number };
    const d = g.getImageData(box.x, box.y, box.w, box.h).data;
    let s = 0, n = 0;
    for (let y = 0; y < box.h; y++) for (let x = 1; x < box.w; x++) { const p = (y * box.w + x) * 4; s += Math.abs(d[p] - d[p - 4]); n++; }
    return { detail: s / n, w: bmp.width, h: bmp.height };
  }, [Array.from(bytes), b] as const);
}

const exifIn = (b: Buffer) => b.includes(Buffer.from('Exif\0\0')) || b.includes(Buffer.from('GPS'));

test('group photo: all 10 faces found and blurred, GPS removed, nothing sent off the page', async ({ page }) => {
  test.setTimeout(180_000);
  const offsite: string[] = [];
  page.on('request', (r) => { if (!/^(blob:)?http:\/\/localhost|^https:\/\/huggingface\.co\/pshetye\/[^/]+\/resolve\//.test(r.url())) offsite.push(r.url()); }); // model copies: refused in tests (helpers.ts)
  const input = readFileSync(GROUP);
  expect(exifIn(input)).toBe(true);
  await openTool(page, 'blur-faces');
  await getModel(page, /face detection model \(227 KB\)/);
  await page.locator('.dropzone input[type=file]').first().setInputFiles(GROUP);
  await page.getByRole('button', { name: 'Find faces' }).click();
  await expect(page.getByTestId('fb-summary')).toContainText(/Found 1[01] faces/, { timeout: 120_000 });
  const boxes = page.getByRole('button', { name: /^Face \d+: covered$/ });
  expect(await boxes.count()).toBeGreaterThanOrEqual(10);

  const out = await download(page, () => page.getByRole('button', { name: 'Download JPG' }).click());
  expect(out.name).toBe('group-gps-blurred.jpg');
  const bytes = readFileSync(out.path);
  expect(exifIn(bytes)).toBe(false);
  const before = await detail(page, input, FACE), after = await detail(page, bytes, FACE);
  expect([after.w, after.h]).toEqual([2400, 1920]);
  expect(after.detail).toBeLessThan(before.detail * 0.35);
  expect(offsite).toEqual([]);
});

test('boxes: leave a face uncovered, draw one by hand, other styles, ZIP of two', async ({ page }) => {
  test.setTimeout(180_000);
  await openTool(page, 'blur-faces');
  await getModel(page, /face detection model/);
  await page.locator('.dropzone input[type=file]').first().setInputFiles(GROUP);
  await page.getByRole('button', { name: 'Find faces' }).click();
  await expect(page.getByTestId('fb-summary')).toContainText('Found', { timeout: 120_000 });
  const n = await page.getByRole('button', { name: /^Face \d+: covered$/ }).count();

  await page.getByRole('button', { name: 'Face 1: covered' }).click();
  await expect(page.getByRole('button', { name: 'Face 1: not covered' })).toBeVisible();
  await expect(page.getByRole('button', { name: /^Face \d+: covered$/ })).toHaveCount(n - 1);

  // Drag a box in the top-left corner (part of the mural).
  const layer = page.locator('.fb-layer');
  const r = (await layer.boundingBox())!;
  await page.mouse.move(r.x + 10, r.y + 10);
  await page.mouse.down();
  await page.mouse.move(r.x + r.width * 0.2, r.y + r.height * 0.15, { steps: 5 });
  await page.mouse.up();
  await expect(page.getByRole('button', { name: 'Your box 1: covered' })).toBeVisible();

  await page.getByRole('radio', { name: 'Solid color' }).click();
  const solid = readFileSync((await download(page, () => page.getByRole('button', { name: 'Download JPG' }).click())).path);
  // The hand-drawn box is solid black now (JPEG keeps it near 0).
  const corner = await page.evaluate(async (arr) => {
    const bmp = await createImageBitmap(new Blob([new Uint8Array(arr)]));
    const c = document.createElement('canvas'); c.width = bmp.width; c.height = bmp.height;
    const g = c.getContext('2d')!; g.drawImage(bmp, 0, 0);
    return Array.from(g.getImageData(Math.round(bmp.width * 0.1), Math.round(bmp.height * 0.07), 1, 1).data.slice(0, 3));
  }, Array.from(solid));
  expect(Math.max(...corner)).toBeLessThan(25);
  await page.getByRole('radio', { name: 'Pixelate' }).click();

  await page.locator('.dropzone input[type=file]').first().setInputFiles({ name: 'second.png', mimeType: 'image/png', buffer: readFileSync(FIXTURES + 'noise.png') });
  // The second photo was never checked: that is said before anything is saved.
  await page.getByRole('button', { name: 'Download all (ZIP)' }).click();
  const ask = page.getByTestId('fb-unchecked');
  await expect(ask).toContainText('This photo wasn’t checked, so faces in it may not be covered: second.png');
  const some = await download(page, () => ask.getByRole('button', { name: 'Save only the checked photos' }).click());
  expect(Object.keys(unzip(some.path))).toEqual(['group-gps-blurred.jpg']);
  await expect(ask).toHaveCount(0);
  await page.getByRole('button', { name: 'Download all (ZIP)' }).click();
  const all = await download(page, () => ask.getByRole('button', { name: 'Save all anyway' }).click());
  expect(Object.keys(unzip(all.path)).sort()).toEqual(['group-gps-blurred.jpg', 'second-blurred.png']);

  // Once every photo is checked, one press saves them all.
  await page.getByRole('button', { name: /^Find faces/ }).click();
  await expect(page.getByRole('button', { name: 'Download all (ZIP)' })).toBeEnabled({ timeout: 120_000 });
  const zip = await download(page, () => page.getByRole('button', { name: 'Download all (ZIP)' }).click());
  expect(Object.keys(unzip(zip.path)).sort()).toEqual(['group-gps-blurred.jpg', 'second-blurred.png']);
});

test('a photo whose check fails is not saved without asking', async ({ page }) => {
  await openTool(page, 'blur-faces');
  await getModel(page, /face detection model/);
  await page.locator('.dropzone input[type=file]').first().setInputFiles([1, 2].map((n) => ({ name: `p${n}.png`, mimeType: 'image/png', buffer: readFileSync(FIXTURES + 'noise.png') })));
  // The second photo can't be read by the detector.
  await page.evaluate(() => {
    const real = OffscreenCanvasRenderingContext2D.prototype.getImageData, real2 = CanvasRenderingContext2D.prototype.getImageData;
    const seen = new Set<unknown>();
    const wrap = (f: typeof real) => function (this: { canvas: unknown }, ...a: Parameters<typeof real>) { seen.add(this.canvas); if (seen.size > 1) throw new Error('Out of memory'); return f.apply(this as never, a); };
    OffscreenCanvasRenderingContext2D.prototype.getImageData = wrap(real) as typeof real;
    CanvasRenderingContext2D.prototype.getImageData = wrap(real2 as never) as never;
  });
  await page.getByRole('button', { name: /^Find faces/ }).click();
  await expect(page.getByRole('button', { name: 'Download all (ZIP)' })).toBeEnabled({ timeout: 60_000 });
  await page.getByRole('button', { name: 'Download all (ZIP)' }).click();
  await expect(page.getByTestId('fb-unchecked')).toContainText('p2.png');
});

test('a 24 MP photo: faces still found, output within the canvas limit', async ({ page }) => {
  test.setTimeout(240_000);
  await openTool(page, 'blur-faces');
  await getModel(page, /face detection model/);
  const big = await page.evaluate(async (arr) => {
    const bmp = await createImageBitmap(new Blob([new Uint8Array(arr)]));
    const c = document.createElement('canvas'); c.width = 6000; c.height = 4000;
    const g = c.getContext('2d')!; g.fillStyle = '#ddd'; g.fillRect(0, 0, 6000, 4000);
    g.drawImage(bmp, 600, 400, 4800, 3840 * 0.8); // the group, 2× size, on a wider background
    const b: Blob = await new Promise((r) => c.toBlob((x) => r(x!), 'image/jpeg', 0.9));
    return Array.from(new Uint8Array(await b.arrayBuffer()));
  }, Array.from(readFileSync(GROUP)));
  await page.locator('.dropzone input[type=file]').first().setInputFiles({ name: 'big.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(big) });
  await page.getByRole('button', { name: 'Find faces' }).click();
  await expect(page.getByTestId('fb-summary')).toContainText(/Found 1[01] faces/, { timeout: 200_000 });
  await expect(page.getByText(/saved at about 16 MP/)).toBeVisible();
  const out = readFileSync((await download(page, () => page.getByRole('button', { name: 'Download JPG' }).click())).path);
  const dims = await detail(page, out, { x: 0, y: 0, w: 2, h: 2 });
  expect(dims.w * dims.h).toBeLessThanOrEqual(16_000_000);
  expect(dims.w / dims.h).toBeCloseTo(1.5, 2);
});

test('license plates: optional second model, with a reliability note', async ({ page }) => {
  test.setTimeout(120_000);
  await openTool(page, 'blur-faces');
  await getModel(page, /face detection model/);
  await page.getByLabel('Also find license plates').check();
  await expect(page.getByText('Plate detection is less reliable')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Find faces and plates' })).toHaveCount(0); // no photo yet
  await getModel(page, /license plate detection model \(4\.0 MB\)/);
  await page.locator('.dropzone input[type=file]').first().setInputFiles(GROUP);
  await page.getByRole('button', { name: 'Find faces and plates' }).click();
  await expect(page.getByTestId('fb-summary')).toContainText(/Found 1[01] faces and \d+ plates?/, { timeout: 120_000 });
});

test('detection maths', () => {
  expect(priors().length / 4).toBe(4385); // the plate model's output rows
  // Runs cover the whole photo: the full view plus tiles reaching every edge.
  const r = runs(6000, 4000, 640, 640, 2400);
  expect(r[0].scale).toBeCloseTo(640 / 6000);
  const tiles = r.slice(1), side = 640 / tiles[0].scale;
  expect(Math.min(...tiles.map((t) => t.x))).toBe(0);
  expect(Math.max(...tiles.map((t) => t.x + side))).toBeGreaterThanOrEqual(6000);
  expect(Math.max(...tiles.map((t) => t.y + side))).toBeGreaterThanOrEqual(4000);
  expect(runs(800, 600, 640, 640, 2400)).toHaveLength(1);
  // One strong cell at stride 32 decodes to a box centred in that cell.
  const out: Record<string, Float32Array> = {};
  for (const s of [8, 16, 32]) { const n = (640 / s) ** 2; out[`cls_${s}`] = new Float32Array(n); out[`obj_${s}`] = new Float32Array(n); out[`bbox_${s}`] = new Float32Array(n * 4); }
  const i = 3 * 20 + 5; // row 3, column 5
  out.cls_32[i] = 0.9; out.obj_32[i] = 0.9; out.bbox_32.set([0.5, 0.5, Math.log(2), Math.log(3)], i * 4);
  const [b] = decodeFaces(out);
  expect([b.x, b.y, b.w, b.h].map((v) => Math.round(v * 1000) / 1000)).toEqual([5.5 * 32 - 32, 3.5 * 32 - 48, 64, 96]);
  // Overlapping and nested boxes merge into one box covering them all; separate ones stay.
  const box = (x: number, score: number, w = 100): Box => ({ x, y: 0, w, h: 100, score, kind: 'face' });
  const merged = nms([box(0, 0.8), box(10, 0.9), box(300, 0.7), box(20, 0.95, 30)]);
  expect(merged.map((k) => [k.score, k.x, k.w])).toEqual([[0.95, 0, 110], [0.7, 300, 100]]);
});

for (const scheme of ['light', 'dark'] as const) {
  test(`accessibility with boxes (${scheme})`, async ({ page }) => {
    test.setTimeout(120_000);
    await page.emulateMedia({ colorScheme: scheme });
    await openTool(page, 'blur-faces');
    await page.evaluate((s) => { document.documentElement.dataset.scheme = s; }, scheme);
    await getModel(page, /face detection model/);
    await page.locator('.dropzone input[type=file]').first().setInputFiles(GROUP);
    await page.getByRole('button', { name: 'Find faces' }).click();
    await expect(page.getByTestId('fb-summary')).toContainText('Found', { timeout: 120_000 });
    const v = await new AxeBuilder({ page }).include('.tool-root').withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
    expect(v.violations.map((x) => x.id)).toEqual([]);
  });
}
