import AxeBuilder from '@axe-core/playwright';
import { tools } from '@pshetye/tools/registry';
import { test, expect, openTool, selected } from './helpers';

// Launch checklist (TOOL-95): accessibility on every kind of page in both schemes, and offline use.
const PAGES = ['/', '/privacy/', '/settings/', '/self-host/', '/category/pdf/', '/tools/merge-pdf/', '/tools/json-formatter/', '/tools/image-compressor/', '/tools/password-generator/', '/nope/'];

for (const scheme of ['light', 'dark']) {
  for (const path of PAGES) {
    test(`accessibility (WCAG 2.1 AA): ${path} ${scheme}`, async ({ page, errors }) => {
      await page.addInitScript((s) => localStorage.setItem('tb-scheme', s), scheme);
      await page.goto(path, { waitUntil: 'networkidle' });
      if (path === '/nope/') errors.length = 0;
      await page.waitForFunction(() => !document.querySelector('.tool-loading'));
      const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
      expect(violations.map((v) => `${v.id}: ${v.nodes.slice(0, 3).map((n) => n.target.join(' ')).join(' | ')}`)).toEqual([]);
    });
  }
}

test('accessibility: every tool page in light mode', async ({ page }) => {
  test.setTimeout(300_000);
  const fails: string[] = [];
  for (const t of selected(tools)) {
    await openTool(page, t.slug);
    const { violations } = await new AxeBuilder({ page }).include('main').withTags(['wcag2a', 'wcag2aa']).analyze();
    for (const v of violations) fails.push(`${t.slug} ${v.id}: ${v.nodes.slice(0, 2).map((n) => n.target.join(' ')).join(' | ')}`);
  }
  expect(fails).toEqual([]);
});

test('offline: after one visit, home and tool pages load with no network', async ({ page, context }) => {
  await page.goto('/', { waitUntil: 'networkidle' });
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  // Let the worker finish caching (core install + background warm).
  await page.waitForFunction(async () => {
    const reg = await navigator.serviceWorker.getRegistration();
    return new Promise<boolean>((res) => {
      const on = (e: MessageEvent) => { if (e.data?.type === 'tb:offline') { navigator.serviceWorker.removeEventListener('message', on); res(e.data.have === e.data.total); } };
      navigator.serviceWorker.addEventListener('message', on);
      reg?.active?.postMessage('status');
      setTimeout(() => res(false), 2000);
    });
  }, null, { timeout: 60_000, polling: 1000 });
  await context.setOffline(true);
  for (const slug of ['merge-pdf', 'json-formatter', 'qr-code-generator']) {
    await page.goto(`/tools/${slug}/`);
    await page.waitForFunction(() => !document.querySelector('.tool-loading'));
    await expect(page.locator('.tool-root')).not.toBeEmpty();
  }
  await page.goto('/');
  await expect(page.locator('h1')).toContainText('The toolbox you actually own');
  await context.setOffline(false);
});
