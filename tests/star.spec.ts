// "Star" button (TOOL-161) and the "Request a tool" links (TOOL-149). It only appears once the repo is public: the build and these tests
// read PUBLIC_TB_REPO_PUBLIC. Run with it set to check the visible button:
//   PUBLIC_TB_REPO_PUBLIC=1 npm run build && PUBLIC_TB_REPO_PUBLIC=1 npx playwright test tests/star.spec.ts
import { test, expect, openTool, overflow } from './helpers';

const PUBLIC = process.env.PUBLIC_TB_REPO_PUBLIC === '1';
const URL = 'https://github.com/techeretic/TinyBench.Tools';
const REQUEST = `${URL}/discussions/new?category=ideas`;

test.describe('star button', () => {
  test.skip(!PUBLIC, 'repo not public yet');

  test('in the header and on tool pages: a plain link with a clear label', async ({ page }) => {
    for (const open of [() => page.goto('/'), () => openTool(page, 'word-counter')]) {
      await open();
      const star = page.locator('a[data-star]');
      await expect(star).toHaveCount(1);
      await expect(star).toHaveAttribute('href', URL);
      await expect(star).toHaveAttribute('target', '_blank');
      await expect(star).toHaveAccessibleName(/^Star (\S+ stars: )?TinyBench on GitHub, opens in a new tab$/);
      await expect(star).toContainText('Star');
    }
    await expect(page.locator(`.tb-footer a[href="${URL}"]`)).toHaveText('Source code');
  });

  test('phones: icon and count only, header doesn\'t overflow', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    for (const open of [() => page.goto('/'), () => openTool(page, 'word-counter')]) {
      await open();
      await expect(page.locator('a[data-star]')).toBeVisible();
      await expect(page.locator('a[data-star] .tb-star-label')).toHaveCSS('position', 'absolute');
      expect(await overflow(page)).toBeLessThanOrEqual(0);
    }
  });

  test('no request leaves for the star count: it is in the page', async ({ page }) => {
    const outside: string[] = [];
    page.on('request', (r) => { if (!r.url().startsWith('http://localhost')) outside.push(r.url()); });
    await page.goto('/', { waitUntil: 'networkidle' });
    expect(outside.filter((u) => u.includes('github'))).toEqual([]);
  });
});

test.describe('request a tool', () => {
  test.skip(!PUBLIC, 'repo not public yet');

  test('footer, About page and the search with no results link to the request form', async ({ page }) => {
    await page.goto('/about/');
    await expect(page.locator(`.tb-footer a[href="${REQUEST}"]`)).toHaveText('Request a tool');
    await expect(page.locator(`main a[href="${REQUEST}"]`)).toHaveText('request a tool');
    await expect(page.locator('main')).toContainText('free account');
    await page.keyboard.press('/');
    await page.locator('#tb-q').fill('zzzz no such tool');
    const link = page.locator('#tb-results [data-testid="request-tool"]');
    await expect(link).toHaveAttribute('href', REQUEST);
    await expect(page.locator('#tb-results')).toContainText('Nothing is sent from this site');
  });
});

test('before the repo is public: no star button and no source link', async ({ page }) => {
  test.skip(PUBLIC, 'repo is public');
  await page.goto('/');
  await expect(page.locator('a[data-star]')).toHaveCount(0);
  await expect(page.locator(`a[href="${URL}"]`)).toHaveCount(0);
  await expect(page.locator('[data-testid="request-tool"]')).toHaveCount(0);
  await openTool(page, 'word-counter');
  await expect(page.locator('a[data-star]')).toHaveCount(0);
});
