import { readFileSync } from 'node:fs';
import { test, expect, openTool, download } from './helpers';
import { svgDataUri } from '../src/lib/svg-optimize';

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

test('data URI: quotes inside attributes stay valid and decode to the same SVG', async ({ page }) => {
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 9 9"><text font-family="\'My Font\', serif" x="1">A &amp; B "q"</text></svg>';
  const uri = svgDataUri(svg);
  const prefix = 'data:image/svg+xml,';
  expect(uri.startsWith(prefix)).toBe(true);
  const body = uri.slice(prefix.length);
  // Nothing in it can end a url("…") or src="…", or start an HTML entity.
  expect(body).not.toMatch(/["&<>]/);
  expect(decodeURIComponent(body)).toBe(svg);
  // And it is still XML, as the browser reads it.
  await page.goto('/');
  const family = await page.evaluate((x) => {
    const d = new DOMParser().parseFromString(x, 'image/svg+xml');
    return d.querySelector('parsererror') ? 'ERROR' : d.querySelector('text')!.getAttribute('font-family');
  }, decodeURIComponent(body));
  expect(family).toBe("'My Font', serif");
});

test('"safe defaults" is only said when nothing was changed, and Reset puts everything back', async ({ page }) => {
  await openTool(page, 'svg-optimizer');
  await page.getByRole('button', { name: 'Try a sample' }).click();
  await expect(page.getByText('Using the safe defaults.')).toBeVisible();
  await page.getByLabel(/Number precision/).fill('1');
  await expect(page.getByText('1 change from the defaults.')).toBeVisible();
  await expect(page.getByText('Using the safe defaults.')).toHaveCount(0);
  await page.getByLabel('Multipass').uncheck();
  await expect(page.getByText('2 changes from the defaults.')).toBeVisible();
  await page.getByLabel('Pretty print').check();
  await expect(page.getByText('3 changes from the defaults.')).toBeVisible();
  await page.getByRole('button', { name: 'Reset to defaults' }).click();
  await expect(page.getByText('Using the safe defaults.')).toBeVisible();
  await expect(page.getByLabel(/Number precision/)).toHaveValue('3');
  await expect(page.getByLabel('Multipass')).toBeChecked();
  await expect(page.getByLabel('Pretty print')).not.toBeChecked();
  // Each one alone, too.
  await page.getByLabel('Pretty print').check();
  await expect(page.getByText('1 change from the defaults.')).toBeVisible();
});
