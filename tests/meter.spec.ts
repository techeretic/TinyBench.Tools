import { test, expect, openTool } from './helpers';

// The live "Uploaded" count on tool pages (TOOL-143).
const sent = (page: import('@playwright/test').Page) => page.locator('[data-tb-meter] [data-tb-sent]');

test('a file tool stays at 0 bytes after reading a PDF', async ({ page }) => {
  await openTool(page, 'pdf-to-text');
  await expect(sent(page)).toHaveText('0 bytes');
  await page.locator('.tool-root input[type="file"]').first().setInputFiles('tests/fixtures/alpha.pdf');
  await expect(page.locator('.tool-root')).toContainText(/alpha/i, { timeout: 20_000 });
  await expect(sent(page)).toHaveText('0 bytes');
  expect(await page.evaluate(() => (window as any).__tbSent.bytes)).toBe(0);
});

test('counts request bodies and query strings sent to other sites, not the visit counter', async ({ page }) => {
  await page.route('https://api.example.test/**', (r) => r.fulfill({ status: 200, body: '{}' }));
  await page.route('https://cloudflareinsights.com/**', (r) => r.fulfill({ status: 204 }));
  await openTool(page, 'json-formatter');
  await page.evaluate(async () => {
    await fetch('https://api.example.test/echo', { method: 'POST', body: 'x'.repeat(1500) }); // 1500
    await fetch('https://api.example.test/q?a=12345'); // "?a=12345" = 8
    await fetch('/manifest.webmanifest'); // same site, no body: 0
    navigator.sendBeacon('https://cloudflareinsights.com/cdn-cgi/rum', 'y'.repeat(999)); // not counted
    const x = new XMLHttpRequest();
    x.open('POST', 'https://api.example.test/xhr');
    x.send(new Blob(['z'.repeat(100)])); // 100
  });
  await expect.poll(() => page.evaluate(() => (window as any).__tbSent.bytes)).toBe(1608);
  await expect(sent(page)).toHaveText('1.6 KB');
  await expect(page.locator('[data-tb-meter]')).toHaveAttribute('data-sent', '');
});

test('shows when the browser is offline, and the tool keeps working', async ({ page, context }) => {
  await openTool(page, 'json-formatter');
  await expect(page.locator('[data-tb-online]')).toHaveText('Online');
  await context.setOffline(true);
  await expect(page.locator('[data-tb-online]')).toHaveText('Offline, still working');
  await page.locator('.tool-root textarea').first().fill('{"a":1}');
  await expect(page.locator('.tool-root')).toContainText('"a": 1');
  await context.setOffline(false);
});

test('home page stat is live too', async ({ page }) => {
  await page.goto('/', { waitUntil: 'networkidle' });
  await expect(page.locator('.tb-facts [data-tb-sent]')).toHaveText('0 bytes');
});
