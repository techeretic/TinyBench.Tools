// The two home pages of self-hosted copies. TB_HOME=workbench when the container is the -workbench image.
import { tools } from '@pshetye/tools/registry';
import { test, expect, openMenu, openTool, overflow } from '../helpers';

test.skip(!process.env.TB_BASE_URL || !!process.env.TB_IMAGE_LANGUAGE, 'needs TB_BASE_URL pointing at a running container');
const WORKBENCH = process.env.TB_HOME === 'workbench';

test('no image downloads and no call to self-host, in either look', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByTestId('docker-downloads')).toHaveCount(0);
  await expect(page.getByTestId('selfhost-link')).toHaveCount(0);
  await expect(page.locator('footer a[href="/self-host/"]')).toHaveCount(1);
  for (const t of tools) await expect(page.locator(`.tb-index a[href="/tools/${t.slug}/"]`)).toHaveCount(1);
});

test('the default image keeps its look', async ({ page }) => {
  test.skip(WORKBENCH);
  await page.goto('/');
  await expect(page.locator('h1')).toHaveText('The toolbox you actually own.');
  await expect(page.locator('.tb-menu')).toHaveCount(0);
  await expect(page.locator('.tb-header').getByRole('link', { name: 'Settings' })).toBeVisible();
});

test.describe('workbench', () => {
  test.skip(!WORKBENCH);

  test('opens on the tools: good first ones, then favorites and recent', async ({ page }) => {
    await page.goto('/', { waitUntil: 'networkidle' });
    await expect(page.locator('.tb-side')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Good first tools' })).toBeVisible();
    await openTool(page, 'word-counter');
    await openTool(page, 'merge-pdf');
    await page.getByRole('button', { name: 'Favorite' }).click();
    await page.goto('/', { waitUntil: 'networkidle' });
    await expect(page.getByRole('heading', { name: 'Good first tools' })).toHaveCount(0);
    await expect(page.locator('.tb-bench-list', { hasText: 'Favorites' }).getByRole('link')).toHaveText(['Merge PDF']);
    await expect(page.locator('.tb-bench-list', { hasText: 'Recent' }).getByRole('link')).toHaveText(['Word Counter']);
  });

  test('checks the copy until it is closed', async ({ page }) => {
    await page.goto('/', { waitUntil: 'networkidle' });
    const box = page.getByTestId('check-copy');
    await expect(box).toContainText('On. Every tool can run.'); // localhost counts as secure
    await expect(box).toContainText('Not included.');
    await expect(box).toContainText(/Version\d+\.\d+\.\d+/);
    await box.getByRole('button', { name: 'Hide this' }).click();
    await expect(box).toHaveCount(0);
    await page.reload({ waitUntil: 'networkidle' });
    await expect(page.locator('.tb-bench-list').first()).toBeVisible();
    await expect(box).toHaveCount(0);
  });

  test('without HTTPS it says what is missing', async ({ page }) => {
    await page.addInitScript(() => Object.defineProperty(window, 'isSecureContext', { value: false }));
    await page.goto('/', { waitUntil: 'networkidle' });
    await expect(page.getByTestId('check-copy').getByRole('link', { name: 'How to turn it on' })).toHaveAttribute('href', '/self-host/#https');
  });

  test('on a phone: fits, and the menu has the rest', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/', { waitUntil: 'networkidle' });
    expect(await overflow(page)).toBeLessThanOrEqual(0);
    await expect((await openMenu(page)).getByRole('link', { name: 'Settings' })).toBeVisible();
  });
});
