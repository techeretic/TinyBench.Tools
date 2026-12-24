// Add Text & Watermark (TOOL-126).
import AxeBuilder from '@axe-core/playwright';
import { readFile } from 'node:fs/promises';
import type { Page } from '@playwright/test';
import { unzipSync } from 'fflate';
import { test, expect, openTool } from './helpers';
import { anchor, outName, outType, uniqueNames } from '../src/lib/watermark';

const PORTRAIT = 'tests/assets/portrait.jpg';

/** A flat grey photo of w × h as a file, made in the page. */
async function grey(page: Page, w: number, h: number, type = 'image/jpeg') {
  const b64 = await page.evaluate(async ([w, h, type]) => {
    const c = new OffscreenCanvas(w as number, h as number); const x = c.getContext('2d')!; x.fillStyle = '#808080'; x.fillRect(0, 0, w as number, h as number);
    const b = new Uint8Array(await (await c.convertToBlob({ type: type as string, quality: 0.95 })).arrayBuffer()); let s = ''; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000)); return btoa(s);
  }, [w, h, type] as const);
  return Buffer.from(b64, 'base64');
}

/** Size and the share of clearly light pixels in each third (rows) of an image. */
async function measure(page: Page, bytes: Uint8Array, type: string) {
  return page.evaluate(async ([b64, type]) => {
    const bmp = await createImageBitmap(await (await fetch(`data:${type};base64,${b64}`)).blob());
    const c = new OffscreenCanvas(bmp.width, bmp.height); const x = c.getContext('2d')!; x.drawImage(bmp, 0, 0);
    const d = x.getImageData(0, 0, bmp.width, bmp.height).data;
    const cells = Array.from({ length: 9 }, () => 0), n = Array.from({ length: 9 }, () => 0);
    for (let y = 0; y < bmp.height; y += 2) for (let xx = 0; xx < bmp.width; xx += 2) {
      const i = (y * bmp.width + xx) * 4, k = Math.min(2, Math.floor((3 * y) / bmp.height)) * 3 + Math.min(2, Math.floor((3 * xx) / bmp.width));
      n[k]++; if (d[i] > 170) cells[k]++;
    }
    return { w: bmp.width, h: bmp.height, light: cells.map((v, k) => v / n[k]) };
  }, [Buffer.from(bytes).toString('base64'), type] as const);
}

test('one photo: text in the bottom-right corner, same size and format, “-watermarked” name', async ({ page }) => {
  await openTool(page, 'add-text-watermark');
  await page.locator('.dropzone input[type=file]').first().setInputFiles({ name: 'grey.jpg', mimeType: 'image/jpeg', buffer: await grey(page, 1600, 1200) });
  await page.getByLabel('Text', { exact: true }).fill('SAMPLE TEXT');
  await page.getByLabel(/^Size/).fill('10');
  await page.getByLabel(/^Opacity/).fill('100');
  await expect(page.getByTestId('wm-preview')).toBeVisible();
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download photo' }).click()]);
  expect(dl.suggestedFilename()).toBe('grey-watermarked.jpg');
  const m = await measure(page, await readFile((await dl.path())!), 'image/jpeg');
  expect([m.w, m.h]).toEqual([1600, 1200]);
  expect(m.light[8]).toBeGreaterThan(0.05); // bottom right has the white text
  for (const k of [0, 1, 2, 3, 4, 6]) expect(m.light[k]).toBeLessThan(0.005);
  await expect(page.getByTestId('wm-done')).toContainText('grey-watermarked.jpg');
});

test('batch: tiled text on every photo, original names kept, PNG stays PNG, ZIP', async ({ page }) => {
  test.setTimeout(60_000);
  await openTool(page, 'add-text-watermark');
  await page.locator('.dropzone input[type=file]').first().setInputFiles([
    { name: 'a.jpg', mimeType: 'image/jpeg', buffer: await grey(page, 1200, 900) },
    { name: 'b.png', mimeType: 'image/png', buffer: await grey(page, 600, 800, 'image/png') },
    { name: 'a.jpg', mimeType: 'image/jpeg', buffer: await grey(page, 2000, 1000) },
  ]);
  await page.getByLabel('Tiled across the whole photo').check();
  await page.getByLabel('Keep the original file names (otherwise “-watermarked” is added)').check();
  await page.getByLabel(/^Opacity/).fill('100');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download all 3 (ZIP)' }).click()]);
  expect(dl.suggestedFilename()).toBe('watermarked-images.zip');
  const files = unzipSync(new Uint8Array(await readFile((await dl.path())!)));
  expect(Object.keys(files)).toEqual(['a.jpg', 'b.png', 'a (2).jpg']);
  const sizes = [];
  for (const [name, data] of Object.entries(files)) {
    const m = await measure(page, data, name.endsWith('png') ? 'image/png' : 'image/jpeg');
    sizes.push([m.w, m.h]);
    expect(m.light.filter((v) => v > 0.01).length, name).toBeGreaterThanOrEqual(7); // copies all over
  }
  expect(sizes).toEqual([[1200, 900], [600, 800], [2000, 1000]]);
  expect(files['b.png'].slice(1, 4)).toEqual(new Uint8Array([0x50, 0x4e, 0x47]));
  await expect(page.getByTestId('wm-done')).toContainText('3 photos');
});

test('logo, captions, and a 20 MP photo scaled to 16 MP', async ({ page }) => {
  test.setTimeout(60_000);
  await openTool(page, 'add-text-watermark');
  await page.locator('.dropzone input[type=file]').first().setInputFiles({ name: 'big.jpg', mimeType: 'image/jpeg', buffer: await grey(page, 5472, 3648) });
  await page.getByRole('radio', { name: 'Logo' }).click();
  await expect(page.getByRole('button', { name: 'Download photo' })).toBeDisabled();
  await page.locator('.dropzone input[type=file]').nth(1).setInputFiles(PORTRAIT);
  await page.getByRole('radio', { name: 'Top left' }).click();
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download photo' }).click()]);
  const m = await measure(page, await readFile((await dl.path())!), 'image/jpeg');
  expect(m.w * m.h).toBeLessThanOrEqual(16_000_000);
  expect(Math.abs(m.w / m.h - 1.5)).toBeLessThan(0.01);
  await expect(page.getByTestId('wm-done')).toContainText('scaled down to 16 megapixels');
  // Captions: white text with a dark outline at the top and the bottom, not in the middle.
  await page.getByRole('radio', { name: 'Top & bottom captions' }).click();
  await expect(page.getByLabel(/^Opacity/)).toHaveValue('100');
  await page.getByLabel('Top text').fill('top line');
  await page.getByLabel('Bottom text').fill('bottom line');
  const [cap] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download photo' }).click()]);
  const c = await measure(page, await readFile((await cap.path())!), 'image/jpeg');
  expect(c.light[1]).toBeGreaterThan(0.02);
  expect(c.light[7]).toBeGreaterThan(0.02);
  expect(c.light[4]).toBeLessThan(0.001);
});

test('helpers: anchors, names, formats', () => {
  expect(anchor('tl', 1000, 800, 100, 50, 10)).toEqual({ x: 10, y: 10 });
  expect(anchor('mc', 1000, 800, 100, 50, 10)).toEqual({ x: 450, y: 375 });
  expect(anchor('br', 1000, 800, 100, 50, 10)).toEqual({ x: 890, y: 740 });
  expect(outName('Holiday.final.JPG', '-watermarked', 'jpg')).toBe('Holiday.final-watermarked.jpg');
  expect(outName('scan.heic', '', 'jpg')).toBe('scan.jpg');
  expect([outType('image/png'), outType('image/webp'), outType('image/heic'), outType('')]).toEqual(['image/png', 'image/webp', 'image/jpeg', 'image/jpeg']);
  expect(uniqueNames(['a.jpg', 'A.jpg', 'b.png', 'a.jpg', 'noext'])).toEqual(['a.jpg', 'A (2).jpg', 'b.png', 'a (3).jpg', 'noext']);
  // Not a name another file has already: that file would be overwritten in the ZIP.
  expect(uniqueNames(['a.jpg', 'a.jpg', 'A (2).jpg', 'a.jpg'])).toEqual(['a.jpg', 'a (3).jpg', 'A (2).jpg', 'a (4).jpg']);
});

for (const scheme of ['light', 'dark'] as const) {
  test(`accessibility (${scheme})`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await openTool(page, 'add-text-watermark');
    await page.evaluate((s) => { document.documentElement.dataset.scheme = s; }, scheme);
    await page.locator('.dropzone input[type=file]').first().setInputFiles([PORTRAIT, PORTRAIT]);
    await expect(page.getByTestId('wm-preview')).toBeVisible();
    const v = await new AxeBuilder({ page }).include('.tool-root').withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
    expect(v.violations.map((x) => `${x.id}: ${x.nodes[0]?.target}`)).toEqual([]);
  });
}
