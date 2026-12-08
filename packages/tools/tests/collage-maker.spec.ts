// Collage Maker (TOOL-123): layouts, keyboard and pointer editing, export size and speed with
// nine 12-megapixel photos (target: under 2 s at 4096 px), and accessibility.
import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { test, expect, openTool } from './helpers';
import { LAYOUTS, frameSize, layoutsFor, mosaic, placeCells, sourceRect, panBy, VIEW } from '../src/lib/collage';

const COLORS = ['#e11d48', '#2563eb', '#16a34a', '#f59e0b', '#7c3aed', '#0891b2', '#db2777', '#65a30d', '#ea580c', '#475569', '#0d9488', '#9333ea'];

/** JPEG photos made in the page: a solid color, with a white square in the top-left corner. */
async function photos(page: Page, n: number, w = 4000, h = 3000) {
  const data = await page.evaluate(async ({ n, w, h, COLORS }) => {
    const out: string[] = [];
    for (let i = 0; i < n; i++) {
      const c = new OffscreenCanvas(w, h);
      const x = c.getContext('2d')!;
      x.fillStyle = COLORS[i]; x.fillRect(0, 0, w, h);
      x.fillStyle = '#ffffff'; x.fillRect(0, 0, w / 8, h / 8);
      const b = await c.convertToBlob({ type: 'image/jpeg', quality: 0.9 });
      const bytes = new Uint8Array(await b.arrayBuffer());
      let s = ''; for (let k = 0; k < bytes.length; k += 0x8000) s += String.fromCharCode(...bytes.subarray(k, k + 0x8000));
      out.push(btoa(s));
    }
    return out;
  }, { n, w, h, COLORS });
  return data.map((b64, i) => ({ name: `photo-${i + 1}.jpg`, mimeType: 'image/jpeg', buffer: Buffer.from(b64, 'base64') }));
}

const hex = (c: string) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
const near = (a: number[], b: number[], tol = 40) => a.every((v, i) => Math.abs(v - b[i]) <= tol);

/** Pixel of the preview canvas at a fraction of its size. */
async function previewAt(page: Page, fx: number, fy: number) {
  return page.locator('.cm-canvas').evaluate((c: HTMLCanvasElement, [fx, fy]) => [...c.getContext('2d')!.getImageData(Math.floor(c.width * fx), Math.floor(c.height * fy), 1, 1).data].slice(0, 3), [fx, fy]);
}

async function load(page: Page, n: number, w?: number, h?: number) {
  await openTool(page, 'collage-maker');
  const files = await photos(page, n, w, h);
  await page.locator('.dropzone input[type=file]').setInputFiles(files);
  await expect(page.getByRole('list', { name: 'Photos' }).locator('li')).toHaveCount(n, { timeout: 30_000 });
}

test('nine 12 MP photos: a 4096 px grid exports quickly, each photo in its cell', async ({ page }) => {
  test.setTimeout(120_000);
  await load(page, 9);
  await page.getByRole('radio', { name: 'Grid of nine' }).click();
  await page.getByLabel('Size (long side)').selectOption('4096');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download 4096 × 4096' }).click()]);
  expect(dl.suggestedFilename()).toBe('collage.jpg');
  const msg = await page.getByTestId('cm-result').textContent();
  const secs = Number(/in ([\d.]+) s/.exec(msg ?? '')![1]);
  console.log('export seconds', secs);
  expect(secs).toBeLessThan(2);
  // Check the file: 4096 square, photo i at the center of cell i.
  const buf = Buffer.from(await (await import('node:fs/promises')).readFile(await dl.path()));
  const px = await page.evaluate(async (b64) => {
    const bmp = await createImageBitmap(await (await fetch(`data:image/jpeg;base64,${b64}`)).blob());
    const c = new OffscreenCanvas(bmp.width, bmp.height); const x = c.getContext('2d')!; x.drawImage(bmp, 0, 0);
    const at = (fx: number, fy: number) => [...x.getImageData(Math.floor(bmp.width * fx), Math.floor(bmp.height * fy), 1, 1).data].slice(0, 3);
    return { w: bmp.width, h: bmp.height, cells: Array.from({ length: 9 }, (_, i) => at(((i % 3) + 0.5) / 3, (Math.floor(i / 3) + 0.5) / 3)) };
  }, buf.toString('base64'));
  expect([px.w, px.h]).toEqual([4096, 4096]);
  px.cells.forEach((c, i) => expect(near(c, hex(COLORS[i])), `cell ${i}`).toBe(true));
});

test('keyboard: swap with [ and ], zoom with + and −, pan with arrows', async ({ page }) => {
  await load(page, 3, 1200, 800);
  await page.getByRole('radio', { name: 'Three columns' }).click();
  const cell0 = page.locator('[data-cell="0"]');
  await cell0.focus();
  expect(near(await previewAt(page, 1 / 6, 0.5), hex(COLORS[0]))).toBe(true);
  await page.keyboard.press(']');
  await expect(page.locator('[data-cell="1"]')).toBeFocused();
  expect(near(await previewAt(page, 1 / 6, 0.5), hex(COLORS[1]))).toBe(true);
  expect(near(await previewAt(page, 0.5, 0.5), hex(COLORS[0]))).toBe(true);
  await page.keyboard.press('[');
  await expect(cell0).toBeFocused();
  expect(near(await previewAt(page, 1 / 6, 0.5), hex(COLORS[0]))).toBe(true);
  // Photos are 3:2 in tall cells: panning left brings the white corner into view.
  const corner = () => previewAt(page, 0.02, 0.02);
  expect(near(await corner(), hex(COLORS[0]))).toBe(true);
  for (let i = 0; i < 30; i++) await page.keyboard.press('ArrowLeft');
  for (let i = 0; i < 30; i++) await page.keyboard.press('ArrowUp');
  await expect.poll(async () => near(await corner(), [255, 255, 255])).toBe(true);
  await page.keyboard.press('+');
  await page.keyboard.press('+');
  await expect(page.getByLabel('Zoom, cell 1')).toHaveValue('120');
  await page.keyboard.press('-');
  await expect(page.getByLabel('Zoom, cell 1')).toHaveValue('110');
});

test('drag a photo onto another cell to swap; shapes set the size', async ({ page }) => {
  await load(page, 2, 1200, 800);
  await page.getByRole('radio', { name: 'Side by side' }).click();
  const a = await page.locator('[data-cell="0"]').boundingBox();
  const b = await page.locator('[data-cell="1"]').boundingBox();
  await page.mouse.move(a!.x + a!.width / 2, a!.y + a!.height / 2);
  await page.mouse.down();
  await page.mouse.move(b!.x + b!.width / 2, b!.y + b!.height / 2, { steps: 8 });
  await page.mouse.up();
  await expect.poll(async () => near(await previewAt(page, 0.25, 0.5), hex(COLORS[1]))).toBe(true);
  expect(near(await previewAt(page, 0.75, 0.5), hex(COLORS[0]))).toBe(true);
  await page.getByRole('radio', { name: '9:16 story' }).click();
  await expect(page.getByRole('button', { name: 'Download 1152 × 2048' })).toBeVisible();
  await page.getByRole('radio', { name: '16:9 wide' }).click();
  await page.getByLabel('Size (long side)').selectOption('1080');
  await expect(page.getByRole('button', { name: 'Download 1080 × 608' })).toBeVisible();
});

test('spacing, blurred background and the layouts offered for each count', async ({ page }) => {
  await load(page, 3, 1200, 800);
  await page.getByLabel(/^Spacing/).fill('6');
  await page.getByRole('checkbox', { name: 'Blur the first photo behind' }).check();
  // The margin shows the blurred first photo instead of the white background.
  await expect.poll(async () => near(await previewAt(page, 0.005, 0.5), hex(COLORS[0]), 60)).toBe(true);
  await page.getByRole('checkbox', { name: 'Blur the first photo behind' }).uncheck();
  await expect.poll(async () => near(await previewAt(page, 0.005, 0.5), [255, 255, 255], 2)).toBe(true);
  const names = await page.getByRole('radiogroup', { name: 'Layout' }).getByRole('radio').evaluateAll((els) => els.map((e) => e.getAttribute('aria-label')));
  expect(names).toEqual(['Three columns', 'Three rows', 'One big, two stacked', 'One wide, two below', 'Grid', 'Mosaic', 'Film strip (across)', 'Film strip (down)']);
  await page.getByRole('button', { name: 'Remove photo-3.jpg' }).click();
  await expect(page.getByRole('radiogroup', { name: 'Layout' }).getByRole('radio', { name: 'Side by side' })).toBeVisible();
});

test('layout geometry: every layout covers the frame without overlaps, for 2 to 12 photos', () => {
  for (let n = 2; n <= 12; n++) {
    const aspects = Array.from({ length: n }, (_, i) => [1.5, 0.75, 1, 1.33][i % 4]);
    for (const frame of [1, 0.8, 0.5625, 16 / 9]) {
      for (const l of layoutsFor(n)) {
        const cells = l.cells(n, aspects, frame);
        expect(cells, `${l.id} n=${n}`).toHaveLength(n);
        const area = cells.reduce((s, c) => s + c.w * c.h, 0);
        expect(Math.abs(area - 1), `${l.id} n=${n} area`).toBeLessThan(1e-9);
        for (const c of cells) expect(c.x >= -1e-9 && c.y >= -1e-9 && c.x + c.w <= 1 + 1e-9 && c.y + c.h <= 1 + 1e-9, l.id).toBe(true);
        for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
          const a = cells[i], b = cells[j];
          const ox = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x), oy = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
          expect(ox > 1e-9 && oy > 1e-9, `${l.id} n=${n} cells ${i},${j} overlap`).toBe(false);
        }
      }
    }
  }
  expect(LAYOUTS.length).toBeGreaterThanOrEqual(20);
  // Mosaic: four landscape photos in a wide frame → one row; in a tall frame → more rows.
  expect(new Set(mosaic([1.5, 1.5, 1.5, 1.5], 6).map((c) => c.y)).size).toBe(1);
  expect(new Set(mosaic([1.5, 1.5, 1.5, 1.5], 0.5).map((c) => c.y)).size).toBeGreaterThan(2);
  // Gaps: two cells side by side in 100 × 50 with gap 10.
  expect(placeCells([{ x: 0, y: 0, w: 0.5, h: 1 }, { x: 0.5, y: 0, w: 0.5, h: 1 }], 100, 50, 10)).toEqual([{ x: 10, y: 10, w: 35, h: 30 }, { x: 55, y: 10, w: 35, h: 30 }]);
  // Cover fit, zoom and pan.
  expect(sourceRect(400, 200, 100, 100, VIEW)).toEqual({ x: 100, y: 0, w: 200, h: 200 });
  expect(sourceRect(400, 200, 100, 100, { zoom: 2, px: -1, py: 1 })).toEqual({ x: 0, y: 100, w: 100, h: 100 });
  expect(panBy(VIEW, 400, 200, 100, 100, 100, 0).px).toBe(-1);
  expect(frameSize(9 / 16, 9999)).toEqual({ w: 2304, h: 4096 });
});

for (const scheme of ['light', 'dark'] as const) {
  test(`accessibility (${scheme})`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await load(page, 4, 800, 600);
    await page.evaluate((s) => { document.documentElement.dataset.scheme = s; }, scheme);
    await page.locator('[data-cell="0"]').focus();
    await page.waitForTimeout(300);
    const v = await new AxeBuilder({ page }).include('.tool-root').withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
    expect(v.violations.map((x) => `${x.id}: ${x.nodes[0]?.target}`)).toEqual([]);
  });
}
