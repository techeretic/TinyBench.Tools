// Background Remover (TOOL-107), end to end with the real small model (served by the
// playground, copied there by tools-assets) on a drawn "photo": a dark figure on a plain wall.
import AxeBuilder from '@axe-core/playwright';
import { readFileSync } from 'node:fs';
import type { Page } from '@playwright/test';
import sharp from 'sharp';
import { test, expect, openTool, download, unzip } from './helpers';

/** A w×h JPEG of a figure (head + body) on a light, lightly textured background. */
async function figure(page: Page, w = 1200, h = 900): Promise<Buffer> {
  const bytes = await page.evaluate(async ([w, h]) => {
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const g = c.getContext('2d')!;
    g.fillStyle = '#e8e4dc'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#d9d3c7'; for (let x = 0; x < w; x += 40) g.fillRect(x, 0, 2, h);
    g.fillStyle = '#7a2e1c';
    g.beginPath(); g.ellipse(w / 2, h * 0.3, w * 0.09, h * 0.13, 0, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#1f3b63';
    g.beginPath(); g.ellipse(w / 2, h * 0.78, w * 0.2, h * 0.36, 0, 0, Math.PI * 2); g.fill();
    const b: Blob = await new Promise((r) => c.toBlob((x) => r(x!), 'image/jpeg', 0.92));
    return Array.from(new Uint8Array(await b.arrayBuffer()));
  }, [w, h]);
  return Buffer.from(bytes);
}

async function ready(page: Page) {
  await openTool(page, 'background-remover');
  const panel = page.getByTestId('model-panel');
  await expect(panel).not.toHaveAttribute('data-status', 'checking');
  await expect(page.getByTestId('model-note')).toContainText('small background removal model');
  await page.getByRole('button', { name: /Download the model/ }).click();
  await expect(panel).toHaveAttribute('data-status', 'ready', { timeout: 60_000 });
}

const alphaAt = async (png: Buffer, fx: number, fy: number) => {
  const { data, info } = await sharp(png).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const x = Math.floor(info.width * fx), y = Math.floor(info.height * fy);
  return data[(y * info.width + x) * info.channels + 3];
};

test('cuts the figure out into a transparent PNG, with nothing sent off the page', async ({ page }) => {
  const offsite: string[] = [];
  page.on('request', (r) => { if (!/^(blob:)?http:\/\/localhost|^https:\/\/huggingface\.co\/pshetye\/[^/]+\/resolve\//.test(r.url())) offsite.push(r.url()); }); // model copies: refused in tests (helpers.ts)
  await ready(page);
  await page.locator('.dropzone input[type=file]').first().setInputFiles({ name: 'figure.jpg', mimeType: 'image/jpeg', buffer: await figure(page) });
  await page.getByRole('button', { name: 'Remove background' }).click();
  await expect(page.getByTestId('bgr-preview')).toBeVisible({ timeout: 60_000 });

  const { path, name } = await download(page, () => page.getByRole('button', { name: 'Download PNG' }).click());
  expect(name).toBe('figure.no-background.png');
  const png = readFileSync(path);
  expect(await sharp(png).metadata()).toMatchObject({ width: 1200, height: 900, format: 'png', hasAlpha: true });
  expect(await alphaAt(png, 0.03, 0.03)).toBeLessThan(30);   // wall: gone
  expect(await alphaAt(png, 0.95, 0.5)).toBeLessThan(30);
  expect(await alphaAt(png, 0.5, 0.75)).toBeGreaterThan(220); // body: kept
  expect(await alphaAt(png, 0.5, 0.3)).toBeGreaterThan(220);  // head: kept
  expect(offsite).toEqual([]);
});

test('a color background gives an opaque JPEG; a batch saves as one ZIP', async ({ page }) => {
  await ready(page);
  const a = await figure(page), b = await figure(page, 800, 1000);
  await page.locator('.dropzone input[type=file]').first().setInputFiles([
    { name: 'a.jpg', mimeType: 'image/jpeg', buffer: a },
    { name: 'b.jpg', mimeType: 'image/jpeg', buffer: b },
  ]);
  await page.getByRole('button', { name: 'Remove backgrounds (2 photos)' }).click();
  await expect(page.getByTestId('bgr-preview')).toBeVisible({ timeout: 60_000 });
  await page.getByRole('radio', { name: 'Color' }).click();
  await page.getByRole('radio', { name: 'JPEG' }).click();
  const one = await download(page, () => page.getByRole('button', { name: 'Download JPG' }).click());
  expect(await sharp(readFileSync(one.path)).metadata()).toMatchObject({ format: 'jpeg', width: 1200, height: 900 });
  const zip = await download(page, () => page.getByRole('button', { name: 'Download all (2, ZIP)' }).click());
  expect(Object.keys(unzip(zip.path)).sort()).toEqual(['a.no-background.jpg', 'b.no-background.jpg']);
});

test('a 20 MP photo is saved within the phone canvas limit, and the page says so', async ({ page }) => {
  test.setTimeout(120_000);
  await ready(page);
  await page.locator('.dropzone input[type=file]').first().setInputFiles({ name: 'big.jpg', mimeType: 'image/jpeg', buffer: await figure(page, 5472, 3648) });
  await page.getByRole('button', { name: 'Remove background' }).click();
  await expect(page.getByTestId('bgr-preview')).toBeVisible({ timeout: 60_000 });
  await expect(page.getByTestId('bgr-result')).toContainText('It’s saved at 4898×3265');
  const { path } = await download(page, () => page.getByRole('button', { name: 'Download PNG' }).click());
  const m = await sharp(readFileSync(path)).metadata();
  expect(m.width! * m.height!).toBeLessThanOrEqual(16_000_000);
  expect([m.width, m.height]).toEqual([4898, 3265]);
});

test('sends the result to Image Resizer', async ({ page }) => {
  await ready(page);
  await page.locator('.dropzone input[type=file]').first().setInputFiles({ name: 'figure.jpg', mimeType: 'image/jpeg', buffer: await figure(page) });
  await page.getByRole('button', { name: 'Remove background' }).click();
  await expect(page.getByTestId('bgr-preview')).toBeVisible({ timeout: 60_000 });
  await page.getByRole('button', { name: 'Image Resizer' }).click();
  await page.waitForURL('**/tools/image-resizer/');
  await expect(page.locator('.tool-root')).toContainText('figure.no-background.png');
});

test('fine edges explain that they need WebGPU on a device without it', async ({ page }) => {
  await page.addInitScript(() => { Object.defineProperty(Navigator.prototype, 'gpu', { get: () => undefined }); });
  await openTool(page, 'background-remover');
  await page.getByRole('radio', { name: /Fine edges/ }).click();
  const panel = page.getByTestId('model-panel');
  await expect(panel).toHaveAttribute('data-status', 'unsupported');
  await expect(panel).toContainText('This tool needs WebGPU');
  await expect(page.getByTestId('model-note')).toContainText('fine-edge background removal model');
  await expect(page.getByTestId('model-note')).toContainText('from huggingface.co');
});

test('fine edges need 16-bit floats on the graphics chip', async ({ page }) => {
  await page.goto('/ai-selftest/');
  await page.waitForFunction(() => (window as any).ai); // set when the page's module has run
  const check = (d: object) => page.evaluate((d) => { const ai = (window as any).ai; return ai.checkModel(ai.modelSpec('cutout-fine-v1'), d); }, d);
  expect(await check({ webgpu: true, opfs: true, gpuBufferMB: 4096, gpuF16: false })).toEqual({ ok: false, reason: expect.stringContaining('16-bit numbers') });
  expect(await check({ webgpu: true, opfs: true, gpuBufferMB: 4096, gpuF16: true })).toEqual({ ok: true, backend: 'webgpu' });
  expect(await check({ webgpu: true, opfs: true, gpuBufferMB: 4096, gpuF16: false }).then(() => page.evaluate(() => { const ai = (window as any).ai; return ai.checkModel(ai.modelSpec('cutout-small-v1'), { webgpu: false, opfs: true }); }))).toEqual({ ok: true, backend: 'wasm' });
});

for (const scheme of ['light', 'dark'] as const) {
  test(`accessibility with a result, ${scheme}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await ready(page);
    await page.evaluate((s) => { document.documentElement.dataset.scheme = s; }, scheme);
    await page.locator('.dropzone input[type=file]').first().setInputFiles({ name: 'figure.jpg', mimeType: 'image/jpeg', buffer: await figure(page) });
    await page.getByRole('button', { name: 'Remove background' }).click();
    await expect(page.getByTestId('bgr-preview')).toBeVisible({ timeout: 60_000 });
    await page.waitForTimeout(400);
    const v = await new AxeBuilder({ page }).include('.tool-root').withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
    expect(v.violations.map((x) => x.id)).toEqual([]);
  });
}
