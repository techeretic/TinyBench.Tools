// The Flows section (PR #52): its own pages, not counted as tools.
import AxeBuilder from '@axe-core/playwright';
import { readFileSync } from 'node:fs';
import { test, expect, overflow } from './helpers';
import { tools } from '@pshetye/tools/registry';
import { flows, liveFlows } from '@pshetye/tools/flows';

test('flows are not tools: separate slugs, not in the tool count', () => {
  const slugs = new Set(tools.map((t) => t.slug));
  for (const f of flows) expect(slugs.has(f.slug), f.slug).toBe(false);
  expect(liveFlows.map((f) => f.slug)).toContain('image-flows');
  expect(liveFlows.map((f) => f.slug)).toContain('pdf-flows');
});

test('the Flows section lists live and planned flows, and is linked from every page', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Flows' })).toHaveAttribute('href', '/flows/');
  const block = page.getByTestId('bento-flows');
  await expect(block).toHaveAttribute('href', '/flows/');
  await expect(block).toContainText('Image Flows');
  for (const f of flows.filter((x) => x.status === 'planned')) await expect(block).toContainText(`${f.name} soon`);
  // Full width: as wide as the category grid above it.
  const [grid, box] = await Promise.all([page.locator('.tb-bento').boundingBox(), block.boundingBox()]);
  expect(Math.round(box!.width)).toBe(Math.round(grid!.width));
  await expect(page.getByRole('contentinfo').getByRole('link', { name: 'Flows' })).toHaveAttribute('href', '/flows/');
  await expect(page.getByText(`${tools.length} free tools`).first()).toBeVisible();

  await page.goto('/flows/');
  await expect(page.getByRole('heading', { level: 1, name: 'Flows' })).toBeVisible();
  const list = page.getByTestId('flow-list');
  await expect(list.getByRole('link', { name: /^Image Flows/ })).toHaveAttribute('href', '/flows/image-flows/');
  for (const f of flows.filter((x) => x.status === 'planned')) {
    await expect(list.getByRole('link', { name: new RegExp(`^${f.name}\\s*Coming soon`) })).toHaveAttribute('href', new RegExp(`/issues/${f.issue}$`));
  }
  await expect(page.locator('.tb-side-group.cat-flows .tb-side-cat')).toHaveAttribute('aria-current', 'page');
});

test('a flow page: band, side panel, breadcrumbs, and the flow itself', async ({ page }) => {
  await page.goto('/flows/image-flows/', { waitUntil: 'networkidle' });
  await page.waitForFunction(() => !document.querySelector('.tool-loading'));
  await expect(page.getByRole('heading', { level: 1, name: 'Image Flows' })).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'Breadcrumb' }).getByRole('link', { name: 'Flows' })).toHaveAttribute('href', '/flows/');
  await expect(page.locator('.tb-side-tool[aria-current="page"]')).toHaveText('Image Flows');
  await expect(page.getByLabel('Flow name')).toHaveValue('Web-ready photos');
  expect(await overflow(page)).toBeLessThanOrEqual(0);
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await overflow(page)).toBeLessThanOrEqual(0);
});

test('flow pages are in the sitemap', () => {
  const xml = readFileSync('dist/sitemap-0.xml', 'utf8');
  expect(xml).toContain('https://tinybench.tools/flows/</loc>');
  for (const f of liveFlows) expect(xml).toContain(`https://tinybench.tools/flows/${f.slug}/</loc>`);
});

test('flow pages pass axe in light and dark', async ({ page }) => {
  for (const scheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    for (const url of ['/flows/', '/flows/image-flows/', '/flows/pdf-flows/']) {
      await page.goto(url, { waitUntil: 'networkidle' });
      await page.waitForFunction(() => !document.querySelector('.tool-loading'));
      const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
      expect(violations.map((v) => `${scheme} ${url} ${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`)).toEqual([]);
    }
  }
});
