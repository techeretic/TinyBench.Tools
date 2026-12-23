// A file dropped on one page and handed to a tool opens there without dropping it again (TOOL-103).
import { readFileSync } from 'node:fs';
import { test, expect, openTool, FIXTURES } from './helpers';
import type { Page } from '@playwright/test';

async function handOff(page: Page, slug: string, files: { name: string; type: string; path?: string; text?: string }[]) {
  await page.goto('/', { waitUntil: 'networkidle' });
  const payload = files.map((f) => ({ name: f.name, type: f.type, b64: (f.path ? readFileSync(f.path) : Buffer.from(f.text ?? '')).toString('base64') }));
  await page.evaluate(async ({ slug, payload }) => {
    const files = payload.map((f) => new File([Uint8Array.from(atob(f.b64), (c) => c.charCodeAt(0))], f.name, { type: f.type }));
    await (window as unknown as { handoff: { handOffFiles: (s: string, f: File[]) => Promise<void> } }).handoff.handOffFiles(slug, files);
  }, { slug, payload });
}

test('a file tool opens the handed-over files in its drop area, once', async ({ page }) => {
  await handOff(page, 'merge-pdf', [{ name: 'alpha.pdf', type: 'application/pdf', path: FIXTURES + 'alpha.pdf' }, { name: 'beta.pdf', type: 'application/pdf', path: FIXTURES + 'beta.pdf' }]);
  await openTool(page, 'merge-pdf');
  await expect(page.locator('.tool-root')).toContainText('alpha.pdf');
  await expect(page.locator('.tool-root')).toContainText('beta.pdf');
  await page.reload({ waitUntil: 'networkidle' }); // taken: a reload starts empty
  await page.waitForTimeout(600);
  await expect(page.locator('.tool-root')).not.toContainText('alpha.pdf');
});

test('only the tool it was handed to takes it', async ({ page }) => {
  await handOff(page, 'compress-pdf', [{ name: 'alpha.pdf', type: 'application/pdf', path: FIXTURES + 'alpha.pdf' }]);
  await openTool(page, 'merge-pdf');
  await page.waitForTimeout(600);
  await expect(page.locator('.tool-root')).not.toContainText('alpha.pdf');
});

test('Hash Generator switches to file mode for a handed-over file', async ({ page }) => {
  await handOff(page, 'hash-generator', [{ name: 'hello.txt', type: 'text/plain', text: 'hello world' }]);
  await openTool(page, 'hash-generator');
  await expect(page.locator('.tool-root')).toContainText('hello.txt');
  await expect(page.locator('.tool-root')).toContainText('b94d27b9934d3e08a52e52d7da7dabfac484efe37a5380ee9088f7ace2efcde9');
});

test('a text tool gets the handed-over file\'s text in its input box', async ({ page }) => {
  await handOff(page, 'json-formatter', [{ name: 'data.json', type: 'application/json', text: '{"handed":"over","n":1}' }]);
  await openTool(page, 'json-formatter');
  await expect(page.locator('textarea').first()).toHaveValue('{"handed":"over","n":1}');
  await expect(page.locator('textarea').nth(1)).toHaveValue(/"handed": "over"/);
});

type H = { handoff: Record<string, (...a: unknown[]) => Promise<unknown>> };
const kept = (page: Page) => page.evaluate(async () => {
  const k = (await (window as unknown as H).handoff.keptFiles()) as { files: File[] } | null;
  return k ? k.files.map((f) => f.name) : null;
});

test('kept files can be sent to another tool within 10 minutes', async ({ page }) => {
  await handOff(page, 'merge-pdf', [{ name: 'alpha.pdf', type: 'application/pdf', path: FIXTURES + 'alpha.pdf' }]);
  await openTool(page, 'merge-pdf');
  await expect(page.locator('.tool-root')).toContainText('alpha.pdf');
  expect(await kept(page)).toEqual(['alpha.pdf']); // still kept after the first tool opened it
  await page.evaluate(() => (window as unknown as H).handoff.handOffTo('compress-pdf'));
  await openTool(page, 'compress-pdf');
  await expect(page.locator('.tool-root')).toContainText('alpha.pdf');
});

test('after 10 minutes the files are deleted, not just ignored', async ({ page }) => {
  await page.clock.install();
  await handOff(page, 'merge-pdf', [{ name: 'alpha.pdf', type: 'application/pdf', path: FIXTURES + 'alpha.pdf' }]);
  expect(await kept(page)).toEqual(['alpha.pdf']);
  await page.clock.fastForward('10:01');
  await page.evaluate(() => (window as unknown as H).handoff.purgeExpiredFiles());
  // Gone from IndexedDB itself, not only hidden by the expiry check.
  const raw = await page.evaluate(() => new Promise<number>((resolve) => {
    const r = indexedDB.open('tools-handoff');
    r.onsuccess = () => { const c = r.result.transaction('files').objectStore('files').count(); c.onsuccess = () => resolve(c.result); };
  }));
  expect(raw).toBe(0);
  await openTool(page, 'merge-pdf');
  await page.waitForTimeout(600);
  await expect(page.locator('.tool-root')).not.toContainText('alpha.pdf');
});

test('clearKeptFiles deletes them at once', async ({ page }) => {
  await handOff(page, 'merge-pdf', [{ name: 'alpha.pdf', type: 'application/pdf', path: FIXTURES + 'alpha.pdf' }]);
  await page.evaluate(() => (window as unknown as H).handoff.clearKeptFiles());
  expect(await kept(page)).toBeNull();
});

test('files a tool sends on are deleted as soon as the other tool opens them', async ({ page }) => {
  await openTool(page, 'json-formatter');
  await page.locator('textarea').first().fill('{"private":1}');
  const popup = page.waitForEvent('popup');
  await page.getByRole('button', { name: 'Validate against a schema' }).click();
  const other = await popup;
  await expect(other.locator('textarea').nth(1)).toHaveValue(/private/);
  const stored = await other.evaluate(() => new Promise<number>((resolve) => {
    const r = indexedDB.open('tools-handoff');
    r.onsuccess = () => { const c = r.result.transaction('files').objectStore('files').count(); c.onsuccess = () => resolve(c.result); };
  }));
  expect(stored).toBe(0);
});
