import { test, expect, openTool } from './helpers';

const T0 = new Date('2026-12-06T09:00:00');
const time = (page: import('@playwright/test').Page) => page.getByTestId('ft-time');
/** Stop the mocked clock a moment after the page's current time (not a fixed time: slow machines load later). */
const freeze = async (page: import('@playwright/test').Page) => page.clock.pauseAt(new Date((await page.evaluate(() => Date.now())) + 2000));

test('focus timer: start, pause, phase change, background-safe timing, skip (TOOL-72)', async ({ page }) => {
  await page.clock.install({ time: T0 });
  await openTool(page, 'focus-timer');
  await freeze(page); // time moves only when the test says so
  await expect(time(page)).toHaveText('25:00');
  await expect(page.getByTestId('ft-phase')).toHaveText('Focus');

  await page.getByRole('button', { name: 'Start' }).click();
  await page.clock.runFor(60_000);
  await expect(time(page)).toHaveText('24:00');
  await expect(page).toHaveTitle('24:00 · Focus');

  // paused time doesn't count
  await page.getByRole('button', { name: 'Pause' }).click();
  await page.clock.runFor(5 * 60_000);
  await expect(time(page)).toHaveText('24:00');
  await expect(page).toHaveTitle('24:00 · Focus (paused)');

  // the rest of the session: the break is ready but waits for Start
  await page.getByRole('button', { name: 'Resume' }).click();
  await page.clock.runFor(24 * 60_000);
  await expect(page.getByTestId('ft-phase')).toHaveText('Short break');
  await expect(time(page)).toHaveText('05:00');
  await expect(page.getByRole('button', { name: 'Start' })).toBeVisible();
  await expect(page.getByTestId('ft-announce')).toHaveText('Time for a short break. Press Start when you’re ready.');
  await expect(page.getByTestId('ft-round')).toHaveText('Round 1 of 4 · 1 session done');
  await expect(page).not.toHaveTitle(/·/); // nothing under way: the page's own title is back

  // a sleeping/throttled tab: 3 minutes pass but timers fire at most once
  await page.getByRole('button', { name: 'Start' }).click();
  await page.clock.fastForward(3 * 60_000);
  await expect(time(page)).toHaveText('02:00');

  await page.getByRole('button', { name: 'Skip' }).click();
  await expect(page.getByTestId('ft-phase')).toHaveText('Focus');
  await expect(page.getByTestId('ft-round')).toHaveText('Round 2 of 4 · 1 session done');
  await expect(time(page)).toHaveText('25:00');
  await page.getByRole('button', { name: 'Reset' }).click();
  await expect(page.getByTestId('ft-round')).toHaveText('Round 1 of 4 · 0 sessions done');
  await expect(page.getByRole('button', { name: 'Start' })).toBeVisible();
});

test('focus timer: auto-start replays hours spent in the background', async ({ page }) => {
  await page.clock.install({ time: T0 });
  await openTool(page, 'focus-timer');
  await freeze(page);
  await page.getByLabel('Start the next phase automatically').check();
  await page.getByRole('button', { name: 'Start' }).click();
  // 25+5, 25+5, 25+5, 25 = 115 min, then a 15-minute long break: at 120 min, 10 minutes are left
  await page.clock.fastForward(120 * 60_000);
  await expect(page.getByTestId('ft-phase')).toHaveText('Long break');
  await expect(time(page)).toHaveText('10:00');
  await expect(page.getByTestId('ft-round')).toHaveText('Round 4 of 4 · 4 sessions done');
  await expect(page.getByTestId('ft-announce')).toHaveText('Time for a long break.');
  await page.clock.fastForward(10 * 60_000);
  await expect(page.getByTestId('ft-phase')).toHaveText('Focus');
  await expect(page.getByTestId('ft-round')).toHaveText('Round 1 of 4 · 4 sessions done');
  await expect(page.getByRole('button', { name: 'Pause' })).toBeVisible();
});

test('focus timer: custom lengths, presets, remembered settings, Space key, notifications', async ({ page, context }) => {
  await context.grantPermissions(['notifications']);
  await page.clock.install({ time: T0 });
  await openTool(page, 'focus-timer');
  await freeze(page);

  await page.locator('#ft-work').fill('1');
  await page.locator('#ft-work').press('Enter');
  await expect(time(page)).toHaveText('01:00');
  await page.locator('#ft-every').fill('99'); // out of range: clamped
  await page.locator('#ft-every').blur();
  await expect(page.locator('#ft-every')).toHaveValue('12');
  await page.getByLabel('Show a desktop notification').click(); // ticks once the permission answer arrives
  await expect(page.getByLabel('Show a desktop notification')).toBeChecked();

  await page.clock.resume(); // a paused clock would also hold the page's own start-up timers
  await page.reload();
  await expect(page.locator('#ft-work')).toHaveValue('1');
  await freeze(page);
  await expect(time(page)).toHaveText('01:00');
  await expect(page.getByLabel('Show a desktop notification')).toBeChecked();

  // Space starts and pauses when you're not typing
  await page.locator('h1').click();
  await page.keyboard.press('Space');
  await page.clock.runFor(30_000);
  await expect(time(page)).toHaveText('00:30');
  await page.keyboard.press('Space');
  await expect(page.getByRole('button', { name: 'Resume' })).toBeVisible();

  // a preset applies to a phase that is under way only after it ends; reset picks it up
  await page.getByRole('button', { name: '50 / 10' }).click();
  await expect(page.getByRole('button', { name: '50 / 10' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('button', { name: '25 / 5' })).toHaveAttribute('aria-pressed', 'false');
  await expect(page.locator('#ft-work')).toHaveValue('50');
  await expect(time(page)).toHaveText('00:30');
  await page.getByRole('button', { name: 'Reset' }).click();
  await expect(time(page)).toHaveText('50:00');
  await expect(page.getByTestId('ft-round')).toContainText('of 3');
});
