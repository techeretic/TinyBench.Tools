// The self-hosted Docker image (TOOL-153). Runs only against a container:
//   docker run -d -p 8080:80 tinybench && TB_BASE_URL=http://localhost:8080 npx playwright test tests/selfhost tests/top10 --project=chromium
import { test, expect, openTool } from '../helpers';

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

test('the phone apps\' pages and the link to them are only on tinybench.tools', async ({ page, request }) => {
  for (const path of ['/apps/', '/privacy/android/', '/privacy/ios/']) expect((await request.get(path)).status(), path).toBe(404);
  expect(await (await request.get('/sitemap-0.xml')).text()).not.toMatch(/\/privacy\/\w|\/apps\//);
  await page.goto('/');
  await expect(page.getByTestId('apps-link')).toHaveCount(0);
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
