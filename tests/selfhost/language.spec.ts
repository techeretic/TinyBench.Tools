// The image for one language (#73): that language plus English, opening in that language.
// docker/check-language.sh starts the container and runs this:
//   docker/check-language.sh tinybench:es es
import { test, expect, waitForOfflineCopy, openMenu } from '../helpers';
import type { Page } from '@playwright/test';
import { LANGUAGES, prefixOf } from '../../packages/tools/src/i18n/languages.js';

const slug = process.env.TB_IMAGE_LANGUAGE;
test.skip(!process.env.TB_BASE_URL || !slug, 'needs TB_BASE_URL and TB_IMAGE_LANGUAGE pointing at a running language image');

const own = LANGUAGES.find((l) => prefixOf(l.code) === `/${slug}`)!;
const others = LANGUAGES.filter((l) => l !== own && l.code !== 'en');
const home = `/${slug}/`;
const lang = (page: Page) => page.locator('html');
const pick = async (page: Page, code: string) => {
  await openMenu(page);
  await page.locator('.tb-lang summary').click();
  await page.locator(`.tb-lang [data-lang-choice="${code}"]`).click();
};
const path = (page: Page) => new URL(page.url()).pathname;

test('opens in its language; English is in the picker, and going back works', async ({ page }) => {
  await page.goto('/about/');
  await page.goto('/');
  await expect(page).toHaveURL(home);
  await expect(lang(page)).toHaveAttribute('lang', own.code);

  await pick(page, 'en');
  await expect(page).toHaveURL('/');
  await expect(lang(page)).toHaveAttribute('lang', 'en');
  await expect(page.locator('h1')).toBeVisible();
  await page.reload();
  expect(path(page)).toBe('/');
  await page.goBack();
  await expect(page).toHaveURL(home);
  // The start page doesn't trap the back button.
  await page.goBack();
  await expect(page).toHaveURL('/about/');

  // The choice is kept, in both directions.
  await page.goto('/');
  await expect(lang(page)).toHaveAttribute('lang', 'en');
  await pick(page, own.code);
  await expect(page).toHaveURL(home);
  await page.goto('/');
  await expect(page).toHaveURL(home);
});

test('from an English page, the name in the header opens the English home page', async ({ page }) => {
  await page.goto('/about/');
  await page.locator('header .tb-wordmark').click();
  await expect(page).toHaveURL('/');
  await expect(lang(page)).toHaveAttribute('lang', 'en');
  await expect(page.locator('h1')).toBeVisible();
});

test('every page of both languages is there, and none offers another language', async ({ request }) => {
  const sitemap = await (await request.get('/sitemap-0.xml')).text();
  const pages = [...sitemap.matchAll(/<loc>https:\/\/[^/]+([^<]*)<\/loc>/g)].map((m) => m[1]);
  expect(pages.filter((p) => p.startsWith(home)).length).toBeGreaterThan(100);
  expect(pages.filter((p) => !p.startsWith(home)).length).toBeGreaterThan(100);
  const offers = new RegExp(others.map((l) => `hreflang="${l.code}"|data-lang-choice="${l.code}"|data-offer="${l.code}"|[="]${prefixOf(l.code)}/|\\w${prefixOf(l.code)}/`).join('|'));
  expect(offers.exec(sitemap)?.[0]).toBeUndefined();
  for (const p of [...pages, '/settings/', `${home}settings/`]) {
    const res = await request.get(p);
    expect(res.status(), p).toBe(200);
    const html = await res.text();
    expect(html, p).toContain(`<html lang="${p.startsWith(home) ? own.code : 'en'}"`);
    expect(offers.exec(html)?.[0], p).toBeUndefined();
  }
  for (const l of others) expect((await request.get(`${prefixOf(l.code)}/`)).status(), l.code).toBe(404);
});

test('Settings lists two languages, and missing pages are in the language of their address', async ({ page, errors }) => {
  await page.goto(`${home}settings/`);
  await expect(page.locator('.tb-lang-list a')).toHaveText(['English', own.name]);
  await expect(page.locator('.tb-lang a')).toHaveText(['English', own.name]);
  await page.goto(`${home}nothing-here/`);
  await expect(lang(page)).toHaveAttribute('lang', own.code);
  await expect(page.locator('main h1:visible')).toHaveCount(1);
  await expect(page.locator('.tb-lang a')).toHaveText(['English', own.name]);
  await page.locator('main .tb-arrow-link:visible').click();
  await expect(page).toHaveURL(home);
  await page.goto(`${prefixOf(others[0].code)}/`);
  await expect(page.locator('main h1:visible')).toHaveText('Nothing on this bench.');
  errors.length = 0; // the 404s
});

test('search and a tool work in the language', async ({ page }) => {
  const outside: string[] = [];
  page.on('request', (r) => { if (/^https?:/.test(r.url()) && new URL(r.url()).origin !== new URL(process.env.TB_BASE_URL!).origin) outside.push(r.url()); });
  await page.goto('/', { waitUntil: 'networkidle' });
  await expect(page).toHaveURL(home);
  await page.keyboard.press('/');
  await page.getByRole('combobox').fill('base64');
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(`${home}tools/base64/`);
  await page.locator('.tool-root textarea').first().fill('offline');
  await expect(page.locator('.tool-root textarea').nth(1)).toHaveValue('b2ZmbGluZQ==');
  await page.waitForLoadState('networkidle');
  expect(outside, 'requests to other sites').toEqual([]);
});

test('offline and as an installed app, it still opens in its language, after a visit to an English page only', async ({ page, context, request }) => {
  const missing: string[] = [];
  page.on('response', (r) => { if (r.status() >= 400) missing.push(r.url()); });
  context.on('response', (r) => { if (r.status() >= 400) missing.push(r.url()); });
  await page.goto('/tools/base64/', { waitUntil: 'networkidle' });
  await waitForOfflineCopy(page);
  expect(missing, 'the offline copy asks only for what is there').toEqual([]);
  const saved = await page.evaluate(async () => (await Promise.all((await caches.keys()).map(async (k) => (await (await caches.open(k)).keys()).map((r) => new URL(r.url).pathname)))).flat());
  expect(saved).toContain(home);
  expect(saved.filter((f) => others.some((l) => f.startsWith(`${prefixOf(l.code)}/`) || f.includes(`/i18n${prefixOf(l.code).replace('/', '.')}.`)))).toEqual([]);

  const starts = await Promise.all(['/manifest.webmanifest', `${home}manifest.webmanifest`].map(async (m) => (await (await request.get(m)).json()).start_url as string));
  await context.setOffline(true);
  for (const start of ['/', ...starts]) {
    await page.goto('about:blank');
    await page.goto(start);
    await page.waitForURL((u) => u.pathname === home);
    await expect(lang(page)).toHaveAttribute('lang', own.code);
  }
  await page.goto(`${home}tools/base64/`);
  await page.locator('.tool-root textarea').first().fill('offline');
  await expect(page.locator('.tool-root textarea').nth(1)).toHaveValue('b2ZmbGluZQ==');
  await page.goto(home);
  await pick(page, 'en');
  await expect(page).toHaveURL('/');
  await expect(lang(page)).toHaveAttribute('lang', 'en');
  await context.setOffline(false);
});

test.describe('a browser in a language this image lacks', () => {
  test.use({ locale: others.find((l) => l.live)?.code ?? 'en' });
  test('is offered nothing that is missing', async ({ page }) => {
    await page.goto('/about/', { waitUntil: 'networkidle' });
    await expect(page.locator('.tb-offer:visible')).toHaveCount(0);
  });
});
