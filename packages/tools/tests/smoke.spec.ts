// Every tool in the registry mounts, renders something and fits a 390 px phone.
import { tools } from '../src/tools/registry';
import { readdirSync } from 'node:fs';
import { test, expect, openTool, toolText, overflow, FIXTURES, selected } from './helpers';

test('registry and implementations match', () => {
  const impl = readdirSync(new URL('../src/tools/impl/', import.meta.url)).map((f) => f.replace(/\.tsx$/, ''));
  expect(impl.sort()).toEqual(tools.map((t) => t.slug).sort());
});

test.describe('every tool', () => {
  for (const t of selected(tools)) {
    test(t.slug, async ({ page }) => {
      await openTool(page, t.slug);
      await expect(page.locator('h1').first()).toContainText(t.name);
      expect((await toolText(page)).trim().length, 'tool rendered something').toBeGreaterThan(0);
      await page.setViewportSize({ width: 390, height: 844 });
      await page.waitForTimeout(150);
      expect(await overflow(page), 'no horizontal overflow at 390px').toBeLessThanOrEqual(0);
    });
  }
});

test('hash generator hashes the sample', async ({ page }) => {
  await openTool(page, 'hash-generator');
  await expect(page.locator('.tool-root')).toContainText('b94d27b9934d3e08a52e52d7da7dabfac484efe37a5380ee9088f7ace2efcde9');
});

test('JSON formatter reports a syntax error', async ({ page }) => {
  await openTool(page, 'json-formatter');
  await page.locator('textarea').first().fill('{"a":1,}');
  await expect(page.locator('.error')).toBeVisible();
});

test('image compressor compresses a PNG', async ({ page }) => {
  await openTool(page, 'image-compressor');
  await page.setInputFiles('input[type=file]', FIXTURES + 'noise.png');
  await expect(page.locator('table.list tbody tr').first()).toContainText('noise');
});

test('tools render in every theme', async ({ page }) => {
  for (const theme of ['dark', 'paper', 'midnight', 'contrast']) {
    await page.goto(`/tools/json-formatter/?theme=${theme}`, { waitUntil: 'networkidle' });
    await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
    await expect(page.locator('.tool-root textarea').first()).toBeVisible();
  }
});
