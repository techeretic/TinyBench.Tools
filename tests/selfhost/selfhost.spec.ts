// The self-hosted Docker image (TOOL-153). Runs only against a container:
//   docker run -d -p 8080:80 tinybench && TB_BASE_URL=http://localhost:8080 npx playwright test tests/selfhost tests/top10 --project=chromium
import { readFileSync } from 'node:fs';
import { test, expect, openTool, waitForOfflineCopy } from '../helpers';

test.skip(!process.env.TB_BASE_URL, 'needs TB_BASE_URL pointing at a running container');

test('serves the site with the right types and no outside requests', async ({ page, request, baseURL }) => {
  const outside: string[] = [];
  const home = new URL(baseURL!).origin;
  page.on('request', (r) => { if (/^https?:/.test(r.url()) && new URL(r.url()).origin !== home) outside.push(r.url()); });
  await openTool(page, 'merge-pdf');
  await expect(page.locator('h1').first()).toHaveText('Merge PDF');
  expect(outside, 'requests to other sites').toEqual([]);
  expect((await request.get('/vendor/qpdf/qpdf.wasm')).headers()['content-type']).toBe('application/wasm');
  const nope = await request.get('/nope/');
  expect(nope.status()).toBe(404);
  expect(await nope.text()).toContain('TinyBench');
  const slash = await request.get('/tools/merge-pdf', { maxRedirects: 0 });
  expect(slash.status()).toBeGreaterThanOrEqual(301);
  expect(slash.headers()['location']).toMatch(/\/tools\/merge-pdf\/$/);
});

test('no visit counter: privacy page and upload meter say so', async ({ page }) => {
  await page.goto('/privacy/');
  await expect(page.locator('#analytics + p')).toContainText('no visit counter');
  await openTool(page, 'json-formatter');
  await expect(page.locator('.tb-meter-small')).toHaveCount(0);
  expect(await page.locator('script[src*="cloudflareinsights"]').count()).toBe(0);
});

test('works offline after the first visit (service worker)', async ({ page, context }) => {
  await page.goto('/', { waitUntil: 'networkidle' });
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  await page.reload({ waitUntil: 'networkidle' }); // now controlled by the worker
  await context.setOffline(true);
  await openTool(page, 'base64');
  await page.locator('.tool-root textarea').first().fill('offline');
  await expect(page.locator('.tool-root textarea').nth(1)).toHaveValue('b2ZmbGluZQ==');
  await context.setOffline(false);
});

// Make your own flow (#53) in a self-hosted copy: built, saved and run with nothing but the container.
test('a flow is made, saved and run offline, with no outside requests', async ({ page, context, baseURL }) => {
  const outside: string[] = [];
  const home = new URL(baseURL!).origin;
  page.on('request', (r) => { if (/^https?:/.test(r.url()) && new URL(r.url()).origin !== home) outside.push(r.url()); });
  await page.goto('/flows/make-your-own/', { waitUntil: 'networkidle' });
  await page.waitForFunction(() => !document.querySelector('.tool-loading'));
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  await page.reload({ waitUntil: 'networkidle' }); // now controlled by the worker
  await page.waitForFunction(() => !document.querySelector('.tool-loading'));
  await waitForOfflineCopy(page); // everything a flow can need, not only this page
  await context.setOffline(true);

  for (const step of ['Change case', 'Clean up lines']) {
    await page.getByLabel('Add a step').selectOption({ label: step });
    await page.getByRole('button', { name: 'Add step' }).click();
  }
  await page.getByLabel('Flow name').fill('Offline tidy');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByRole('status')).toHaveText('Saved “Offline tidy” on this device.');
  await page.setInputFiles('.dropzone input[type=file]', { name: 'list.txt', mimeType: 'text/plain', buffer: Buffer.from('  PEAR \n\nApple\n') });
  await page.getByRole('button', { name: 'Run on 1 file' }).click();
  await expect(page.getByRole('status')).toHaveText('Done: 1 result.');
  const [d] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download', exact: true }).first().click()]);
  expect(d.suggestedFilename()).toBe('list.txt');
  expect(readFileSync((await d.path())!, 'utf8')).toBe('pear\napple'); // both steps ran

  // Still there after a reload, and listed on the Flows page, all without a network.
  await page.goto('/flows/', { waitUntil: 'domcontentloaded' });
  await expect(page.getByTestId('my-flows').getByRole('link', { name: /^Offline tidy/ })).toHaveAttribute('href', '/flows/make-your-own/#open=Offline%20tidy');
  await page.getByTestId('my-flows').getByRole('link', { name: /^Offline tidy/ }).click();
  await page.waitForFunction(() => !document.querySelector('.tool-loading'));
  await expect(page.locator('.flow-step')).toHaveCount(2);
  // A flow with PDF and image steps, still offline: the PDF engine and its worker come from the copy saved on the first visit.
  await page.goto('/flows/make-your-own/', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => !document.querySelector('.tool-loading'));
  await page.getByLabel('Load a flow').selectOption({ label: 'PDF pages to web images' });
  await page.locator('.dropzone input[type=file]').setInputFiles(new URL('../../packages/tools/tests/.fixtures/alpha.pdf', import.meta.url).pathname);
  await page.getByRole('button', { name: /^Run on 1 file$/ }).click();
  await expect(page.getByRole('status')).toHaveText(/^Done: \d+ results?\.$/, { timeout: 60_000 });
  await expect(page.getByTestId('flow-failures')).toHaveCount(0);
  await expect(page.getByTestId('flow-results')).toContainText('.webp');
  expect(outside, 'requests to other sites').toEqual([]);
  await context.setOffline(false);
});

// Two images (#57): by default no models/ (the AI tools download them from the model hub when asked);
// TB_SITE_MODELS=1 tests the -ai image, which serves them itself.
test('AI models: served by the -ai image, downloaded on request in the default one', async ({ page, request, baseURL }) => {
  const withModels = process.env.TB_SITE_MODELS === '1';
  const tokenizer = await request.get('/models/tok-100k-v1/tokenizer.json');
  expect(tokenizer.status()).toBe(withModels ? 200 : 404);
  const outside: string[] = [];
  const home = new URL(baseURL!).origin;
  page.on('request', (r) => { if (/^https?:/.test(r.url()) && new URL(r.url()).origin !== home) outside.push(r.url()); });
  await openTool(page, 'token-counter');
  const note = page.getByTestId('model-note').first();
  await expect(note).toBeVisible();
  await expect(note).toContainText(withModels ? new URL(baseURL!).host : 'huggingface.co');
  expect(outside, 'no download until the person asks').toEqual([]);
});
