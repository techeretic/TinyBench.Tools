import { test, expect, openTool } from './helpers';
import { contrast, displayRatio } from '../src/lib/color';

const rgb = (r: number, g: number, b: number) => ({ r, g, b, a: 1 });
const ratioOf = (a: ReturnType<typeof rgb>, b: ReturnType<typeof rgb>) => contrast(a, b);
const WHITE = rgb(255, 255, 255);

test('the shown ratio never contradicts the verdict', async ({ page }) => {
  // 4.496:1 is under the 4.5 limit: it must not read "4.50:1" next to "Fail".
  expect(ratioOf(rgb(119, 119, 115), WHITE)).toBeGreaterThan(4.495);
  expect(ratioOf(rgb(119, 119, 115), WHITE)).toBeLessThan(4.5);
  expect(displayRatio(4.496)).toBe(4.49);
  expect(displayRatio(4.5)).toBe(4.5);
  expect(displayRatio(4.55)).toBe(4.55); // 4.55 * 100 is 454.99999999999994 in floating point
  expect(displayRatio(21)).toBe(21);

  await openTool(page, 'contrast-checker');
  const fields = page.locator('input[type=text]');
  await fields.nth(0).fill('#777773');
  await fields.nth(1).fill('#ffffff');
  const stats = page.locator('.stat');
  await expect(stats.first()).toContainText('4.49:1');
  // AA normal text (4.5) fails, AA large text (3) passes.
  await expect(stats.nth(1)).toContainText('Fail');
  await expect(stats.nth(2)).toContainText('Pass');

  // Exactly on the limit, the number and the verdict agree the other way.
  await fields.nth(0).fill('#767676'); // 4.54:1 on white
  await expect(stats.first()).toContainText('4.54:1');
  await expect(stats.nth(1)).toContainText('Pass');
});
