import { devices } from '@playwright/test';
import { test, expect, openMenu } from './helpers';

// Install button (TOOL-144).
const btn = (page: import('@playwright/test').Page) => page.locator('.tb-menu [data-install]');

test('uses the browser install prompt when there is one, then hides', async ({ page }) => {
  await page.goto('/', { waitUntil: 'networkidle' });
  await openMenu(page);
  await expect(btn(page)).toBeVisible();
  await page.evaluate(() => {
    const e = new Event('beforeinstallprompt', { cancelable: true }) as any;
    e.prompt = () => ((window as any).__prompted = true);
    e.userChoice = Promise.resolve({ outcome: 'accepted' });
    window.dispatchEvent(e);
  });
  await btn(page).click();
  expect(await page.evaluate(() => (window as any).__prompted)).toBe(true);
  await openMenu(page);
  await expect(btn(page)).toBeHidden();
  await expect(page.locator('#tb-install')).not.toBeVisible();
});

test('without a prompt it shows steps in a dialog', async ({ page }) => {
  await page.goto('/tools/merge-pdf/', { waitUntil: 'networkidle' });
  await openMenu(page);
  await btn(page).click();
  const d = page.locator('#tb-install');
  await expect(d).toBeVisible();
  await expect(d.locator('ol li')).not.toHaveCount(0);
  await d.getByRole('button', { name: 'Close' }).click();
  await expect(d).not.toBeVisible();
});

test.describe('on an iPhone', () => {
  test.use({ userAgent: devices['iPhone 15'].userAgent, viewport: { width: 390, height: 844 } });
  test('steps say Add to Home Screen; from the menu', async ({ page }) => {
    await page.goto('/tools/merge-pdf/', { waitUntil: 'networkidle' });
    await openMenu(page);
    await expect(page.getByRole('button', { name: 'Install' })).toBeVisible();
    await page.getByRole('button', { name: 'Install' }).click();
    await expect(page.locator('#tb-install ol')).toContainText('Add to Home Screen');
  });
});

test('hidden when already running as an installed app', async ({ page }) => {
  await page.addInitScript(() => {
    const mm = window.matchMedia.bind(window);
    window.matchMedia = (q: string) => (q.includes('display-mode: standalone') ? ({ ...mm(q), matches: true, media: q } as MediaQueryList) : mm(q));
  });
  await page.goto('/', { waitUntil: 'networkidle' });
  await openMenu(page);
  await expect(page.locator('[data-install]')).toBeHidden();
});

test('manifest has what install needs', async ({ request }) => {
  const m = await (await request.get('/manifest.webmanifest')).json();
  expect(m.display).toBe('standalone');
  expect(m.icons.some((i: any) => i.sizes === '512x512')).toBe(true);
  for (const s of m.screenshots) expect((await request.get(s.src)).status()).toBe(200);
  expect(m.screenshots.map((s: any) => s.form_factor).sort()).toEqual(['narrow', 'wide']);
});
