import { tools, liveCategories } from '@pshetye/tools/registry';
import { test, expect, openTool, overflow, pngSize } from './helpers';

test.describe('every tool page', () => {
  for (const t of tools) {
    test(t.slug, async ({ page }) => {
      await openTool(page, t.slug);
      await expect(page.locator('h1').first()).toHaveText(t.name);
      expect((await page.locator('.tool-root').innerText()).trim().length, 'tool rendered something').toBeGreaterThan(0);
      await expect(page.locator(`.tb-side-tool[aria-current="page"]`)).toHaveText(t.name);
      await page.setViewportSize({ width: 390, height: 844 });
      await page.waitForTimeout(150);
      expect(await overflow(page), 'no sideways scroll at 390px').toBeLessThanOrEqual(0);
    });
  }
});

test.describe('site pages', () => {
  for (const path of ['/', '/privacy/', '/settings/', '/about/', ...liveCategories.map((c) => `/category/${c.id}/`), '/nope/']) {
    test(`${path} desktop + 390px`, async ({ page, errors }) => {
      const res = await page.goto(path, { waitUntil: 'networkidle' });
      expect(res!.status()).toBe(path === '/nope/' ? 404 : 200);
      if (path === '/nope/') errors.length = 0; // the 404 response itself is logged
      expect(await overflow(page)).toBeLessThanOrEqual(0);
      await page.setViewportSize({ width: 390, height: 844 });
      await page.waitForTimeout(150);
      expect(await overflow(page)).toBeLessThanOrEqual(0);
    });
  }
});

test('home links to every tool and category', async ({ page }) => {
  await page.goto('/');
  for (const t of tools) await expect(page.locator(`.tb-index a[href="/tools/${t.slug}/"]`)).toHaveCount(1);
  for (const c of liveCategories) await expect(page.locator(`.tb-bento a[href="/category/${c.id}/"]`)).toHaveCount(1);
});

test('search: Ctrl+K, type, Enter opens the tool', async ({ page }) => {
  await page.goto('/', { waitUntil: 'networkidle' });
  await page.keyboard.press('Control+k');
  await page.keyboard.type('jwt');
  await expect(page.locator('.tb-palette-item').first()).toContainText('JWT Decoder');
  await page.keyboard.press('Enter');
  await page.waitForURL('**/tools/jwt-decoder/');
});

test('search: "/" opens it on a tool page, Esc closes', async ({ page }) => {
  await openTool(page, 'word-counter');
  // The tool may focus its own text box; '/' only opens search outside text fields.
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await page.keyboard.press('/');
  await expect(page.locator('.tb-palette')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('.tb-palette')).toBeHidden();
});

test('dropping a file suggests the tools that open it', async ({ page }) => {
  await page.goto('/', { waitUntil: 'networkidle' });
  await page.locator('.tb-drop input[type=file]').setInputFiles({ name: 'data.json', mimeType: 'application/json', buffer: Buffer.from('{"a":1}') });
  await expect(page.locator('.tb-drop-hit')).toContainText('data.json is a JSON');
  await expect(page.locator('.tb-drop-tool').first()).toHaveAttribute('href', '/tools/json-formatter/');
});

test('dark mode switch is remembered', async ({ page }) => {
  await page.goto('/', { waitUntil: 'networkidle' });
  await expect(page.locator('html')).toHaveAttribute('data-scheme', 'light');
  await page.locator('.tb-header [data-scheme-toggle]').click();
  await expect(page.locator('html')).toHaveAttribute('data-scheme', 'dark');
  await page.goto('/privacy/');
  await expect(page.locator('html')).toHaveAttribute('data-scheme', 'dark');
  await expect(page.locator('.tb-header [data-scheme-toggle]')).toHaveAttribute('aria-label', 'Switch to light mode');
});

test('phone: the side panel folds behind "Browse tools"', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openTool(page, 'merge-pdf');
  await expect(page.locator('.tb-side-tool').first()).toBeHidden();
  await page.getByRole('button', { name: /Browse tools/ }).click();
  await expect(page.locator('.tb-side-tool').first()).toBeVisible();
});

test('a tool works: hash generator hashes its sample', async ({ page }) => {
  await openTool(page, 'hash-generator');
  await expect(page.locator('.tool-root')).toContainText('b94d27b9934d3e08a52e52d7da7dabfac484efe37a5380ee9088f7ace2efcde9');
});

test('privacy: erase removes local data', async ({ page }) => {
  await page.goto('/privacy/');
  await page.evaluate(() => { localStorage.setItem('pa:markdown-draft', 'x'); localStorage.setItem('tb-scheme', 'dark'); localStorage.setItem('other', 'keep'); });
  await page.getByRole('button', { name: 'Erase local data' }).click();
  await expect(page.locator('#erased')).toBeVisible();
  expect(await page.evaluate(() => Object.keys(localStorage))).toEqual(['other']);
});

test('social cards: home and every tool point at a real 1200×630 PNG', async ({ page, request }) => {
  for (const path of ['/', ...tools.map((t) => `/tools/${t.slug}/`)]) {
    await page.goto(path, { waitUntil: 'commit' });
    const og = await page.locator('meta[property="og:image"]').getAttribute('content');
    const slug = path === '/' ? 'default' : path.split('/')[2];
    expect(og, path).toMatch(new RegExp(`^https://tinybench\\.tools/og/${slug}\\.png\\?v=[0-9a-f]{10}$`));
    const u = new URL(og!);
    const res = await request.get(u.pathname);
    expect(res.status(), og!).toBe(200);
    expect(pngSize(await res.body())).toEqual({ w: 1200, h: 630 });
  }
});

test('sitemap lists every page but not the card templates', async ({ request }) => {
  const xml = await (await request.get('/sitemap-0.xml')).text();
  for (const t of tools) expect(xml).toContain(`https://tinybench.tools/tools/${t.slug}/`);
  for (const c of liveCategories) expect(xml).toContain(`https://tinybench.tools/category/${c.id}/`);
  expect(xml).not.toContain('/og/');
});

test('icons and manifest are served', async ({ request }) => {
  for (const p of ['/favicon.svg', '/icons/favicon-32.png', '/icons/apple-touch-icon.png', '/icons/icon-192.png', '/icons/icon-512.png', '/icons/icon-maskable-512.png']) {
    expect((await request.get(p)).status(), p).toBe(200);
  }
  const m = await (await request.get('/manifest.webmanifest')).json();
  expect(m.name).toBe('TinyBench.Tools');
});

test('service worker activates and caches the site', async ({ page }) => {
  await page.goto('/', { waitUntil: 'networkidle' });
  expect(await page.evaluate(async () => !!(await navigator.serviceWorker.ready).active)).toBe(true);
  expect(await page.evaluate(async () => (await caches.keys()).some((k) => k.startsWith('tb-')))).toBe(true);
});

test('every tool has a measured height, so its page does not jump while loading (TOOL-95)', async () => {
  const { default: heights } = await import('../src/data/tool-heights.json', { with: { type: 'json' } });
  const { tools } = await import('@pshetye/tools/registry');
  for (const t of tools) expect(heights[t.slug as keyof typeof heights], t.slug).toEqual({ phone: expect.any(Number), wide: expect.any(Number) });
});

test('footer credit: "Made by Prathamesh Shetye" links to the blog (TOOL-102)', async ({ page }) => {
  await page.goto('/', { waitUntil: 'commit' });
  await expect(page.locator('footer a', { hasText: 'Made by Prathamesh Shetye' })).toHaveAttribute('href', 'https://prathamesh.dev');
});

test('a file dropped on the home page opens in the chosen tool without dropping it again (TOOL-103)', async ({ page }) => {
  await page.goto('/', { waitUntil: 'networkidle' });
  await page.locator('.tb-drop input[type=file]').setInputFiles('tests/fixtures/alpha.pdf');
  await expect(page.locator('.tb-drop-hit')).toContainText('alpha.pdf is a PDF');
  await expect(page.locator('.tb-drop-hit')).toContainText('Kept in this browser for 10 minutes');
  await page.locator('.tb-drop-tool', { hasText: 'Merge PDF' }).click();
  await page.waitForURL('**/tools/merge-pdf/');
  await expect(page.locator('.tool-root')).toContainText('alpha.pdf');

  // Back on the home page within 10 minutes: the same file, ready for another tool.
  await page.goto('/', { waitUntil: 'networkidle' });
  await expect(page.locator('.tb-drop-hit')).toContainText('alpha.pdf is a PDF');
  await page.locator('.tb-drop-tool', { hasText: 'Compress PDF' }).click();
  await page.waitForURL('**/tools/compress-pdf/');
  await expect(page.locator('.tool-root')).toContainText('alpha.pdf');

  // Opening a tool directly doesn't load the kept file into it.
  await page.goto('/tools/split-pdf/', { waitUntil: 'networkidle' });
  await page.waitForTimeout(600);
  await expect(page.locator('.tool-root')).not.toContainText('alpha.pdf');

  // A text tool gets the text.
  await page.goto('/', { waitUntil: 'networkidle' });
  await page.getByRole('button', { name: 'Try another file' }).click();
  await page.locator('.tb-drop input[type=file]').setInputFiles({ name: 'data.json', mimeType: 'application/json', buffer: Buffer.from('{"a":1}') });
  await page.locator('.tb-drop-tool', { hasText: 'JSON Formatter' }).click();
  await page.waitForURL('**/tools/json-formatter/');
  await expect(page.locator('.tool-root textarea').first()).toHaveValue('{"a":1}');
});

test('a dropped file is removed after 10 minutes, and the home page says so', async ({ page }) => {
  await page.clock.install();
  await page.goto('/', { waitUntil: 'networkidle' });
  await page.locator('.tb-drop input[type=file]').setInputFiles('tests/fixtures/alpha.pdf');
  await expect(page.locator('.tb-drop-hit')).toContainText('alpha.pdf');
  await page.clock.fastForward('10:01');
  await expect(page.locator('.tb-drop-note[role=status]')).toContainText('10 minutes are up: alpha.pdf was removed from this browser');
  await page.reload({ waitUntil: 'networkidle' });
  await expect(page.locator('.tb-drop-hit')).toHaveCount(0);
});

test('"Forget it now" and "Erase local data" remove a dropped file', async ({ page }) => {
  await page.goto('/', { waitUntil: 'networkidle' });
  await page.locator('.tb-drop input[type=file]').setInputFiles('tests/fixtures/alpha.pdf');
  await page.getByRole('button', { name: 'Forget it now' }).click();
  await expect(page.locator('.tb-drop-note[role=status]')).toContainText('alpha.pdf was removed from this browser');
  await page.locator('.tb-drop input[type=file]').setInputFiles('tests/fixtures/alpha.pdf');
  await page.goto('/privacy/', { waitUntil: 'networkidle' });
  await page.getByRole('button', { name: 'Erase local data' }).click();
  await expect(page.locator('#erased')).toBeVisible();
  await page.goto('/', { waitUntil: 'networkidle' });
  await page.waitForTimeout(300);
  await expect(page.locator('.tb-drop-hit')).toHaveCount(0);
});

// Big monitors (TOOL-142): pages grow instead of sitting in a narrow strip.
test.describe('wide screens', () => {
  for (const [width, min] of [[1920, 1500], [2560, 1700]] as const) {
    test(`home and a tool page use the width at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 1200 });
      for (const path of ['/', '/tools/merge-pdf/']) {
        await page.goto(path);
        const w = await page.locator('main .tb-container').first().evaluate((el) => el.getBoundingClientRect().width);
        expect(w, `${path} content width`).toBeGreaterThanOrEqual(min);
        expect(await overflow(page)).toBeLessThanOrEqual(0);
      }
    });
  }
});

test('sitemap: every page has a last-changed date (TOOL-150)', async ({ request }) => {
  const xml = await (await request.get('/sitemap-0.xml')).text();
  const urls = [...xml.matchAll(/<url><loc>([^<]+)<\/loc>(?:<lastmod>([^<]+)<\/lastmod>)?/g)];
  for (const t of tools) expect(urls.some(([, loc]) => loc.endsWith(`/tools/${t.slug}/`)), t.slug).toBe(true);
  for (const [, loc, mod] of urls) {
    expect(mod, `${loc} lastmod`).toBeTruthy();
    expect(Date.parse(mod!), loc).toBeLessThanOrEqual(Date.now() + 60_000);
  }
});

test('links to the games on prathamesh.tools (TOOL-157)', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('.tb-games a[href="https://prathamesh.tools/category/games/"]')).toBeVisible();
  await expect(page.locator('footer a[href="https://prathamesh.tools/category/games/"]')).toHaveCount(1);
});

test('About page is linked from the header and footer (TOOL-146)', async ({ page }) => {
  await page.goto('/');
  await page.locator('header').getByRole('link', { name: 'About' }).click();
  await expect(page.locator('h1')).toHaveText('About TinyBench');
  await expect(page.locator('footer a[href="/about/"]')).toHaveCount(1);
});

test('About page counts come from the registry (TOOL-146)', async ({ page }) => {
  await page.goto('/about/');
  await expect(page.locator('main')).toContainText(`grew to ${tools.length} tools`);
});
