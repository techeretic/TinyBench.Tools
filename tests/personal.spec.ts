import { readFileSync } from 'node:fs';
import { test, expect, openTool } from './helpers';

test('favorite a tool: side panel, home and settings show it', async ({ page }) => {
  await openTool(page, 'jwt-decoder');
  await page.getByRole('button', { name: 'Favorite', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Favorited' })).toHaveAttribute('aria-pressed', 'true');
  expect(await page.evaluate(() => localStorage.getItem('tb-favorites'))).toBe('["jwt-decoder"]');
  await expect(page.locator('.tb-side-bench')).toContainText('Favorites');
  await expect(page.locator('.tb-side-bench a[href="/tools/jwt-decoder/"]')).toBeVisible();

  await page.goto('/', { waitUntil: 'networkidle' });
  await expect(page.locator('.tb-bench')).toContainText('Favorites');
  await expect(page.locator('.tb-bench a[href="/tools/jwt-decoder/"]')).toBeVisible();

  await page.goto('/settings/', { waitUntil: 'networkidle' });
  await expect(page.locator('#set-fav').locator('..')).toContainText('JWT Decoder');
  await page.getByRole('button', { name: 'Clear favorites' }).click();
  await expect(page.locator('#set-fav').locator('..')).toContainText('None yet');
});

test('recently used: home row and the search palette list them first', async ({ page }) => {
  await openTool(page, 'word-counter');
  await openTool(page, 'uuid-generator');
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('tb-recent')!))).toEqual(['uuid-generator', 'word-counter']);
  await page.goto('/', { waitUntil: 'networkidle' });
  await expect(page.locator('.tb-bench')).toContainText('Recently used');
  await page.keyboard.press('Control+k');
  await expect(page.locator('.tb-palette-item').nth(0)).toContainText('UUID Generator');
  await expect(page.locator('.tb-palette-item').nth(1)).toContainText('Word Counter');
});

test('history can be turned off', async ({ page }) => {
  await page.goto('/settings/', { waitUntil: 'networkidle' });
  await page.getByLabel('Remember the tools I open').uncheck();
  await openTool(page, 'word-counter');
  expect(await page.evaluate(() => localStorage.getItem('tb-recent'))).toBeNull();
  await page.goto('/', { waitUntil: 'networkidle' });
  await expect(page.locator('.tb-bench')).toHaveCount(0);
});

test('settings: light, dark and match system', async ({ page }) => {
  await page.goto('/settings/', { waitUntil: 'networkidle' });
  await page.getByRole('radio', { name: 'Dark' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-scheme', 'dark');
  await expect(page.locator('.tb-header [data-scheme-toggle]')).toHaveAttribute('aria-label', 'Switch to light mode');
  expect(await page.evaluate(() => localStorage.getItem('tb-scheme'))).toBe('dark');
  await page.getByRole('radio', { name: 'Match system' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-scheme', 'light');
  expect(await page.evaluate(() => localStorage.getItem('tb-scheme'))).toBeNull();
});

test('settings: tool data is listed and removable', async ({ page }) => {
  await page.goto('/settings/');
  await page.evaluate(() => localStorage.setItem('pa:markdown-draft', '# hello'));
  await page.reload({ waitUntil: 'networkidle' });
  const row = page.locator('tr', { hasText: 'pa:markdown-draft' });
  await expect(row).toContainText('Markdown Editor');
  await row.getByRole('button', { name: /Remove/ }).click();
  await expect(page.locator('#set-data').locator('..')).toContainText('No tool has saved anything');
});

test('settings: backup and restore round-trip', async ({ page }) => {
  await page.goto('/settings/');
  await page.evaluate(() => { localStorage.setItem('tb-favorites', '["merge-pdf"]'); localStorage.setItem('pa:api:history', '[1]'); });
  await page.reload({ waitUntil: 'networkidle' });
  const [d] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download backup' }).click()]);
  expect(d.suggestedFilename()).toBe('tinybench-backup.json');
  const path = test.info().outputPath('backup.json');
  await d.saveAs(path);
  const backup = JSON.parse(readFileSync(path, 'utf8'));
  expect(backup.app).toBe('TinyBench.Tools');
  expect(backup.data['tb-favorites']).toBe('["merge-pdf"]');

  await page.evaluate(() => localStorage.clear());
  await page.locator('input[type=file]').setInputFiles(path);
  await expect(page.locator('.tb-set-msg')).toHaveText('Restored 2 items.');
  expect(await page.evaluate(() => localStorage.getItem('pa:api:history'))).toBe('[1]');

  await page.locator('input[type=file]').setInputFiles({ name: 'x.json', mimeType: 'application/json', buffer: Buffer.from('{"app":"other"}') });
  await expect(page.locator('.tb-set-msg')).toHaveText('This file is not a TinyBench.Tools backup.');
});

test('settings: erase all asks once, then clears everything', async ({ page }) => {
  await page.goto('/settings/');
  await page.evaluate(() => { localStorage.setItem('tb-favorites', '["merge-pdf"]'); localStorage.setItem('pa:x', '1'); localStorage.setItem('unrelated', 'keep'); });
  await page.reload({ waitUntil: 'networkidle' });
  await page.getByRole('button', { name: 'Erase all data' }).click();
  await page.getByRole('button', { name: 'Yes, erase it all' }).click();
  await expect(page.locator('.tb-set-msg')).toContainText('erased');
  expect(await page.evaluate(() => Object.keys(localStorage))).toEqual(['unrelated']);
});

test('the invoice generator links to Settings', async ({ page }) => {
  await openTool(page, 'invoice-generator');
  await expect(page.locator('.tool-root a', { hasText: 'Settings' })).toHaveAttribute('href', '/settings/');
});

/** Puts a fake downloaded AI model in OPFS, the way the library's downloader leaves one (TOOL-106). */
async function saveFakeModel(page: import('@playwright/test').Page, id: string, name: string, bytes: number) {
  await page.evaluate(async ([id, name, bytes]) => {
    const root = await (await navigator.storage.getDirectory()).getDirectoryHandle('ai-models', { create: true });
    const dir = await root.getDirectoryHandle(id as string, { create: true });
    let w = await (await dir.getFileHandle('model.onnx', { create: true })).createWritable();
    await w.write(new Uint8Array(bytes as number)); await w.close();
    w = await (await dir.getFileHandle('meta.json', { create: true })).createWritable();
    await w.write(JSON.stringify({ id, name, bytes, savedAt: new Date().toISOString() })); await w.close();
  }, [id, name, bytes]);
}

test('downloaded AI models: listed in settings with Delete, removed by Erase', async ({ page }) => {
  await page.goto('/settings/', { waitUntil: 'networkidle' });
  const section = page.locator('#set-models').locator('..');
  await expect(section).toContainText('None. AI tools download their model');
  await saveFakeModel(page, 'test-a', 'test model a', 3 * 1024 * 1024);
  await saveFakeModel(page, 'test-b', 'test model b', 2048);
  await page.reload({ waitUntil: 'networkidle' });
  await expect(section.locator('tbody tr')).toHaveCount(2);
  await expect(section).toContainText('Test model a');
  await expect(section).toContainText('3.00 MB');
  await page.getByRole('button', { name: 'Delete the test model a' }).click();
  await expect(section.locator('tbody tr')).toHaveCount(1);

  await page.getByRole('button', { name: 'Erase all data' }).click();
  await page.getByRole('button', { name: 'Yes, erase it all' }).click();
  await expect(section).toContainText('None.');
  expect(await page.evaluate(async () => {
    const names: string[] = [];
    for await (const k of (await navigator.storage.getDirectory() as any).keys()) names.push(k);
    return names;
  })).toEqual([]);
});

test('privacy page Erase removes downloaded AI models', async ({ page }) => {
  await page.goto('/privacy/', { waitUntil: 'networkidle' });
  await saveFakeModel(page, 'test-a', 'test model a', 1024);
  await page.getByRole('button', { name: 'Erase local data' }).click();
  await expect(page.locator('#erased')).toBeVisible();
  expect(await page.evaluate(async () => {
    const names: string[] = [];
    for await (const k of (await navigator.storage.getDirectory() as any).keys()) names.push(k);
    return names;
  })).toEqual([]);
});
