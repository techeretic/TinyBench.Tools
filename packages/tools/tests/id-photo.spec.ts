// ID Photo Maker (TOOL-125), with the real face detector and background remover served by the
// playground and a public-domain portrait (tests/assets/README.md).
import AxeBuilder from '@axe-core/playwright';
import { readFile } from 'node:fs/promises';
import type { Page } from '@playwright/test';
import { test, expect, openTool } from './helpers';
import { PRESETS, bestSheet, checks, crownFromMask, eyesFrom, jpegDpi, mmToPx, place, presetPx, setJpegDpi } from '../src/lib/id-photo';

const PORTRAIT = 'tests/assets/portrait.jpg';

async function ready(page: Page) {
  await openTool(page, 'id-photo');
  for (const p of await page.getByTestId('model-panel').all()) {
    await expect(p).not.toHaveAttribute('data-status', 'checking');
    await p.getByRole('button', { name: /Download the model/ }).click();
    await expect(p).toHaveAttribute('data-status', 'ready', { timeout: 60_000 });
  }
}

/** Width, height, DPI and some pixels of a downloaded JPEG. */
async function inspect(page: Page, path: string, points: [number, number][]) {
  const bytes = await readFile(path);
  const px = await page.evaluate(async ([b64, points]) => {
    const bmp = await createImageBitmap(await (await fetch(`data:image/jpeg;base64,${b64}`)).blob());
    const c = new OffscreenCanvas(bmp.width, bmp.height); const x = c.getContext('2d')!; x.drawImage(bmp, 0, 0);
    return { w: bmp.width, h: bmp.height, at: (points as [number, number][]).map(([fx, fy]) => [...x.getImageData(Math.floor(bmp.width * fx), Math.floor(bmp.height * fy), 1, 1).data].slice(0, 3)) };
  }, [bytes.toString('base64'), points] as const);
  return { ...px, dpi: jpegDpi(new Uint8Array(bytes)) };
}

test('portrait → US 2 × 2 in: measured head and eye line in range, white background, 300 DPI', async ({ page }) => {
  test.setTimeout(120_000);
  await ready(page);
  await page.locator('.dropzone input[type=file]').setInputFiles(PORTRAIT);
  const list = page.getByTestId('ip-checks');
  await expect(list).toBeVisible({ timeout: 60_000 });
  await expect(list.locator('li').first()).toHaveClass('ip-ok');
  await expect(list.getByText(/^Head height [\d.]+ mm/)).toBeVisible();
  await expect(list.locator('li').nth(1)).toHaveClass('ip-ok'); // eye line
  await expect(list.getByText(/Head tilt of [3-7]\.\d° straightened/)).toBeVisible(); // the portrait's head leans ~5°
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download photo (600 × 600 px)' }).click()]);
  expect(dl.suggestedFilename()).toBe('us-passport-photo.jpg');
  const r = await inspect(page, (await dl.path())!, [[0.03, 0.03], [0.97, 0.03], [0.5, 0.5]]);
  expect([r.w, r.h, r.dpi]).toEqual([600, 600, 300]);
  for (const c of r.at.slice(0, 2)) expect(Math.min(...c)).toBeGreaterThan(245); // the flag and seal are gone
  expect(Math.max(...r.at[2])).toBeLessThan(245); // the face is there
  await expect(page.getByTestId('ip-saved')).toContainText('prints at exactly 51 × 51 mm');
});

test('other documents: sizes, background colour, adjustments and print sheets', async ({ page }) => {
  test.setTimeout(120_000);
  await ready(page);
  await page.locator('.dropzone input[type=file]').setInputFiles(PORTRAIT);
  await expect(page.getByTestId('ip-checks')).toBeVisible({ timeout: 60_000 });
  for (const [id, w, h] of [['uk-passport', 413, 531], ['ca-passport', 591, 827], ['cn-visa', 390, 567]] as const) {
    await page.getByLabel('Document').selectOption(id);
    await expect(page.getByRole('button', { name: `Download photo (${w} × ${h} px)` })).toBeVisible();
    await expect(page.getByTestId('ip-checks').locator('li').first()).toHaveClass('ip-ok');
  }
  // UK asks for light grey; the head-size slider changes the measured head height.
  await page.getByLabel('Document').selectOption('uk-passport');
  const head = () => page.getByTestId('ip-checks').getByText(/^Head height/).textContent();
  const before = await head();
  await page.getByLabel(/^Head size/).fill('108');
  await expect.poll(head).not.toBe(before);
  await page.getByLabel(/^Head size/).fill('100');
  const [one] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: /Download photo/ }).click()]);
  const uk = await inspect(page, (await one.path())!, [[0.03, 0.03]]);
  expect(uk.at[0].every((v) => Math.abs(v - 0xe9) <= 3)).toBe(true);
  // Sheets: 4 × 6 in at 300 DPI holds eight 35 × 45 mm photos; 10 × 15 cm too.
  const [sheet] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download print sheet' }).click()]);
  const s = await inspect(page, (await sheet.path())!, []);
  expect([s.w, s.h, s.dpi]).toEqual([1800, 1200, 300]);
  await expect(page.getByTestId('ip-saved')).toContainText('4 × 6 in sheet with 8 copies');
  await page.getByRole('radio', { name: '10 × 15 cm' }).click();
  await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download print sheet' }).click()]);
  await expect(page.getByTestId('ip-saved')).toContainText('10 × 15 cm sheet with 8 copies');
});

test('no face: a clear message', async ({ page }) => {
  await ready(page);
  const blank = await page.evaluate(async () => {
    const c = new OffscreenCanvas(800, 1000); const x = c.getContext('2d')!; x.fillStyle = '#88a'; x.fillRect(0, 0, 800, 1000);
    const b = new Uint8Array(await (await c.convertToBlob({ type: 'image/jpeg' })).arrayBuffer()); let s = ''; for (const v of b) s += String.fromCharCode(v); return btoa(s);
  });
  await page.locator('.dropzone input[type=file]').setInputFiles({ name: 'wall.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(blank, 'base64') });
  await expect(page.getByText(/No face was found/)).toBeVisible({ timeout: 60_000 });
});

test('presets give the exact sizes at 300 DPI', () => {
  const px = Object.fromEntries(PRESETS.map((p) => [p.id, presetPx(p, 300)]));
  expect(px).toEqual({
    'us-passport': { w: 600, h: 600 }, 'uk-passport': { w: 413, h: 531 }, 'eu-passport': { w: 413, h: 531 }, 'in-passport': { w: 413, h: 531 },
    'in-visa': { w: 600, h: 600 }, 'ca-passport': { w: 591, h: 827 }, 'cn-visa': { w: 390, h: 567 },
  });
  for (const p of PRESETS) {
    expect(p.head[0] < p.head[1] && p.head[1] < p.h, p.id).toBe(true);
    expect(!!p.eyes || !!p.top, p.id).toBe(true);
  }
});

test('placement, crown, checks, sheet and DPI helpers', () => {
  const us = PRESETS[0];
  // Eyes at y 400, crown 250, chin 550 (head 300 px); level.
  const pl = place({ eyeX: 500, eyeY: 400, angle: 0, chinY: 550, crownY: 250 }, us);
  expect(pl.headMm).toBeCloseTo(30.16, 1); // middle of 25.4–34.9 mm
  expect(pl.eyesFromBottomMm).toBeCloseTo(31.75, 1); // middle of 28.6–34.9 mm
  expect(pl.eyeX).toBe(300);
  const uk = PRESETS[1];
  const pu = place({ eyeX: 500, eyeY: 400, angle: 0.05, chinY: 550, crownY: 250 }, uk, 300, 1, 1);
  expect(pu.topMm).toBeCloseTo(4.5 + 1, 1);
  expect(pu.rotate).toBe(-0.05);
  expect(eyesFrom([60, 52, 20, 48, 40, 70, 25, 90, 55, 90])).toEqual({ x: 40, y: 50, angle: Math.atan2(4, 40), dist: Math.hypot(40, 4) });
  // A mask with the head starting at row 10 of 100, over a region 200 px tall from y = 50.
  const mask = new Uint8ClampedArray(100 * 100);
  for (let r = 10; r < 100; r++) for (let c = 30; c < 70; c++) mask[r * 100 + c] = 255;
  expect(crownFromMask(mask, 100, 100, { x: 0, y: 50, w: 200, h: 200 }, 70, 130, 200)).toBe(70);
  const list = checks(pl, us, { tiltDeg: 12, yaw: 0.3, light: 0.4, upscale: 2.5, crownCut: true });
  expect(list.filter((c) => c.ok === false).map((c) => c.text.split(':')[0])).toEqual([
    'Head tilt of 12.0° straightened', 'The face seems turned to one side', 'One side of the face is darker', 'The face is small in this photo', 'The top of the head is cut off in the photo',
  ]);
  // Sheets: 2 × 2 in on 6 × 4 in fits six only with no gaps.
  const two = bestSheet(1800, 1200, 600, 600, [47, 24, 0]);
  expect([two.cells.length, two.gap]).toEqual([6, 0]);
  expect(bestSheet(1800, 1200, 413, 531, [47, 24, 0]).cells).toHaveLength(8);
  expect(mmToPx(35, 300)).toBe(413);
  const fake = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46, 0, 1, 1, 0, 0, 1, 0, 1, 0, 0, 0xff, 0xd9]);
  expect(jpegDpi(setJpegDpi(fake, 300))).toBe(300);
  expect(jpegDpi(setJpegDpi(Uint8Array.from([0xff, 0xd8, 0xff, 0xdb, 0, 2, 0xff, 0xd9]), 300))).toBe(300);
});

for (const scheme of ['light', 'dark'] as const) {
  test(`accessibility (${scheme})`, async ({ page }) => {
    test.setTimeout(120_000);
    await page.emulateMedia({ colorScheme: scheme });
    await ready(page);
    await page.evaluate((s) => { document.documentElement.dataset.scheme = s; }, scheme);
    await page.locator('.dropzone input[type=file]').setInputFiles(PORTRAIT);
    await expect(page.getByTestId('ip-checks')).toBeVisible({ timeout: 60_000 });
    await page.waitForTimeout(300);
    const v = await new AxeBuilder({ page }).include('.tool-root').withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
    expect(v.violations.map((x) => `${x.id}: ${x.nodes[0]?.target}`)).toEqual([]);
  });
}
