import { readdirSync, readFileSync } from 'node:fs';
import { tools, liveCategories } from '@pshetye/tools/registry';
import { test, expect, openTool, overflow, pngSize, selected, openMenu } from './helpers';

test.describe('every tool page', () => {
  for (const t of selected(tools)) {
    test(t.slug, async ({ page }) => {
      await openTool(page, t.slug);
      await expect(page.locator('h1').first()).toHaveText(t.name);
      expect((await page.locator('.tool-root').innerText()).trim().length, 'tool rendered something').toBeGreaterThan(0);
      // A recently added tool carries a "New" badge in the side panel (TOOL-155).
      const name = t.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      await expect(page.locator(`.tb-side-tool[aria-current="page"]`)).toHaveText(new RegExp(`^${name}(New)?$`));
      await page.setViewportSize({ width: 390, height: 844 });
      await page.waitForTimeout(150);
      expect(await overflow(page), 'no sideways scroll at 390px').toBeLessThanOrEqual(0);
    });
  }
});

test.describe('site pages', () => {
  for (const path of ['/', '/privacy/', '/privacy/android/', '/privacy/ios/', '/apps/', '/settings/', '/about/', '/self-host/', '/credits/', '/whats-new/', ...liveCategories.map((c) => `/category/${c.id}/`), '/nope/']) {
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

test('structured data: tool and category pages (#13)', async ({ page }) => {
  type Node = Record<string, any>;
  const ld = async (path: string): Promise<Node[]> => {
    await page.goto(path);
    const raw = await page.locator('script[type="application/ld+json"]').first().textContent();
    const data = JSON.parse(raw!);
    return data['@graph'] ?? [data];
  };
  const trail = async () => page.locator('.tb-crumbs a, .tb-crumbs [aria-current]').allTextContents();
  // Every link stays on this site, except the maker: one Person shared by all of his sites (#101).
  const absolute = (n: Node[]) => JSON.stringify(n).match(/"(https?:[^"]+)"/g)!.every((u) => u.startsWith('"https://tinybench.tools/') || u.startsWith('"https://prathamesh.dev/about/'));
  for (const t of selected(tools)) {
    const graph = await ld(`/tools/${t.slug}/`);
    const app = graph.find((n) => n['@type'] === 'WebApplication')!;
    expect(app, t.slug).toBeTruthy();
    expect(app.offers).toEqual({ '@type': 'Offer', price: '0', priceCurrency: 'USD' });
    expect(app.url).toBe(`https://tinybench.tools/tools/${t.slug}/`);
    expect(app.isAccessibleForFree).toBe(true);
    expect(app.author?.['@id'], t.slug).toBe('https://prathamesh.dev/about/#person');
    const crumbs = graph.find((n) => n['@type'] === 'BreadcrumbList')!;
    expect(crumbs.itemListElement.map((i: Node) => i.name), t.slug).toEqual(await trail());
    expect(absolute(graph), t.slug).toBe(true);
    if (t.faq?.length) {
      const faq = graph.find((n) => n['@type'] === 'FAQPage')!;
      const shown = await page.locator('.tb-faq').evaluateAll((els) => els.map((e) => ({ q: e.querySelector('summary')!.textContent, a: e.querySelector('p')!.textContent })));
      expect(faq.mainEntity.map((q: Node) => ({ q: q.name, a: q.acceptedAnswer.text })), t.slug).toEqual(shown);
    }
  }
  for (const c of liveCategories) {
    const [crumbs] = await ld(`/category/${c.id}/`);
    expect(crumbs['@type']).toBe('BreadcrumbList');
    expect(crumbs.itemListElement.map((i: Node) => i.name)).toEqual(await trail());
  }
});

test('privacy: lists every tool that uses the network (#16)', async ({ page }) => {
  // A tool that shows the network note must be flagged `network` in the registry, so the Privacy page lists it.
  const impl = new URL('../packages/tools/src/tools/impl/', import.meta.url);
  const withNote = readdirSync(impl).filter((f) => readFileSync(new URL(f, impl), 'utf8').includes('<NetworkNote')).map((f) => f.replace(/\.tsx$/, '')).sort();
  const flagged = tools.filter((t) => t.network).map((t) => t.slug).sort();
  expect(flagged).toEqual(withNote);
  expect(flagged.length).toBeGreaterThan(0);
  await page.goto('/privacy/');
  for (const slug of flagged) await expect(page.locator(`[data-testid="network-tools"] a[href="/tools/${slug}/"]`)).toHaveCount(1);
  await expect(page.locator('[data-testid="network-tools"]')).toContainText('model-hosting site');
  // Tools that can use the visitor's own AI provider say so here and next to their upload counter.
  const withProvider = readdirSync(impl).filter((f) => readFileSync(new URL(f, impl), 'utf8').includes('components/LlmEngine')).map((f) => f.replace(/\.tsx$/, '')).sort();
  expect(tools.filter((t) => t.provider).map((t) => t.slug).sort()).toEqual(withProvider);
  for (const slug of withProvider) {
    await expect(page.locator(`[data-testid="network-tools"] a[href="/tools/${slug}/"]`)).toHaveCount(1);
    expect(await (await page.request.get(`/tools/${slug}/`)).text()).toContain('If you choose your own AI provider');
  }
  await expect(page.locator('[data-testid="network-tools"]')).toContainText('that provider can read everything you send it');
  // A tool that can send what you enter doesn't promise "no upload" in its title.
  for (const t of tools) {
    const title = (await (await page.request.get(`/tools/${t.slug}/`)).text()).match(/<title>(.*?)<\/title>/)![1];
    expect(title.includes('no upload'), t.slug).toBe(!t.network && !t.provider);
  }
});

test('offline marks: the registry matches the code, and the pages show them (#21)', async ({ page }) => {
  // Every tool whose code can reach a first-use download (AI models, OCR, codecs, PDF encryption)
  // says so in the registry, and no other tool does.
  const { check } = await import('../scripts/offline-tiers.mjs');
  expect(check(tools)).toEqual([]);

  const download = tools.filter((t) => t.offline && !t.offline.partly && !t.network);
  const online = tools.filter((t) => t.network);
  const ready = tools.length - download.length - online.length;
  await page.goto('/');
  const legend = page.getByTestId('offline-legend');
  await expect(legend).toContainText(`${ready} of ${tools.length} work offline`);
  await expect(legend).toContainText(`${download.length} need a one-time download`);
  await expect(legend).toContainText(`${online.length} need a connection`);
  await expect(page.getByTestId('offline-fact')).toContainText(`${ready} / ${tools.length}`);
  const index = page.locator('.tb-index');
  await expect(index.locator('[data-offline="download"]')).toHaveCount(download.length);
  await expect(index.locator('[data-offline="online"]')).toHaveCount(online.length);

  for (const [slug, kind, text] of [
    ['merge-pdf', 'ready', 'Works offline.'],
    ['background-remover', 'download', 'Works offline after a one-time download of an AI model.'],
    ['pdf-to-text', 'partly', 'Reading scanned pages needs a one-time download'],
    ['api-tester', 'online', 'Needs a connection'],
  ] as const) {
    await page.goto(`/tools/${slug}/`);
    const note = page.getByTestId('offline-note');
    await expect(note).toHaveAttribute('data-offline', kind);
    await expect(note).toContainText(text);
  }
});

test('top 10 tool pages have 300 to 500 words of their own (#22)', async ({ page }) => {
  const TOP10 = ['merge-pdf', 'compress-pdf', 'pdf-to-text', 'image-compressor', 'image-resizer', 'image-converter', 'json-formatter', 'base64', 'qr-code-generator', 'password-generator'];
  for (const slug of TOP10) {
    const t = tools.find((x) => x.slug === slug)!;
    const words = [t.summary, ...t.howTo, ...(t.about ?? []), ...(t.faq ?? []).flatMap((f) => [f.q, f.a])].join(' ').split(/\s+/).length;
    expect(words, slug).toBeGreaterThanOrEqual(300);
    expect(words, slug).toBeLessThanOrEqual(520);
    await page.goto(`/tools/${slug}/`);
    await expect(page.getByTestId('tool-about').locator('p')).toHaveCount(t.about!.length);
    await expect(page.locator('.tb-faq')).toHaveCount(t.faq!.length);
  }
});

test('about: network tools, code and self-host links (#17)', async ({ page }) => {
  await page.goto('/about/');
  for (const t of tools.filter((x) => x.network)) await expect(page.locator(`[data-testid="about-network"] a[href="/tools/${t.slug}/"]`)).toHaveCount(1);
  await expect(page.locator('[data-testid="about-network"] a[href="/privacy/#network"]')).toHaveCount(1);
  await expect(page.locator('main')).toContainText('FSL-1.1-ALv2');
  await expect(page.locator('main')).toContainText("Why it's free");
  await expect(page.getByTestId('about-selfhost')).toHaveAttribute('href', '/self-host/');
  if (process.env.PUBLIC_TB_REPO_PUBLIC === '1') await expect(page.getByTestId('about-code')).toHaveAttribute('href', 'https://github.com/techeretic/TinyBench.Tools');
  if (process.env.PUBLIC_TB_REPO_PUBLIC === '1') await expect(page.getByTestId('about-roadmap')).toHaveAttribute('href', 'https://github.com/techeretic/TinyBench.Tools#roadmap');
});

test('home: self-host button opens the self-host page (#15)', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('.tb-host')).toContainText('The toolbox you actually own.');
  await page.getByTestId('selfhost-link').click();
  await page.waitForURL('**/self-host/');
  await expect(page.locator('h1')).toHaveText('Self-host TinyBench');
  await expect(page.locator('pre').first()).toContainText('ghcr.io/techeretic/tinybench');
  await expect(page.locator('footer a[href="/self-host/"]')).toHaveCount(1);
});

test('self-host page: the command can be copied, and the HTTPS note is right under it', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.goto('/self-host/', { waitUntil: 'networkidle' });
  await page.getByRole('button', { name: 'Copy' }).click();
  await expect(page.getByRole('button', { name: 'Copied' })).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('docker run -d -p 8080:80 --name tinybench ghcr.io/techeretic/tinybench');
  await expect(page.locator('.tb-copy + p a')).toHaveAttribute('href', '#https');
});

test('home starts from the job: ten tools, a search and a file', async ({ page }) => {
  await page.goto('/', { waitUntil: 'networkidle' });
  await expect(page.locator('h1')).toHaveText('What do you need to do?');
  await expect(page.locator('.tb-facts')).toContainText('Free forever');
  const hrefs = await page.locator('.tb-jobs a').evaluateAll((all) => all.map((a) => a.getAttribute('href')!));
  expect(hrefs).toHaveLength(10);
  expect(hrefs.filter((h) => !tools.some((t) => h === `/tools/${t.slug}/`))).toEqual([]);
  await expect(page.locator('.tb-index')).toBeHidden();
  await page.getByText(`See all ${tools.length} tools`).click();
  await expect(page.locator('.tb-index')).toBeVisible();
  // What the search field suggests must find something.
  await page.getByRole('button', { name: /make pdf smaller/ }).click();
  await page.locator('#tb-q').fill('make pdf smaller');
  await expect(page.locator('.tb-palette-item').first()).toContainText('Compress PDF');
});

test('the header: one row, with Docker downloads and GitHub stars next to Self-host', async ({ page }) => {
  for (const path of ['/', '/settings/', '/tools/merge-pdf/']) {
    await page.goto(path);
    // Read from GitHub at build time, never by the visitor's browser.
    const downloads = page.getByTestId('docker-downloads');
    await expect(downloads).toHaveText(/^\s*[\d,]+ Docker downloads\s*$/);
    await expect(downloads).toHaveAttribute('href', 'https://github.com/techeretic/TinyBench.Tools/pkgs/container/tinybench');
    for (const width of [1280, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      expect((await page.locator('.tb-header, .tb-topbar').boundingBox())!.height, `${path} at ${width}`).toBeLessThan(80);
    }
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(downloads).toBeVisible();
    expect((await page.locator('.tb-header, .tb-topbar').boundingBox())!.height, `${path} on a phone`).toBeLessThan(125);
    expect(await overflow(page)).toBeLessThanOrEqual(0);
  }
});

test('the menu: Escape closes it and gives the focus back; a click outside closes it too', async ({ page }) => {
  await page.goto('/', { waitUntil: 'networkidle' });
  const menu = page.locator('.tb-menu');
  const button = menu.locator('> summary');
  await button.focus();
  await page.keyboard.press('Enter');
  await expect(menu.getByRole('link', { name: 'Settings' })).toBeVisible();
  // The language list closes first.
  await menu.locator('.tb-lang > summary').click();
  await page.keyboard.press('Escape');
  await expect(menu.locator('.tb-lang-link').first()).toBeHidden();
  await expect(menu).toHaveAttribute('open', '');
  await page.keyboard.press('Escape');
  await expect(menu).not.toHaveAttribute('open', '');
  await expect(button).toBeFocused();
  await button.click();
  await page.locator('h1').click();
  await expect(menu).not.toHaveAttribute('open', '');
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

test('search finds a tool by everyday words', async ({ page }) => {
  await page.goto('/', { waitUntil: 'networkidle' });
  await page.keyboard.press('Control+k');
  await page.locator('#tb-q').fill('make pdf smaller');
  await expect(page.locator('.tb-palette-item').first()).toContainText('Compress PDF');
});

test.describe('search on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  test('has a close button and no keyboard hints', async ({ page }) => {
    await page.goto('/', { waitUntil: 'networkidle' });
    await expect(page.locator('.tb-search .kbd:visible')).toHaveCount(0);
    await page.locator('.tb-search').first().tap();
    await expect(page.locator('.tb-palette')).toBeVisible();
    await expect(page.locator('.tb-palette-foot')).toBeHidden();
    await page.locator('.tb-palette').getByRole('button', { name: 'Close' }).tap();
    await expect(page.locator('.tb-palette')).toBeHidden();
  });
});

test('the shortcut is the one of the computer', async ({ page }) => {
  for (const [platform, key, other] of [['Win32', 'Ctrl K', '⌘K'], ['MacIntel', '⌘K', 'Ctrl K']]) {
    await page.addInitScript((p) => Object.defineProperty(navigator, 'platform', { get: () => p, configurable: true }), platform);
    await page.goto('/', { waitUntil: 'networkidle' });
    await expect(page.locator('.tb-search .kbd:visible').first()).toHaveText(key);
    await page.keyboard.press('/');
    await expect(page.locator('.tb-palette-foot')).toContainText(key);
    await expect(page.locator('.tb-palette-foot')).not.toContainText(other);
  }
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
  await openMenu(page);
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

for (const [path, name, id] of [['android', 'Android', 'tools.tinybench.android'], ['ios', 'iOS', 'tools.tinybench.ios']]) {
  test(`privacy policy of the ${name} app, for its store listing`, async ({ page, request }) => {
    await page.goto(`/privacy/${path}/`);
    await expect(page.locator('h1')).toHaveText(`TinyBench for ${name}: privacy policy`);
    await expect(page.locator('#content')).toContainText(id);
    await expect(page.locator('meta[name=robots]')).toHaveCount(0);
    expect(await (await request.get('/sitemap-0.xml')).text()).toContain(`https://tinybench.tools/privacy/${path}/`);
  });
}

test('about: how to reach support, for the app stores', async ({ page }) => {
  await page.goto('/about/');
  await expect(page.getByTestId('about-email')).toHaveAttribute('href', 'mailto:me@prathamesh.dev');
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

// Credits and licences (TOOL-160): generated from the build, so it lists what really ships.
test('credits: packages that ship, AI models, and the full licence texts', async ({ page, request }) => {
  await page.goto('/');
  await page.locator('.tb-footer a[href="/credits/"]').click();
  await page.waitForURL('**/credits/');
  const tables = page.locator('.tb-credits-table table');
  await expect(tables).toHaveCount(2);
  const software = await tables.nth(0).innerText();
  // Bundled into page code, copied into vendor/, and pulled in by page CSS (fonts).
  for (const name of ['react', 'pdf-lib', 'onnxruntime-web', 'pdfjs-dist', 'libheif-js', '@fontsource-variable/inter', '@fontsource/noto-sans']) {
    expect(software, name).toMatch(new RegExp(`(^|\\n)${name.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')}\\t`));
  }
  expect(software).not.toContain('@pshetye/tools');
  expect(software).not.toContain('astro\t'); // build-only tooling isn't listed
  const models = await tables.nth(1).innerText();
  expect(models).toMatch(/\d+ text recognition language packs/);
  expect(models).toContain('Apache-2.0');
  const txt = await (await request.get('/third-party-licenses.txt')).text();
  expect(txt).toContain('onnxruntime-web');
  expect(txt).toMatch(/Permission is hereby granted/); // MIT texts are included, not just names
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
  await openMenu(page);
  await page.locator('header').getByRole('link', { name: 'About' }).click();
  await expect(page.locator('h1')).toHaveText('About TinyBench');
  await expect(page.locator('footer a[href="/about/"]')).toHaveCount(1);
});

test('About page counts come from the registry (TOOL-146)', async ({ page }) => {
  await page.goto('/about/');
  await expect(page.locator('main')).toContainText(`grew to ${tools.length} tools`);
});

test('About page says TinyBench started as a test of the guide, and links to it (#14)', async ({ page }) => {
  await page.goto('/about/');
  await expect(page.getByTestId('guide')).toHaveAttribute('href', 'https://prathamesh.dev/2026/12/07/idea-to-app-store-with-an-ai-agent/');
  await expect(page.locator('main')).toContainText('began as a test');
});

test.describe("What's new (TOOL-155)", () => {
  test('page lists the entries newest first and is linked from home and footer', async ({ page }) => {
    const { entries } = await import('../src/data/whats-new');
    await page.goto('/');
    await expect(page.locator('footer a[href="/whats-new/"]')).toHaveCount(1);
    await expect(page.locator('footer a[href="/whats-new/feed.xml"]')).toHaveCount(1);
    await expect(page.locator('main a[href="/whats-new/feed.xml"]')).toHaveCount(1);
    await page.locator('main').getByRole('link', { name: 'All changes' }).click();
    await expect(page.locator('h1')).toHaveText("What's new");
    const titles = await page.locator('.tb-changes h2').allInnerTexts();
    expect(titles).toEqual(entries.map((e) => e.title));
    const dates = await page.locator('.tb-changes time').evaluateAll((ts) => ts.map((t) => Date.parse(t.getAttribute('datetime')!)));
    expect(dates).toEqual([...dates].sort((a, b) => b - a));
  });

  test('launch entry counts come from git and the registry', async ({ page }) => {
    const { launchTools } = await import('../src/lib/added');
    expect(launchTools.length, 'every launch tool has a git date').toBeGreaterThan(0);
    await page.goto('/whats-new/');
    await expect(page.locator('.tb-changes')).toContainText(`${launchTools.length} tools in`);
  });

  test('feed is a well-formed Atom feed, linked from every page head', async ({ page, request }) => {
    const { entries } = await import('../src/data/whats-new');
    await page.goto('/tools/merge-pdf/');
    await expect(page.locator('head link[rel="alternate"][type="application/atom+xml"]')).toHaveAttribute('href', '/whats-new/feed.xml');
    const res = await request.get('/whats-new/feed.xml');
    expect(res.status()).toBe(200);
    const xml = await res.text();
    const parsed = await page.evaluate((s) => {
      const d = new DOMParser().parseFromString(s, 'application/xml');
      if (d.querySelector('parsererror')) return null;
      const f = d.documentElement;
      const kids = (el: Element, n: string) => [...el.children].filter((c) => c.localName === n);
      return {
        ns: f.namespaceURI, root: f.localName,
        id: kids(f, 'id')[0]?.textContent, self: kids(f, 'link').find((l) => l.getAttribute('rel') === 'self')?.getAttribute('href'),
        author: kids(f, 'author').length, updated: kids(f, 'updated')[0]?.textContent,
        entries: kids(f, 'entry').map((e) => ({ id: kids(e, 'id')[0]?.textContent, title: kids(e, 'title')[0]?.textContent, updated: kids(e, 'updated')[0]?.textContent, link: kids(e, 'link')[0]?.getAttribute('href') })),
      };
    }, xml);
    expect(parsed, 'XML parses').not.toBeNull();
    expect(parsed!.ns).toBe('http://www.w3.org/2005/Atom');
    expect(parsed!.root).toBe('feed');
    expect(parsed!.self).toBe('https://tinybench.tools/whats-new/feed.xml');
    expect(parsed!.author).toBe(1);
    expect(Date.parse(parsed!.updated!)).toBe(Date.parse(entries[0].date));
    expect(parsed!.entries.map((e) => e.title)).toEqual(entries.map((e) => e.title));
    const ids = parsed!.entries.map((e) => e.id);
    expect(new Set(ids).size, 'entry ids are unique').toBe(ids.length);
    for (const e of parsed!.entries) {
      expect(e.link).toMatch(/^https:\/\/tinybench\.tools\//);
      expect(Number.isNaN(Date.parse(e.updated!))).toBe(false);
    }
  });

  test('"New" rule: after launch and within 30 days', async () => {
    const { isNew, LAUNCHED, NEW_DAYS } = await import('../src/lib/added');
    const launch = new Date(LAUNCHED);
    const day = 24 * 3600 * 1000;
    const added = new Date(launch.getTime() + 5 * day);
    expect(isNew(undefined, new Date())).toBe(false);
    expect(isNew(launch, new Date(launch.getTime() + day))).toBe(false); // launch tools are never new
    expect(isNew(added, new Date(added.getTime() + day))).toBe(true);
    expect(isNew(added, new Date(added.getTime() + (NEW_DAYS - 1) * day))).toBe(true);
    expect(isNew(added, new Date(added.getTime() + NEW_DAYS * day))).toBe(false);
  });

  test('"New" is only for the latest few', async () => {
    const { latest, newSlugs, LAUNCHED, NEW_MAX } = await import('../src/lib/added');
    const at = (day: number) => new Date(new Date(LAUNCHED).getTime() + day * 24 * 3600 * 1000);
    const slugs = Array.from({ length: 20 }, (_, i) => `t${i}`);
    expect(latest(new Map(slugs.map((s, i) => [s, at(i + 1)])), slugs, at(21))).toEqual(slugs.slice(-NEW_MAX).reverse());
    expect(newSlugs.length).toBeLessThanOrEqual(NEW_MAX);
  });

  test('"New" badges match the computed list on home, category and side panel', async ({ page }) => {
    const { newSlugs } = await import('../src/lib/added');
    await page.goto('/');
    await expect(page.locator('.tb-index .tb-new')).toHaveCount(newSlugs.length);
    for (const s of newSlugs) await expect(page.locator(`.tb-index a[href="/tools/${s}/"] .tb-new`)).toHaveCount(1);
    for (const c of liveCategories) {
      const inCat = tools.filter((t) => t.category === c.id && newSlugs.includes(t.slug)).length;
      await page.goto(`/category/${c.id}/`);
      await expect(page.locator('.tb-tool-list .tb-new'), c.id).toHaveCount(inCat);
      await expect(page.locator('.tb-side .tb-new'), c.id).toHaveCount(inCat);
    }
  });
});

test('the header leads to the phone apps, and the page says how to join the beta', async ({ page }) => {
  for (const path of ['/', '/tools/merge-pdf/']) {
    await page.goto(path);
    await expect(page.getByTestId('apps-link')).toHaveText(/Android app\s+iOS soon/);
  }
  await openMenu(page);
  await page.getByTestId('apps-link').click();
  await page.waitForURL('**/apps/');
  await expect(page.locator('#android ~ ol a').first()).toHaveAttribute('href', 'https://groups.google.com/g/prathamesh-app-testers');
  await expect(page.locator('#android ~ ol a').nth(1)).toHaveAttribute('href', 'https://play.google.com/apps/testing/tools.tinybench.android');
});
