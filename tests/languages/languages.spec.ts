// The whole site in the test language (#62): npm run test:languages builds dist-langs/ with it on.
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import AxeBuilder from '@axe-core/playwright';
import { LANGUAGES } from '@pshetye/tools/i18n/languages.js';
import { tools } from '@pshetye/tools/registry';
import scripts from '../../src/i18n/en/scripts';
import manifest from '../../src/i18n/en/manifest';
import { preferred } from '../../src/lib/lang-match';
import { test, expect, openMenu, openTool, overflow } from '../helpers';

const DIST = 'dist-langs';
/** The languages in this build besides English, in the picker's order. */
const OTHERS = LANGUAGES.filter((l) => l.code !== 'en' && existsSync(`${DIST}/${l.code.toLowerCase()}/index.html`));
const inOther = new RegExp(`^/?(${OTHERS.map((l) => l.code.toLowerCase()).join('|')})/`);
const pages = () => (readdirSync(`${DIST}/en-xa`, { recursive: true }) as string[]).filter((f) => f.endsWith('index.html')).map((f) => `/${f.replace(/index\.html$/, '')}`);

// One tool is left in English on purpose (UNTRANSLATED in src/lib/languages.ts).
const left = tools.find((t) => t.slug === 'video-to-gif')!;
const LEFT = `/tools/${left.slug}/`;
// Text that is the same in every language.
const same = new Set([left.name, left.summary, 'TinyBench', 'Tools', ...LANGUAGES.map((l) => l.name), '⌘K', 'esc', 'TinyBench.Tools', ', and', 'and' /* Intl's own list wording */]);

/** The 10 tools whose own text is translated too (tests/top10). */
const TOP10 = [...new Set([...readFileSync('tests/top10/top10.spec.ts', 'utf8').matchAll(/test\(['`]([a-z0-9-]+):/g)].map((m) => m[1]))];

test.describe('built pages', () => {
  test('every English page has a version, except the phone apps\' pages, Credits and What\'s new', () => {
    const en = (readdirSync(DIST, { recursive: true }) as string[]).filter((f) => f.endsWith('index.html') && !/^(en-xa|og)\//.test(f) && !inOther.test(f)).map((f) => `/${f.replace(/index\.html$/, '')}`);
    expect(en.filter((p) => !pages().includes(p)).sort()).toEqual(['/apps/', '/credits/', ...readdirSync('src/app-privacy').map((f) => `/privacy/${f.replace('.md', '')}/`), LEFT, '/whats-new/'].sort());
  });

  test('language, search engine links, and no link that drops back to English', async ({ page }) => {
    test.setTimeout(240_000);
    const problems: string[] = [];
    for (const path of pages()) {
      const html = readFileSync(`${DIST}/en-xa${path}index.html`, 'utf8');
      const own = OTHERS.map((l) => l.code).filter((c) => existsSync(`${DIST}/${c.toLowerCase()}${path}index.html`));
      const found = await page.evaluate(({ html, path, same, LEFT, own, others }) => {
        const out: string[] = [];
        const doc = new DOMParser().parseFromString(html, 'text/html');
        const want = (what: string, got: unknown, exp: unknown) => { if (got !== exp) out.push(`${what}: ${got}, not ${exp}`); };
        want('lang', doc.documentElement.lang, 'en-XA');
        want('canonical', doc.querySelector('link[rel=canonical]')?.getAttribute('href'), `https://tinybench.tools/en-xa${path}`);
        const alternates = [...doc.querySelectorAll('link[rel=alternate][hreflang]')].map((l) => `${l.getAttribute('hreflang')} ${l.getAttribute('href')}`).join('; ');
        want('alternates', alternates, doc.querySelector('meta[name=robots]') ? '' : [`en https://tinybench.tools${path}`, ...own.map((c) => `${c} https://tinybench.tools/${c.toLowerCase()}${path}`), `en-XA https://tinybench.tools/en-xa${path}`, `x-default https://tinybench.tools${path}`].join('; '));
        for (const a of doc.querySelectorAll('a[href^="/"]')) {
          const href = a.getAttribute('href')!;
          if (href.startsWith('/en-xa/')) continue;
          if (a.hasAttribute('data-lang-choice') && others.some((c) => href.startsWith(`/${c.toLowerCase()}/`))) continue;
          const marked = a.getAttribute('hreflang')?.toLowerCase() === 'en';
          if (!marked || !(a.hasAttribute('data-lang-choice') || /^\/(apps|credits|whats-new)\//.test(href) || href === LEFT || (path === '/privacy/' && href === '/privacy/'))) out.push(`link to English: ${href}`);
        }
        // Text left in plain English: the test language puts an accent in nearly every word.
        const plain = (s: string) => !/~\]\s*$/.test(s) && /[a-z]{2}/i.test(s) && !/[^\x00-\x7f‘-”…·→⌘—–]/.test(s) && !same.includes(s.trim());
        doc.querySelectorAll(['script, style, code, pre, [lang="en"], head, .kbd', ...others.map((c) => `[lang="${c}"]`)].join(', ')).forEach((el) => el.remove());
        const walk = doc.createTreeWalker(doc.body, NodeFilter.SHOW_TEXT);
        while (walk.nextNode()) { const s = walk.currentNode.textContent!; if (plain(s)) out.push(`plain English: ${s.trim().slice(0, 80)}`); }
        for (const el of doc.body.querySelectorAll('[aria-label], [title], [placeholder]')) for (const n of ['aria-label', 'title', 'placeholder']) { const s = el.getAttribute(n); if (s && plain(s)) out.push(`plain English ${n}: ${s}`); }
        if (plain(doc.title)) out.push(`plain English title: ${doc.title}`);
        return out;
      }, { html, path, same: [...same], LEFT, own, others: OTHERS.map((l) => l.code) });
      problems.push(...found.map((p) => `${path} ${p}`));
    }
    expect([...new Set(problems)]).toEqual([]);
  });

  test('English pages link to the other version, and carry no other language\'s text', () => {
    const html = readFileSync(`${DIST}/tools/merge-pdf/index.html`, 'utf8');
    expect(html).toContain('<html lang="en">');
    expect(html).toContain('hreflang="en-XA" href="https://tinybench.tools/en-xa/tools/merge-pdf/"');
    expect(html).not.toContain('id="tb-page"');
  });

  test('translated pages say AI translated them, and where to report a mistake', () => {
    const own = readFileSync(`${DIST}/en-xa/tools/merge-pdf/index.html`, 'utf8');
    expect(own).toContain('data-testid="by-ai"');
    expect(own).toContain(`template=translation-mistake.yml&amp;page=${encodeURIComponent('https://tinybench.tools/en-xa/tools/merge-pdf/')}`);
    expect(existsSync('.github/ISSUE_TEMPLATE/translation-mistake.yml')).toBe(true);
    expect(readFileSync(`${DIST}/tools/merge-pdf/index.html`, 'utf8')).not.toContain('by-ai');
  });

  test('sitemap lists each version with the others', () => {
    const xml = readFileSync(`${DIST}/sitemap-0.xml`, 'utf8');
    const entry = (url: string) => xml.split('<url>').find((u) => u.includes(`<loc>${url}</loc>`))!;
    for (const url of ['https://tinybench.tools/about/', 'https://tinybench.tools/en-xa/about/']) {
      expect(entry(url)).toContain('hreflang="en" href="https://tinybench.tools/about/"');
      expect(entry(url)).toContain('hreflang="en-XA" href="https://tinybench.tools/en-xa/about/"');
      expect(entry(url)).toContain('hreflang="x-default" href="https://tinybench.tools/about/"');
    }
    expect(entry('https://tinybench.tools/credits/')).not.toContain('hreflang');
  });

  test('every hreflang link leads to a page that links back', () => {
    const files = (readdirSync(DIST, { recursive: true }) as string[]).filter((f) => /(^|\/)index\.html$/.test(f));
    const links = new Map(files.map((f) => {
      const html = readFileSync(`${DIST}/${f}`, 'utf8');
      const own = `https://tinybench.tools/${f.replace(/index\.html$/, '')}`;
      return [own, [...html.matchAll(/<link rel="alternate" hreflang="([^"]+)" href="([^"]+)"/g)].map((m) => m[2])];
    }));
    const wrong = [...links].flatMap(([from, to]) => to.filter((u) => !links.get(u)?.includes(from)).map((u) => `${from} -> ${u}`));
    expect([...links.values()].filter((l) => l.length).length).toBeGreaterThan(200);
    expect(wrong).toEqual([]);
  });

  test('the installed app has its own start page and stays one app', () => {
    const own = JSON.parse(readFileSync(`${DIST}/en-xa/manifest.webmanifest`, 'utf8'));
    const en = JSON.parse(readFileSync('public/manifest.webmanifest', 'utf8'));
    expect(own).toMatchObject({ lang: 'en-XA', start_url: '/en-xa/?source=pwa', id: en.id, scope: en.scope });
    expect(existsSync(`${DIST}${new URL(own.start_url, 'http://x').pathname}index.html`)).toBe(true);
    expect([en.description, ...en.screenshots.map((s: { label: string }) => s.label)]).toEqual([manifest.description, manifest.wide, manifest.narrow]);
  });

  test('the scripts in public/ hold the same English as their message file', () => {
    const js = readFileSync('public/install.js', 'utf8') + readFileSync('public/upload-meter.js', 'utf8');
    const used = Object.fromEntries([...js.matchAll(/\bs\('(\w+)', '((?:[^'\\]|\\.)*)'\)/g)].map((m) => [m[1], m[2].replace(/\\'/g, '\'')]));
    expect(used).toEqual(scripts);
  });

  test('matching by language and script', () => {
    const codes = ['en', 'es', 'pt-BR', 'hi', 'mr', 'zh-Hans', 'ko'];
    expect(preferred(['es-MX', 'en'], codes)).toBe('es');
    expect(preferred(['pt-PT'], codes)).toBe('pt-BR');
    expect(preferred(['zh-CN'], codes)).toBe('zh-Hans');
    expect(preferred(['zh-TW'], codes)).toBeUndefined();
    expect(preferred(['mr-IN', 'hi-IN'], codes)).toBe('mr');
    expect(preferred(['ko-KR'], codes)).toBe('ko');
    expect(preferred(['zh-TW', 'en-GB'], codes)).toBe('en');
    expect(preferred(['ja', '*'], codes)).toBeUndefined();
  });
});

const picker = (page: import('@playwright/test').Page) => page.locator('.tb-lang');
const savedLanguage = (page: import('@playwright/test').Page) => page.evaluate(() => localStorage.getItem('tb-lang'));

test.describe('picker', () => {
  test('by keyboard: opens the same page in the other language, and remembers it', async ({ page }) => {
    await page.goto('/tools/merge-pdf/', { waitUntil: 'networkidle' });
    await openMenu(page);
    const summary = picker(page).locator('summary');
    await expect(summary).toHaveText('Language: English');
    await summary.focus();
    await page.keyboard.press('Enter');
    const own = picker(page).getByRole('link', { name: 'English' });
    await expect(own).toHaveAttribute('aria-current', 'true');
    await page.keyboard.press('Escape');
    await expect(own).toBeHidden();
    await expect(summary).toBeFocused();
    await page.keyboard.press('Enter');
    for (let i = await page.locator('a[data-lang-choice]:visible').count(); i > 0; i--) await page.keyboard.press('Tab'); // the test language is last
    await page.keyboard.press('Enter');
    await page.waitForURL('**/en-xa/tools/merge-pdf/');
    expect(await savedLanguage(page)).toBe('en-XA');
    await expect(picker(page).getByRole('link', { name: 'English', includeHidden: true })).toHaveAttribute('href', '/tools/merge-pdf/');
  });

  test('closes on a click elsewhere', async ({ page }) => {
    await page.goto('/', { waitUntil: 'networkidle' });
    await openMenu(page);
    await picker(page).locator('summary').click();
    await expect(picker(page).locator('ul')).toBeVisible();
    await page.locator('h1').click({ position: { x: 5, y: 5 } }); // the open list can cover its middle
    await expect(picker(page).locator('ul')).toBeHidden();
  });

  test('in Settings too', async ({ page }) => {
    await page.goto('/en-xa/settings/', { waitUntil: 'networkidle' });
    const list = page.locator('.tb-lang-list');
    await expect(list.locator('[aria-current]')).toHaveText('Tést');
    await list.getByRole('link', { name: 'English' }).click();
    await page.waitForURL(/\/settings\/$/);
    expect(new URL(page.url()).pathname).toBe('/settings/');
    expect(await savedLanguage(page)).toBe('en');
  });

  test('no accessibility problems, open', async ({ page }) => {
    for (const path of ['/en-xa/', '/en-xa/tools/merge-pdf/']) {
      await page.goto(path, { waitUntil: 'networkidle' });
      await openMenu(page);
      await picker(page).locator('summary').click();
      const { violations } = await new AxeBuilder({ page }).exclude('.tb-wordmark') /* its label has the name in accents here */.withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
      expect(violations.map((v) => `${path} ${v.id}: ${v.nodes.map((n) => n.target).join(', ')}`)).toEqual([]);
    }
  });
});

test.describe('offer', () => {
  const offer = (page: import('@playwright/test').Page) => page.locator('.tb-offer:not([hidden])');

  test('not shown when the page is in the browser\'s language', async ({ page }) => {
    await page.goto('/', { waitUntil: 'networkidle' });
    await expect(offer(page)).toHaveCount(0);
  });

  test('offered in the other language, and dismissing is remembered', async ({ page }) => {
    await page.goto('/', { waitUntil: 'networkidle' });
    await page.evaluate(() => localStorage.setItem('tb-lang', 'en'));
    await page.goto('/en-xa/about/', { waitUntil: 'networkidle' });
    await expect(offer(page)).toHaveAttribute('lang', 'en');
    await expect(offer(page)).toContainText('This page is also available in English.');
    expect(new URL(page.url()).pathname).toBe('/en-xa/about/'); // never a redirect
    await offer(page).getByRole('button', { name: 'Not now' }).click();
    await expect(offer(page)).toHaveCount(0);
    await page.goto('/en-xa/privacy/', { waitUntil: 'networkidle' });
    await expect(offer(page)).toHaveCount(0);
  });
});

test.describe('in the browser', () => {
  test('favorites are shared, and the side panel keeps the language', async ({ page }) => {
    await openTool(page, 'merge-pdf');
    await page.getByRole('button', { name: 'Favorite' }).click();
    await page.goto('/en-xa/category/images/', { waitUntil: 'networkidle' });
    const mine = page.locator('.tb-side-mine').first();
    await expect(mine).toContainText('Mérgé PDF');
    await expect(mine).toHaveAttribute('href', '/en-xa/tools/merge-pdf/');
    await page.goto('/en-xa/', { waitUntil: 'networkidle' });
    await expect(page.locator('.tb-bench a').first()).toHaveAttribute('href', '/en-xa/tools/merge-pdf/');
    await expect(page.locator('.tb-bench h3').first()).toHaveText(/^\[Fávó/);
  });

  test('search', async ({ page }) => {
    await page.goto('/en-xa/', { waitUntil: 'networkidle' });
    await page.keyboard.press('/');
    await page.locator('#tb-q').fill('merge');
    await expect(page.locator('.tb-palette')).toHaveAttribute('aria-label', /^\[Séárçh/);
    await page.keyboard.press('Enter');
    await page.waitForURL('**/en-xa/tools/merge-pdf/');
  });

  test('search says which tools are in English, and goes there', async ({ page }) => {
    await page.goto('/en-xa/', { waitUntil: 'networkidle' });
    await page.keyboard.press('/');
    await page.locator('#tb-q').fill('screen recording to gif'); // a search word of its own
    const hit = page.locator('.tb-palette-item').first();
    await expect(hit.locator('b')).toHaveText(/^Video to GIF \[\(íñ Éñglísh\)/);
    await hit.click();
    await page.waitForURL((u) => u.pathname === LEFT);
    // The picker there can't offer the same page, so it goes to the language's home page.
    await expect(picker(page).locator('[data-lang-choice="en-XA"]')).toHaveAttribute('href', '/en-xa/');
  });

  test('Enter that picks a word in an input method doesn\'t open a tool', async ({ page }) => {
    await page.goto('/en-xa/', { waitUntil: 'networkidle' });
    await page.keyboard.press('/');
    await page.locator('#tb-q').fill('merge');
    await page.locator('#tb-q').dispatchEvent('keydown', { key: 'Enter', isComposing: true, bubbles: true });
    await page.waitForTimeout(300);
    expect(new URL(page.url()).pathname).toBe('/en-xa/');
  });

  test('a dropped file opens in the same language', async ({ page }) => {
    await page.goto('/en-xa/', { waitUntil: 'networkidle' });
    await page.locator('.tb-drop input[type=file]').setInputFiles('tests/fixtures/alpha.pdf');
    await expect(page.locator('.tb-drop-hit p').first()).toHaveText(/^\[alpha\.pdf ís á PDF/);
    await page.locator('.tb-drop-tool').first().click();
    await page.waitForURL('**/en-xa/tools/compress-pdf/');
    await expect(page.locator('.tool-root')).toContainText('alpha.pdf');
  });

  test('light and dark, install steps and the upload counter', async ({ page }) => {
    await page.goto('/en-xa/tools/json-formatter/', { waitUntil: 'networkidle' });
    const scheme = page.locator('[data-scheme-toggle]');
    await openMenu(page);
    await scheme.click();
    await expect(scheme).toHaveAttribute('aria-label', /^\[Swítçh tó líght/);
    await expect(page.locator('[data-tb-meter] [data-tb-sent]')).toHaveText(/^\[0 býtés/);
    await openMenu(page);
    await page.locator('[data-install]').first().click();
    await expect(page.locator('#tb-install li').first()).toHaveText(/^\[Ópéñ/);
  });

  test('Settings has no plain English of its own', async ({ page }) => {
    await page.goto('/en-xa/settings/', { waitUntil: 'networkidle' });
    const headings = await page.locator('.tb-settings h2').allTextContents();
    expect(headings.length).toBe(9);
    expect(headings.filter((h) => !/^\[.*~\]$/.test(h))).toEqual([]);
    const buttons = await page.locator('.tb-settings button').allTextContents();
    expect(buttons.filter((b) => !/^\[.*~\]$/.test(b))).toEqual([]);
  });
});

test.describe('404', () => {
  test('picks its language from the address', async ({ page, errors }) => {
    await page.goto('/en-xa/nope/', { waitUntil: 'networkidle' });
    await expect(page.locator('html')).toHaveAttribute('lang', 'en-XA');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(/^\[Ñóthíñg/);
    await expect(page.locator('main a:visible')).toHaveAttribute('href', '/en-xa/');
    // The header, footer, search and install steps too, and their links stay in the language.
    for (const part of ['.tb-header', '.tb-footer', '.skip-link']) {
      const left = await page.locator(part).evaluate((root, same) => {
        const out: string[] = [];
        const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
        while (walk.nextNode()) if (!walk.currentNode.parentElement!.closest('[data-lang-choice], .tb-wordmark, .kbd, .tb-lang-label, .tb-star-count, script, style')) out.push(walk.currentNode.textContent!.trim());
        for (const el of [root, ...root.querySelectorAll('[aria-label], [title]')]) for (const a of ['aria-label', 'title']) out.push(el.getAttribute(a) ?? '');
        return out.filter((s) => /[a-z]{2}/i.test(s) && !/~\]:?$/.test(s) && !same.includes(s));
      }, [...same]);
      expect(left, part).toEqual([]);
    }
    expect(await page.locator('.tb-header a[href^="/"]:not([data-lang-choice]), .tb-footer a[href^="/"]').evaluateAll((all) => all.map((a) => a.getAttribute('href')!).filter((h) => !h.startsWith('/en-xa/') && !/^\/(apps|credits|whats-new)\//.test(h)))).toEqual([]);
    await expect(picker(page).locator('[aria-current]')).toHaveAttribute('data-lang-choice', 'en-XA');
    await page.keyboard.press('/');
    await expect(page.locator('.tb-palette')).toHaveAttribute('aria-label', /^\[Séárçh/);
    await page.locator('#tb-q').fill('zzzz');
    await expect(page.locator('.tb-palette [data-testid=request-tool] + small')).toHaveText(/^\[Ópéñs GítHúb/);
    await page.keyboard.press('Escape');
    await openMenu(page);
    await page.locator('[data-install]').first().click();
    await expect(page.locator('#tb-install h2')).toHaveText(/^\[Íñstáll/);
    await expect(page.locator('#tb-install li').first()).toHaveText(/^\[Ópéñ/);
    expect(errors.filter((e) => /PAGEERROR/.test(e)), 'the page drew the same text as the server').toEqual([]);
    await page.goto('/nope/', { waitUntil: 'networkidle' });
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Nothing on this bench.');
    await expect(page.locator('.tb-header')).toContainText('Settings');
    errors.length = 0; // the 404 responses themselves
  });

  test('links to the English page when there is one', async ({ page, errors }) => {
    await page.goto(`/en-xa${LEFT}`, { waitUntil: 'networkidle' });
    await expect(page.locator('main a:visible').first()).toHaveAttribute('href', LEFT);
    errors.length = 0;
  });
});

const KINDS = ['/', '/category/ai/', '/tools/merge-pdf/', '/flows/', '/flows/image-flows/', '/settings/', '/privacy/', '/about/', '/self-host/'];
for (const scheme of ['light', 'dark'] as const) {
  test(`contrast and accessibility with longer text: ${scheme}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' });
    await page.setViewportSize({ width: 412, height: 900 });
    const found: string[] = [];
    for (const path of KINDS) {
      await page.goto(`/en-xa${path}`, { waitUntil: 'networkidle' });
      const { violations } = await new AxeBuilder({ page }).exclude('.tb-wordmark').withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
      found.push(...violations.map((v) => `${path} ${v.id}: ${v.nodes.map((n) => n.target).join(', ')}`));
    }
    expect(found).toEqual([]);
  });
}

// Tool pages reserve a tool's height while its code loads (src/data/tool-heights.json, measured in
// English). Longer text must not push the rest of the page down much once the tool is there.
for (const width of [412, 1350]) {
  test(`tool pages don't jump with longer text, ${width} px wide`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.addInitScript(() => {
      (window as any).shift = 0;
      new PerformanceObserver((l) => { for (const e of l.getEntries() as any[]) if (!e.hadRecentInput) (window as any).shift += e.value; }).observe({ type: 'layout-shift', buffered: true });
    });
    const shifts: Record<string, number> = {};
    for (const slug of TOP10) {
      await page.goto(`/en-xa/tools/${slug}/`, { waitUntil: 'networkidle' });
      await expect(page.locator('.tool-root button, .tool-root input').first()).toBeAttached();
      await expect(page.locator('.tool-root')).toContainText('~'); // the tool itself is in the test language
      await page.waitForTimeout(300);
      shifts[slug] = await page.evaluate(() => (window as any).shift);
    }
    expect(Object.entries(shifts).filter(([, v]) => v > 0.1)).toEqual([]); // 0.1 is the limit for a good page
  });
}

for (const path of KINDS) {
  test(`fits a phone: ${path}`, async ({ page }) => {
    await page.setViewportSize({ width: 412, height: 900 });
    await page.goto(`/en-xa${path}`, { waitUntil: 'networkidle' });
    expect(await overflow(page)).toBeLessThanOrEqual(0);
    await openMenu(page);
    await picker(page).locator('summary').click();
    const box = (await picker(page).locator('ul').boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(412);
  });
}
