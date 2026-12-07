import { test, expect } from '@playwright/test';

// Every text/background pair the design system promises, in both schemes, must pass WCAG AA (4.5:1).
const PAIRS: [string, string][] = [
  ['--color-text', '--color-bg'], ['--color-text', '--color-surface'], ['--color-text', '--color-surface-sunken'],
  ['--color-text-2', '--color-bg'], ['--color-text-muted', '--color-bg'], ['--color-text-muted', '--color-surface'],
  ['--color-text-muted', '--color-surface-sunken'], ['--color-accent', '--color-surface'], ['--color-accent-ink', '--color-accent'],
  ['--color-ok', '--color-surface'], ['--color-danger', '--color-surface'], ['--color-warn', '--color-surface'],
  ['--color-ok', '--color-ok-soft'], ['--color-danger', '--color-danger-soft'], ['--color-warn', '--color-warn-soft'],
];
const CATS = ['pdf', 'developer', 'text', 'design', 'images', 'utilities', 'security', 'media', 'ai'];

for (const scheme of ['light', 'dark']) {
  test(`contrast: ${scheme}`, async ({ page }) => {
    await page.addInitScript((s) => localStorage.setItem('tb-scheme', s), scheme);
    await page.goto('/');
    await expect(page.locator('html')).toHaveAttribute('data-scheme', scheme);
    const fails = await page.evaluate(([pairs, cats]) => {
      const rgb = (c: string) => { const d = document.createElement('div'); d.style.color = c; document.body.append(d); const v = getComputedStyle(d).color.match(/\d+(\.\d+)?/g)!.map(Number); d.remove(); return v; };
      const lum = ([r, g, b]: number[]) => { const f = (c: number) => { c /= 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
      const ratio = (a: string, b: string) => { const [x, y] = [lum(rgb(a)), lum(rgb(b))].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
      const out: string[] = [];
      const check = (el: Element, fg: string, bg: string) => {
        const s = getComputedStyle(el); const a = s.getPropertyValue(fg).trim(), b = s.getPropertyValue(bg).trim();
        const r = ratio(a, b); if (r < 4.5) out.push(`${el.className || 'root'} ${fg} on ${bg}: ${r.toFixed(2)}`);
      };
      for (const [fg, bg] of pairs) check(document.documentElement, fg, bg);
      for (const c of cats) {
        const el = document.createElement('div'); el.className = `cat-${c}`; document.body.append(el);
        check(el, '--cat', '--color-surface'); check(el, '--cat', '--color-bg'); check(el, '--cat-block-ink', '--cat-block');
        el.remove();
      }
      return out;
    }, [PAIRS, CATS] as const);
    expect(fails).toEqual([]);
  });
}
