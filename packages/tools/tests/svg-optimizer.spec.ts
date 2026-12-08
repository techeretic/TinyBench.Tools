import { readFileSync } from 'node:fs';
import { test, expect, openTool, download } from './helpers';

test('sample: optimizes, previews, toggles plugins, copies a data URI, downloads', async ({ page }) => {
  await openTool(page, 'svg-optimizer');
  await page.getByRole('button', { name: 'Try a sample' }).click();
  const out = page.locator('#svg-out');
  await expect(out).toHaveValue(/^<svg/);
  const optimized = await out.inputValue();
  expect(optimized).not.toContain('<!--');
  expect(optimized).not.toContain('metadata');
  expect(optimized).not.toContain('60.000000');
  expect(optimized).toContain('<title>Sun</title>'); // removeTitle is an extra, off by default
  await expect(page.locator('.savings')).toContainText('smaller');
  await expect(page.getByAltText('Optimized SVG')).toBeVisible();
  // Both previews render as real images.
  expect(await page.getByAltText('Optimized SVG').evaluate((i: HTMLImageElement) => i.complete && i.naturalWidth > 0)).toBe(true);

  // Extra plugin: remove <title>, and remove width/height.
  await page.getByRole('button', { name: 'Choose optimizations' }).click();
  await page.getByLabel(/Remove <title>/).check();
  await page.getByLabel(/Remove width and height/).check();
  await expect(out).not.toHaveValue(/<title>/);
  await expect(out).not.toHaveValue(/width="120/);
  await expect(page.getByText('2 changes from the defaults.')).toBeVisible();

  // Turning a default off keeps comments.
  await page.getByLabel('Remove comments').uncheck();
  await expect(out).toHaveValue(/<!--/);
  await page.getByRole('button', { name: 'Reset to defaults' }).click();
  await expect(out).not.toHaveValue(/<!--/);
  await expect(out).toHaveValue(/<title>/);

  await page.getByRole('radio', { name: 'Data URI' }).click();
  await expect(out).toHaveValue(/^data:image\/svg\+xml,%3Csvg/);
  await page.getByRole('radio', { name: 'Base64 URI' }).click();
  await expect(out).toHaveValue(/^data:image\/svg\+xml;base64,/);

  const { path, name } = await download(page, () => page.getByRole('button', { name: 'Download .svg' }).click());
  expect(name).toBe('sun.min.svg');
  expect(readFileSync(path, 'utf8')).toBe(optimized);
});

test('pretty print, precision, file input and invalid SVG', async ({ page }) => {
  await openTool(page, 'svg-optimizer');
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><g><path d="M1.123456 1.123456L5.987654 5.987654"/></g></svg>';
  await page.setInputFiles('input[type=file]', { name: 'line.svg', mimeType: 'image/svg+xml', buffer: Buffer.from(svg) });
  const out = page.locator('#svg-out');
  await expect(out).toHaveValue(/m1\.123/i);
  await page.getByLabel(/Number precision/).fill('1');
  await expect(out).toHaveValue(/m1\.1 /i);
  await page.getByLabel('Pretty print').check();
  await expect(out).toHaveValue(/\n  <path/);

  await page.locator('#svg-in').fill('<svg><g></svg');
  await expect(page.getByRole('alert')).toContainText('Not a valid SVG');
});
