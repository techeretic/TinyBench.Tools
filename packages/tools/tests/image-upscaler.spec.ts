// Image Upscaler (TOOL-110), with the real models served by the playground.
import AxeBuilder from '@axe-core/playwright';
import { readFileSync } from 'node:fs';
import type { Page } from '@playwright/test';
import { test, expect, openTool, download } from './helpers';
import { MAX_OUT_PIXELS, PAD, TILE, plan, tileInput, tileOutput } from '../src/lib/upscale';

/** A test picture: text, thin lines, a gradient and circles, as PNG (optionally see-through). */
async function picture(page: Page, w: number, h: number, alpha = false): Promise<Buffer> {
  const bytes = await page.evaluate(async ([w, h, alpha]) => {
    const c = document.createElement('canvas'); c.width = w as number; c.height = h as number;
    const g = c.getContext('2d')!;
    if (!alpha) { const gr = g.createLinearGradient(0, 0, c.width, 0); gr.addColorStop(0, '#2b5d8a'); gr.addColorStop(1, '#e8c07a'); g.fillStyle = gr; g.fillRect(0, 0, c.width, c.height); }
    g.fillStyle = '#fff'; g.font = `bold ${Math.round(c.height / 6)}px sans-serif`; g.fillText('Upscale 42', c.width * 0.08, c.height * 0.35);
    g.strokeStyle = '#111'; g.lineWidth = 1;
    for (let x = 10; x < c.width; x += 9) { g.beginPath(); g.moveTo(x, c.height * 0.5); g.lineTo(x + 20, c.height * 0.9); g.stroke(); }
    g.fillStyle = '#c0392b'; g.beginPath(); g.arc(c.width * 0.8, c.height * 0.7, c.height * 0.15, 0, 7); g.fill();
    const b: Blob = await new Promise((r) => c.toBlob((x) => r(x!), 'image/png'));
    return Array.from(new Uint8Array(await b.arrayBuffer()));
  }, [w, h, alpha] as const);
  return Buffer.from(bytes);
}

/** Width, height, and how well the result shrunk back down matches the original (PSNR, dB). */
async function check(page: Page, original: Buffer, result: Buffer) {
  return page.evaluate(async ([a, b]) => {
    const load = (bytes: number[]) => createImageBitmap(new Blob([new Uint8Array(bytes)]));
    const [o, r] = await Promise.all([load(a), load(b)]);
    const c = document.createElement('canvas'); c.width = o.width; c.height = o.height;
    const g = c.getContext('2d')!;
    g.drawImage(o, 0, 0); const od = g.getImageData(0, 0, o.width, o.height).data;
    g.clearRect(0, 0, o.width, o.height); g.imageSmoothingQuality = 'high'; g.drawImage(r, 0, 0, o.width, o.height);
    const rd = g.getImageData(0, 0, o.width, o.height).data;
    let se = 0, n = 0, transparent = 0;
    for (let i = 0; i < od.length; i += 4) { if (od[i + 3] < 128) continue; for (let k = 0; k < 3; k++) { se += (od[i + k] - rd[i + k]) ** 2; n++; } }
    const rc = document.createElement('canvas'); rc.width = r.width; rc.height = r.height;
    const rg = rc.getContext('2d')!; rg.drawImage(r, 0, 0);
    const full = rg.getImageData(0, 0, r.width, r.height).data;
    for (let i = 3; i < full.length; i += 4) if (full[i] < 10) transparent++;
    return { w: r.width, h: r.height, psnr: 10 * Math.log10((255 * 255) / (se / n)), transparent: transparent / (r.width * r.height) };
  }, [Array.from(original), Array.from(result)] as const);
}

async function getModel(page: Page, label: RegExp) {
  const panel = page.getByTestId('model-panel');
  await expect(panel).not.toHaveAttribute('data-status', 'checking');
  await expect(page.getByTestId('model-note')).toContainText(label);
  await page.getByRole('button', { name: /Download the model/ }).click();
  await expect(panel).toHaveAttribute('data-status', 'ready', { timeout: 60_000 });
}

test('photo 4×: right size, matches the original, nothing sent off the page', async ({ page }) => {
  test.setTimeout(240_000);
  const offsite: string[] = [];
  page.on('request', (r) => { if (!/^(blob:)?http:\/\/localhost|^https:\/\/huggingface\.co\/pshetye\/[^/]+\/resolve\//.test(r.url())) offsite.push(r.url()); }); // model copies: refused in tests (helpers.ts)
  await openTool(page, 'image-upscaler');
  await getModel(page, /photo upscaling model \(4\.\d MB\)/);
  const img = await picture(page, 300, 200); // two tile columns, so tile seams are checked too
  await page.locator('.dropzone input[type=file]').first().setInputFiles({ name: 'pic.png', mimeType: 'image/png', buffer: img });
  await expect(page.getByText('300 × 200 → 1200 × 800')).toBeVisible();
  await page.getByRole('button', { name: 'Upscale 4×' }).click();
  await expect(page.getByTestId('up-result')).toBeVisible({ timeout: 200_000 });
  const out = await download(page, () => page.getByRole('button', { name: 'Download PNG' }).click());
  expect(out.name).toBe('pic-4x.png');
  const r = await check(page, img, readFileSync(out.path));
  expect([r.w, r.h]).toEqual([1200, 800]);
  expect(r.psnr).toBeGreaterThan(26);
  expect(offsite).toEqual([]);
});

test('illustration 2×, transparency kept, JPEG export', async ({ page }) => {
  test.setTimeout(240_000);
  await openTool(page, 'image-upscaler');
  await page.getByRole('radio', { name: 'Illustration or anime' }).click();
  await getModel(page, /illustration upscaling model \(2\.\d MB\)/);
  const img = await picture(page, 260, 180, true);
  await page.locator('.dropzone input[type=file]').first().setInputFiles({ name: 'art.png', mimeType: 'image/png', buffer: img });
  await page.getByRole('radio', { name: '2×' }).click();
  await page.getByRole('button', { name: 'Upscale 2×' }).click();
  await expect(page.getByTestId('up-result')).toBeVisible({ timeout: 200_000 });
  const png = await download(page, () => page.getByRole('button', { name: 'Download PNG' }).click());
  const r = await check(page, img, readFileSync(png.path));
  expect([r.w, r.h]).toEqual([520, 360]);
  expect(r.psnr).toBeGreaterThan(24);
  expect(r.transparent).toBeGreaterThan(0.5);
  await page.getByRole('radio', { name: 'JPEG' }).click();
  const jpg = await download(page, () => page.getByRole('button', { name: 'Download JPG' }).click());
  expect(jpg.name).toBe('art-2x.jpg');
  expect(readFileSync(jpg.path).subarray(0, 3)).toEqual(Buffer.from([0xff, 0xd8, 0xff]));

  // Actual-pixels view scrolls, and the result can go on to the compressor.
  await page.getByRole('radio', { name: 'Actual pixels' }).click();
  await expect(page.getByRole('region', { name: /actual pixels/ })).toBeVisible();
  await page.getByRole('button', { name: 'Compress it' }).click();
  await page.waitForURL(/image-compressor/);
  await expect(page.locator('.tool-root')).toContainText('art-2x.jpg', { timeout: 20_000 });
});

test('a 24 MP photo: the plan stays within the canvas limit', () => {
  const p = plan(6000, 4000, 2);
  expect(p.capped).toBe(true);
  expect(p.outW * p.outH).toBeLessThanOrEqual(MAX_OUT_PIXELS);
  expect(p.inW).toBe(Math.ceil(p.outW / 2)); // fed at half the result size, then 4× and down
  const one = plan(1000, 1000, 4);
  expect([one.outW, one.outH, one.capped, one.inW]).toEqual([4000, 4000, false, 1000]);
  const two = plan(800, 600, 2);
  expect([two.inW, two.inH, two.outW, two.outH]).toEqual([800, 600, 1600, 1200]);
  expect(plan(1, 1, 4).tiles).toBe(1);
});

test('tiles: edges repeat, and output picks the right pixels', () => {
  const w = 3, h = 2, src = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) src.set([i * 10, 100, 200, 255], i * 4);
  const t = tileInput(src, w, h, -PAD, -PAD);
  expect(t[0]).toBeCloseTo(0); // top-left corner repeats pixel (0,0)
  expect(t[TILE * TILE - 1]).toBeCloseTo(50 / 255); // bottom-right repeats pixel (2,1)
  const O = TILE * 4, out = new Float32Array(3 * O * O);
  out[5 * O + 7] = 0.5; out[O * O + 5 * O + 7] = 1; out[2 * O * O + 5 * O + 7] = 2;
  expect(Array.from(tileOutput(out, 7, 5, 1, 1))).toEqual([128, 255, 255, 255]);
});

for (const scheme of ['light', 'dark'] as const) {
  test(`accessibility (${scheme})`, async ({ page }) => {
    test.setTimeout(120_000);
    await page.emulateMedia({ colorScheme: scheme });
    await openTool(page, 'image-upscaler');
    await page.evaluate((s) => { document.documentElement.dataset.scheme = s; }, scheme);
    await expect(page.getByTestId('model-panel')).not.toHaveAttribute('data-status', 'checking');
    await page.locator('.dropzone input[type=file]').first().setInputFiles({ name: 'pic.png', mimeType: 'image/png', buffer: await picture(page, 120, 80) });
    await page.waitForTimeout(300);
    const v = await new AxeBuilder({ page }).include('.tool-root').withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
    expect(v.violations.map((x) => x.id)).toEqual([]);
  });
}
