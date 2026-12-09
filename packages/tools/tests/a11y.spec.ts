// Every tool passes an automated WCAG 2.1 AA scan (axe) in the default light and dark themes.
import AxeBuilder from '@axe-core/playwright';
import { tools } from '../src/tools/registry';
import { test, expect, openTool, selected } from './helpers';

for (const scheme of ['light', 'dark'] as const) {
  test(`accessibility: every tool, ${scheme}`, async ({ page }) => {
    test.setTimeout(300_000);
    await page.emulateMedia({ colorScheme: scheme });
    const fails: string[] = [];
    for (const t of selected(tools)) {
      await openTool(page, t.slug);
      await page.evaluate((s) => { document.documentElement.dataset.scheme = s; }, scheme);
      await page.waitForTimeout(scheme === "dark" ? 400 : 50); // let color transitions finish
      const { violations } = await new AxeBuilder({ page }).include('.tool-root').withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
      for (const v of violations) fails.push(`${t.slug} ${v.id}: ${v.nodes.slice(0, 2).map((n) => n.target.join(' ')).join(' | ')}`);
    }
    expect(fails).toEqual([]);
  });
}
