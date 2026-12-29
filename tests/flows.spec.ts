// The Flows section (PR #52): its own pages, not counted as tools.
import { AxeBuilder } from './helpers';
import { readFileSync } from 'node:fs';
import { test, expect, overflow } from './helpers';
import { tools } from '@pshetye/tools/registry';
import { flows, liveFlows } from '@pshetye/tools/flows';

test('flows are not tools: separate slugs, not in the tool count', () => {
  const slugs = new Set(tools.map((t) => t.slug));
  for (const f of flows) expect(slugs.has(f.slug), f.slug).toBe(false);
  expect(liveFlows.map((f) => f.slug)).toContain('image-flows');
  expect(liveFlows.map((f) => f.slug)).toContain('pdf-flows');
  expect(liveFlows.map((f) => f.slug)).toContain('make-your-own');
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
    for (const url of ['/flows/', '/flows/image-flows/', '/flows/pdf-flows/', '/flows/make-your-own/']) {
      await page.goto(url, { waitUntil: 'networkidle' });
      await page.waitForFunction(() => !document.querySelector('.tool-loading'));
      const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
      expect(violations.map((v) => `${scheme} ${url} ${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`)).toEqual([]);
    }
  }
});

// Make your own flow (#53): flows are saved by the browser and listed with the ready-made ones.
test('a flow page says what it needs offline: the Protect step downloads its engine once', async ({ page }) => {
  await page.goto('/flows/image-flows/');
  await expect(page.getByTestId('offline-note')).toHaveText('Works offline. The site saves itself for offline use on your first visit, and saved flows stay on this device.');
  for (const slug of ['pdf-flows', 'make-your-own']) {
    await page.goto(`/flows/${slug}/`);
    await expect(page.getByTestId('offline-note')).toHaveText('Works offline. The Protect step needs a one-time download of the PDF encryption engine.');
  }
});

test('a flow made and saved on this device is listed on the Flows page, and opens from there', async ({ page }) => {
  await page.goto('/flows/');
  await expect(page.getByTestId('flow-list').getByRole('link', { name: /^Make your own flow/ })).toHaveAttribute('href', '/flows/make-your-own/');
  await expect(page.getByTestId('my-flows')).toHaveCount(0); // nothing saved yet

  await page.goto('/flows/make-your-own/', { waitUntil: 'networkidle' });
  await page.waitForFunction(() => !document.querySelector('.tool-loading'));
  await expect(page.getByRole('heading', { level: 1, name: 'Make your own flow' })).toBeVisible();
  await page.getByLabel('Add a step').selectOption({ label: 'PDF to text' });
  await page.getByRole('button', { name: 'Add step' }).click();
  await page.getByLabel('Add a step').selectOption({ label: 'Clean up lines' });
  await page.getByRole('button', { name: 'Add step' }).click();
  await page.getByLabel('Flow name').fill('Minutes & notes');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByRole('status')).toHaveText('Saved “Minutes & notes” on this device.');
  // One saved with Image Flows is listed too.
  await page.evaluate(() => localStorage.setItem('tb-flows-recipes', JSON.stringify([{ v: 1, name: 'Web-ready photos', nameId: 'webReady', steps: [{ kind: 'strip', options: { what: 'all' } }], output: { pattern: '{name}' } }])));

  await page.goto('/flows/');
  const mine = page.getByTestId('my-flows');
  await expect(mine.getByRole('heading', { name: 'Your flows' })).toBeVisible();
  await expect(mine.getByRole('link')).toHaveText([/^Web-ready photos\s*Image Flows$/, /^Minutes & notes\s*Make your own flow$/]);
  expect(await overflow(page)).toBeLessThanOrEqual(0);
  const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  expect(violations.map((v) => v.id)).toEqual([]);

  // A ready-made name is saved in English with its id: the Spanish page lists it in Spanish, and its link still opens it.
  await page.goto('/es/flows/');
  const ready = page.getByTestId('my-flows').getByRole('link').first();
  await expect(ready).toContainText('Fotos listas para la web');
  await expect(ready).toHaveAttribute('href', '/es/flows/image-flows/#open=Web-ready%20photos');
  await ready.click();
  await page.waitForFunction(() => !document.querySelector('.tool-loading'));
  await expect(page.locator('.flow-step')).toHaveCount(1);
  await expect(page.locator('.error')).toHaveCount(0);
  await page.goto('/flows/');

  await mine.getByRole('link', { name: /^Minutes & notes/ }).click();
  await page.waitForFunction(() => !document.querySelector('.tool-loading'));
  await expect(page).toHaveURL(/\/flows\/make-your-own\/#open=Minutes%20%26%20notes$/);
  await expect(page.getByLabel('Flow name')).toHaveValue('Minutes & notes');
  await expect(page.locator('.flow-step')).toHaveCount(2);

  await page.goto('/flows/');
  await mine.getByRole('link', { name: /^Web-ready photos/ }).click();
  await page.waitForFunction(() => !document.querySelector('.tool-loading'));
  await expect(page.getByLabel('Flow name')).toHaveValue('Web-ready photos');
  await expect(page.locator('.flow-step')).toHaveCount(1);

  // Deleting it takes it off the list.
  await page.goto('/flows/make-your-own/#open=Minutes%20%26%20notes', { waitUntil: 'networkidle' });
  await page.waitForFunction(() => !document.querySelector('.tool-loading'));
  await page.getByRole('button', { name: 'Delete saved' }).click();
  await expect(page.getByTestId('flow-ask')).toContainText('again to remove'); // asked first
  await page.getByRole('button', { name: 'Delete saved' }).click();
  await expect(page.getByRole('status')).toContainText('Deleted');
  await page.goto('/flows/');
  await expect(mine.getByRole('link')).toHaveCount(1);
});
