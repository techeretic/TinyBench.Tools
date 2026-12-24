// Image Splitter (TOOL-128).
import AxeBuilder from '@axe-core/playwright';
import { readFile } from 'node:fs/promises';
import type { Page } from '@playwright/test';
import { unzipSync } from 'fflate';
import { test, expect, openTool } from './helpers';
import { grid, joinLayout, spans, spriteFrames, tileName } from '../src/lib/split';

const b64 = (u8: Uint8Array) => Buffer.from(u8).toString('base64');

/** A busy, non-repeating w × h PNG (so any misplaced pixel shows), made in the page. */
async function noisy(page: Page, w: number, h: number, name = 'photo.png', alpha = false) {
  const data = await page.evaluate(async ([w, h, alpha]) => {
    const c = new OffscreenCanvas(w as number, h as number); const x = c.getContext('2d')!;
    const img = x.createImageData(w as number, h as number);
    let s = 12345;
    for (let i = 0; i < img.data.length; i += 4) {
      s = (s * 1103515245 + 12345) >>> 0;
      img.data[i] = s >>> 24; img.data[i + 1] = (s >>> 16) & 255; img.data[i + 2] = ((i >> 2) * 7) & 255; img.data[i + 3] = alpha ? 0 : 255;
    }
    x.putImageData(img, 0, 0);
    const b = new Uint8Array(await (await c.convertToBlob({ type: 'image/png' })).arrayBuffer());
    let t = ''; for (let i = 0; i < b.length; i += 0x8000) t += String.fromCharCode(...b.subarray(i, i + 0x8000)); return btoa(t);
  }, [w, h, alpha] as const);
  return { name, mimeType: 'image/png', buffer: Buffer.from(data, 'base64') };
}

test('3 × 3 of a 4000 × 4000 image is pixel-exact: the tiles put back together equal the original', async ({ page }) => {
  test.setTimeout(120_000);
  await openTool(page, 'image-splitter');
  const src = await noisy(page, 4000, 4000);
  await page.locator('.dropzone input[type=file]').setInputFiles(src);
  await page.getByRole('button', { name: '3 × 3', exact: true }).click();
  await expect(page.getByTestId('sp-summary')).toContainText('9 tiles, 1333–1334 × 1333–1334 px each');
  await expect(page.getByTestId('sp-cuts').locator('rect.sp-tile')).toHaveCount(9);
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download tiles (ZIP)' }).click()]);
  expect(dl.suggestedFilename()).toBe('photo-3x3.zip');
  const files = unzipSync(new Uint8Array(await readFile((await dl.path())!)));
  expect(Object.keys(files)).toEqual(['photo-1.png', 'photo-2.png', 'photo-3.png', 'photo-4.png', 'photo-5.png', 'photo-6.png', 'photo-7.png', 'photo-8.png', 'photo-9.png']);
  const tiles = grid(4000, 4000, 3, 3);
  const same = await page.evaluate(async ([orig, parts, tiles]) => {
    const load = async (s: string) => createImageBitmap(await (await fetch(`data:image/png;base64,${s}`)).blob());
    const o = await load(orig as string);
    const a = new OffscreenCanvas(4000, 4000).getContext('2d')!; a.drawImage(o, 0, 0);
    const b = new OffscreenCanvas(4000, 4000).getContext('2d')!;
    const ts = tiles as { x: number; y: number; w: number; h: number }[];
    for (let i = 0; i < ts.length; i++) { const t = await load((parts as string[])[i]); if (t.width !== ts[i].w || t.height !== ts[i].h) return `tile ${i} is ${t.width}×${t.height}`; b.drawImage(t, ts[i].x, ts[i].y); }
    const da = a.getImageData(0, 0, 4000, 4000).data, db = b.getImageData(0, 0, 4000, 4000).data;
    for (let i = 0; i < da.length; i++) if (da[i] !== db[i]) return `differs at byte ${i}`;
    return 'same';
  }, [src.buffer.toString('base64'), Object.values(files).map(b64), tiles] as const);
  expect(same).toBe('same');
  await expect(page.getByTestId('sp-done')).toContainText('Saved 9 tiles');
});

test('carousel with a gutter, row/column names and JPEG', async ({ page }) => {
  await openTool(page, 'image-splitter');
  await page.locator('.dropzone input[type=file]').setInputFiles(await noisy(page, 3060, 1000, 'wide.png'));
  await page.getByRole('button', { name: '1 × 3 (carousel)' }).click();
  await page.getByLabel('Gutter (px left out)').fill('30');
  await expect(page.getByTestId('sp-summary')).toContainText('3 tiles, 1000 × 1000 px each');
  await page.getByRole('radio', { name: 'JPEG' }).click();
  await page.getByRole('radio', { name: 'image-r1-c1, …' }).click();
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download tiles (ZIP)' }).click()]);
  expect(dl.suggestedFilename()).toBe('wide-1x3.zip');
  const files = unzipSync(new Uint8Array(await readFile((await dl.path())!)));
  expect(Object.keys(files)).toEqual(['wide-r1-c1.jpg', 'wide-r1-c2.jpg', 'wide-r1-c3.jpg']);
  for (const f of Object.values(files)) expect([f[0], f[1]]).toEqual([0xff, 0xd8]);
  // Too wide a gutter is explained, not a crash.
  await page.getByLabel('Gutter (px left out)').fill('2000');
  await expect(page.getByText('The gutter is too wide for this many tiles.')).toBeVisible();
});

test('sprite sheet: frames by size, offset and spacing; empty frames left out', async ({ page }) => {
  await openTool(page, 'image-splitter');
  // 4 × 2 frames of 32 px with 2 px spacing from a 1 px offset; the last two frames are empty.
  const sheet = await page.evaluate(async () => {
    const c = new OffscreenCanvas(1 + 4 * 34, 1 + 2 * 34); const x = c.getContext('2d')!;
    for (let i = 0; i < 6; i++) { x.fillStyle = `hsl(${i * 60} 80% 50%)`; x.fillRect(1 + (i % 4) * 34, 1 + Math.floor(i / 4) * 34, 32, 32); }
    const b = new Uint8Array(await (await c.convertToBlob({ type: 'image/png' })).arrayBuffer()); let t = ''; for (const v of b) t += String.fromCharCode(v); return btoa(t);
  });
  await page.locator('.dropzone input[type=file]').setInputFiles({ name: 'hero.png', mimeType: 'image/png', buffer: Buffer.from(sheet, 'base64') });
  await page.getByRole('radio', { name: 'Sprite sheet frames' }).click();
  for (const [l, v] of [['Frame width (px)', '32'], ['Frame height (px)', '32'], ['Offset left (px)', '1'], ['Offset top (px)', '1'], ['Spacing across (px)', '2'], ['Spacing down (px)', '2']]) await page.getByLabel(l).fill(v);
  await expect(page.getByTestId('sp-summary')).toContainText('8 frames, 32 × 32 px each');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download tiles (ZIP)' }).click()]);
  expect(dl.suggestedFilename()).toBe('hero-frames.zip');
  expect(Object.keys(unzipSync(new Uint8Array(await readFile((await dl.path())!))))).toEqual(['hero-1.png', 'hero-2.png', 'hero-3.png', 'hero-4.png', 'hero-5.png', 'hero-6.png']);
  await expect(page.getByTestId('sp-done')).toContainText('2 empty frames were left out');
});

test('join: top to bottom at the same width, reorder, gap and background', async ({ page }) => {
  await openTool(page, 'image-splitter');
  await page.getByRole('radio', { name: 'Join images' }).click();
  await page.locator('.dropzone input[type=file]').setInputFiles([await noisy(page, 800, 400, 'a.png'), await noisy(page, 400, 400, 'b.png')]);
  await expect(page.getByRole('button', { name: 'Download joined image (800 × 1200 px)' })).toBeVisible(); // b scaled to 800 × 800
  await page.getByLabel('Gap (px)').fill('20');
  await page.getByRole('button', { name: 'Move b.png earlier' }).click();
  await expect(page.getByRole('list', { name: 'Images in order' }).locator('li').first()).toContainText('b.png');
  await page.getByRole('radio', { name: 'Keep sizes' }).click();
  await expect(page.getByRole('button', { name: 'Download joined image (800 × 820 px)' })).toBeVisible();
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: /Download joined image/ }).click()]);
  expect(dl.suggestedFilename()).toBe('joined-vertical.png');
  const buf = await readFile((await dl.path())!);
  expect([buf.readUInt32BE(16), buf.readUInt32BE(20)]).toEqual([800, 820]);
  await page.getByRole('radio', { name: 'Left to right' }).click();
  await expect(page.getByRole('button', { name: 'Download joined image (1220 × 400 px)' })).toBeVisible();
});

test('cut and join maths', () => {
  expect(spans(10, 3)).toEqual([{ start: 0, size: 3 }, { start: 3, size: 4 }, { start: 7, size: 3 }]);
  expect(spans(100, 2, 10)).toEqual([{ start: 0, size: 45 }, { start: 55, size: 45 }]);
  expect(spans(5, 3, 2)).toEqual([]);
  const g = grid(4000, 4000, 3, 3);
  expect(g.reduce((s, t) => s + t.w * t.h, 0)).toBe(16_000_000);
  expect(g.map((t) => t.x)).toEqual([0, 1333, 2667, 0, 1333, 2667, 0, 1333, 2667]);
  expect(spriteFrames(100, 50, { frameW: 30, frameH: 50, offsetX: 5, offsetY: 0, spacingX: 2, spacingY: 0, skipEmpty: false }).map((t) => t.x)).toEqual([5, 37, 69]);
  expect(tileName('My photo.jpeg', { x: 0, y: 0, w: 1, h: 1, row: 1, col: 0, index: 3 }, 12, 4, 3, 'number', 'png')).toBe('My photo-04.png');
  expect(tileName('a.png', { x: 0, y: 0, w: 1, h: 1, row: 9, col: 2, index: 3 }, 12, 10, 3, 'rowcol', 'jpg')).toBe('a-r10-c3.jpg');
  const j = joinLayout([{ w: 800, h: 400 }, { w: 400, h: 400 }], 'horizontal', 'match', 10);
  expect(j).toEqual({ W: 1210, H: 400, rects: [{ x: 0, y: 0, w: 800, h: 400 }, { x: 810, y: 0, w: 400, h: 400 }] });
  expect(joinLayout([{ w: 800, h: 400 }, { w: 400, h: 200 }], 'vertical', 'keep', 0).rects[1]).toEqual({ x: 200, y: 400, w: 400, h: 200 });
});

for (const scheme of ['light', 'dark'] as const) {
  test(`accessibility (${scheme})`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await openTool(page, 'image-splitter');
    await page.evaluate((s) => { document.documentElement.dataset.scheme = s; }, scheme);
    await page.locator('.dropzone input[type=file]').setInputFiles(await noisy(page, 600, 600));
    await page.getByLabel('Gutter (px left out)').fill('10');
    await page.waitForTimeout(400);
    let r = await new AxeBuilder({ page }).include('.tool-root').withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
    expect(r.violations.map((x) => `split ${x.id}: ${x.nodes[0]?.target}`)).toEqual([]);
    await page.getByRole('radio', { name: 'Join images' }).click();
    await page.locator('.dropzone input[type=file]').setInputFiles([await noisy(page, 300, 200, 'a.png'), await noisy(page, 300, 200, 'b.png')]);
    await page.waitForTimeout(400);
    r = await new AxeBuilder({ page }).include('.tool-root').withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
    expect(r.violations.map((x) => `join ${x.id}: ${x.nodes[0]?.target}`)).toEqual([]);
  });
}
