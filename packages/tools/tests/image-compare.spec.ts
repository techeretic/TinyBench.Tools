// Image Compare (TOOL-127).
import AxeBuilder from '@axe-core/playwright';
import { readFile } from 'node:fs/promises';
import type { Page } from '@playwright/test';
import { test, expect, openTool } from './helpers';
import { frame, psnr, ssim, verdict } from '../src/lib/image-compare';

type Shape = { w: number; h: number; bg: string; rect?: [number, number, number, number, string] };

/** A PNG made in the page: a flat colour, optionally with a rectangle. */
async function png(page: Page, s: Shape, name: string) {
  const b64 = await page.evaluate(async (s) => {
    const c = new OffscreenCanvas(s.w, s.h); const x = c.getContext('2d')!;
    x.fillStyle = s.bg; x.fillRect(0, 0, s.w, s.h);
    if (s.rect) { x.fillStyle = s.rect[4]; x.fillRect(s.rect[0], s.rect[1], s.rect[2], s.rect[3]); }
    const b = new Uint8Array(await (await c.convertToBlob({ type: 'image/png' })).arrayBuffer());
    let t = ''; for (let i = 0; i < b.length; i += 0x8000) t += String.fromCharCode(...b.subarray(i, i + 0x8000)); return btoa(t);
  }, s);
  return { name, mimeType: 'image/png', buffer: Buffer.from(b64, 'base64') };
}

async function pngSize(page: Page, path: string) {
  const b = await readFile(path);
  return { w: b.readUInt32BE(16), h: b.readUInt32BE(20) };
}

const stats = (page: Page) => page.getByTestId('ic-stats');

test('a red box on blue: exact mismatch count, SSIM and PSNR, all views, downloads', async ({ page }) => {
  await openTool(page, 'image-compare');
  const a = await png(page, { w: 400, h: 300, bg: '#2050a0' }, 'before.png');
  const b = await png(page, { w: 400, h: 300, bg: '#2050a0', rect: [50, 60, 100, 50, '#ff0000'] }, 'after.png');
  await page.locator('.dropzone input[type=file]').first().setInputFiles([a, b]);
  await expect(stats(page)).toContainText('5,000');
  await expect(stats(page)).toContainText('4.17%');
  await expect(stats(page)).not.toContainText('…');
  await expect(stats(page)).toContainText(/0\.9\d{3}/);
  // PSNR: 5000 of 120000 pixels changed by (223, 80, 160) → 10·log10(255² / mse).
  const mse = (5000 * (223 ** 2 + 80 ** 2 + 160 ** 2)) / (120000 * 3);
  await expect(stats(page)).toContainText(`${(10 * Math.log10(65025 / mse)).toFixed(2)} dB`);
  for (const v of ['Side by side', 'Onion skin', 'Difference', 'Slider']) {
    await page.getByRole('radio', { name: v }).click();
    await expect(page.getByTestId('ic-stage').locator('canvas').first()).toBeVisible();
  }
  // The slider is a real range input over the picture: keyboard works.
  const drag = page.getByLabel('Drag to compare: first image on the left, second on the right');
  await drag.focus(); await page.keyboard.press('Home');
  await expect(page.getByText('Divider: 0%')).toBeVisible();
  await page.getByRole('radio', { name: 'Difference' }).click();
  const [d] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download difference (PNG)' }).click()]);
  expect(d.suggestedFilename()).toBe('difference-heat-map.png');
  expect(await pngSize(page, (await d.path())!)).toEqual({ w: 400, h: 300 });
  const [s] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download side by side (PNG)' }).click()]);
  expect(s.suggestedFilename()).toBe('side-by-side.png');
  expect((await pngSize(page, (await s.path())!)).w).toBe(808);
  // A higher threshold ignores the change only if it's small; this one is not.
  await page.getByLabel(/^Threshold/).fill('0.5');
  await expect(stats(page)).toContainText('5,000');
});

test('identical images, and different sizes lined up two ways', async ({ page }) => {
  await openTool(page, 'image-compare');
  const a = await png(page, { w: 400, h: 300, bg: '#336699' }, 'a.png');
  await page.locator('.dropzone input[type=file]').first().setInputFiles([a, { ...a, name: 'a-copy.png' }]);
  await expect(stats(page)).toContainText('identical, pixel for pixel');
  await expect(stats(page)).toContainText('∞ (identical)');
  await expect(stats(page)).toContainText('1.0000');
  // A narrower second image: scaled to fit it matches (flat colour); at the top-left the
  // uncovered 100 × 300 strip counts as different.
  await page.locator('.dropzone input[type=file]').nth(1).setInputFiles(await png(page, { w: 300, h: 300, bg: '#336699' }, 'narrow.png'));
  await expect(page.getByText('The sizes differ (400 × 300 and 300 × 300).')).toBeVisible();
  await expect(stats(page)).toContainText('0.00%');
  await page.getByRole('radio', { name: 'Top-left, actual size' }).click();
  await expect(stats(page)).toContainText('30,000');
  await expect(stats(page)).toContainText('25.00%');
  await page.getByRole('button', { name: 'Swap' }).click();
  await expect(page.getByText('First: narrow.png. Drop another, or browse')).toBeVisible();
});

test('two 4K images compare quickly (under a second on a laptop)', async ({ page }) => {
  test.setTimeout(60_000);
  await openTool(page, 'image-compare');
  // A busy 4K picture (so the diff has real work) and a copy with noise in a band.
  const files = await page.evaluate(async () => {
    const make = async (noise: boolean) => {
      const c = new OffscreenCanvas(3840, 2160); const x = c.getContext('2d')!;
      const g = x.createLinearGradient(0, 0, 3840, 2160); g.addColorStop(0, '#123'); g.addColorStop(1, '#fc8'); x.fillStyle = g; x.fillRect(0, 0, 3840, 2160);
      for (let i = 0; i < 400; i++) { x.fillStyle = `hsl(${i * 37 % 360} 70% 50%)`; x.beginPath(); x.arc((i * 97) % 3840, (i * 53) % 2160, 20 + (i % 60), 0, 7); x.fill(); }
      if (noise) { const d = x.getImageData(0, 800, 3840, 200); for (let i = 0; i < d.data.length; i += 4) d.data[i] ^= (i * 31) & 15; x.putImageData(d, 0, 800); }
      const b = new Uint8Array(await (await c.convertToBlob({ type: 'image/png' })).arrayBuffer());
      let t = ''; for (let i = 0; i < b.length; i += 0x8000) t += String.fromCharCode(...b.subarray(i, i + 0x8000)); return btoa(t);
    };
    return [await make(false), await make(true)];
  });
  await page.locator('.dropzone input[type=file]').first().setInputFiles(files.map((f, i) => ({ name: `${i}.png`, mimeType: 'image/png', buffer: Buffer.from(f, 'base64') })));
  await expect(stats(page)).toContainText('Compared at 3840 × 2160', { timeout: 30_000 });
  const ms = Number((await stats(page).innerText()).match(/in (\d+) ms/)![1]);
  console.log(`4K diff: ${ms} ms`);
  // The target is 1 s on a laptop; shared CI runners are several times slower (about 2 s seen),
  // so CI only guards against a big regression.
  expect(ms).toBeLessThan(process.env.CI ? 6000 : 1000);
  await expect(stats(page)).not.toContainText('…', { timeout: 10_000 });
});

test('SSIM and PSNR match scikit-image', () => {
  // The same pattern as scikit-image's reference run: x = (7i + 13j) mod 256, y = x + ((i·j) mod 5) − 2.
  const h = 40, w = 52, x = new Float32Array(w * h), y = new Float32Array(w * h);
  for (let i = 0; i < h; i++) for (let j = 0; j < w; j++) { const v = (i * 7 + j * 13) % 256; x[i * w + j] = v; y[i * w + j] = Math.min(255, Math.max(0, v + ((i * j) % 5) - 2)); }
  expect(ssim(x, y, w, h)).toBeCloseTo(0.9986295159904534, 6);
  expect(ssim(x, x, w, h)).toBeCloseTo(1, 10);
  expect(psnr(new Uint8Array(30), new Uint8Array(30).fill(10))).toBeCloseTo(10 * Math.log10(65025 / 100), 10);
  expect(psnr(new Uint8Array(3), new Uint8Array(3))).toBe(Infinity);
  expect(frame({ width: 400, height: 300 }, { width: 300, height: 500 }, 'topleft')).toEqual({ w: 400, h: 500 });
  expect(frame({ width: 400, height: 300 }, { width: 300, height: 500 }, 'fit')).toEqual({ w: 400, h: 300 });
  const base = { width: 1, height: 1, mismatchPct: 0, psnr: 50, ms: 0 };
  expect(verdict({ ...base, maxDelta: 0, mismatched: 0, ssim: 1 })).toMatch(/identical/);
  expect(verdict({ ...base, maxDelta: 3, mismatched: 0, ssim: 0.999 })).toMatch(/below the threshold/);
  expect(verdict({ ...base, maxDelta: 90, mismatched: 10, ssim: 0.5 })).toBe('Clearly different.');
});

for (const scheme of ['light', 'dark'] as const) {
  test(`accessibility (${scheme})`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await openTool(page, 'image-compare');
    await page.evaluate((s) => { document.documentElement.dataset.scheme = s; }, scheme);
    const a = await png(page, { w: 300, h: 200, bg: '#2050a0' }, 'a.png');
    const b = await png(page, { w: 200, h: 200, bg: '#2050a0', rect: [20, 20, 40, 40, '#ffffff'] }, 'b.png');
    await page.locator('.dropzone input[type=file]').first().setInputFiles([a, b]);
    await expect(stats(page)).not.toContainText('…');
    for (const v of ['Slider', 'Difference']) {
      await page.getByRole('radio', { name: v }).click();
      await page.waitForTimeout(400); // let the selected button's colour transition finish
      const r = await new AxeBuilder({ page }).include('.tool-root').withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
      expect(r.violations.map((x) => `${v} ${x.id}: ${x.nodes[0]?.target}`)).toEqual([]);
    }
  });
}
