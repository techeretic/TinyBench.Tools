import { test as base, expect, type Page } from '@playwright/test';
import Axe from '@axe-core/playwright';

/**
 * `test` with an automatic check: any uncaught page error or console error fails the test.
 * Tests that expect one (a 404) can empty `errors` before the end.
 */
export const test = base.extend<{ errors: string[] }>({
  errors: [
    async ({ page }, use) => {
      const errors: string[] = [];
      // Stub the analytics beacon: it only accepts tinybench.tools, and WebKit reports its refusal
      // on localhost as page errors without the beacon's URL (TOOL-145).
      await page.route('https://static.cloudflareinsights.com/**', (r) => r.fulfill({ status: 200, contentType: 'text/javascript', headers: { 'access-control-allow-origin': '*' }, body: '' }));
      page.on('pageerror', (e) => errors.push(`${page.url()} PAGEERROR ${e.message}`));
      // The analytics beacon only accepts tinybench.tools, so its errors on localhost are not ours.
      page.on('console', (m) => { if (m.type() === 'error' && !/cloudflareinsights/.test(m.text() + m.location().url)) errors.push(`${page.url()} ${m.text()} ${m.location().url}`); });
      await use(errors);
      expect(errors, 'page errors').toEqual([]);
    },
    { auto: true },
  ],
});
export { expect };

/** The accessibility check, run once colours have stopped changing: a switch of scheme or a pressed
 *  button fades its background in while the text is already in the new colour, and a check in the
 *  middle of that reports a contrast that no one ever sees. */
export class AxeBuilder extends Axe {
  #page: Page;
  constructor(o: { page: Page }) { super(o); this.#page = o.page; }
  override async analyze() {
    await this.#page.evaluate(() => Promise.all(document.getAnimations().filter((x) => x instanceof CSSTransition).map((x) => x.finished.catch(() => {}))));
    return super.analyze();
  }
}


/** Opens a tool page and waits for the tool to mount. */
export async function openTool(page: Page, slug: string) {
  await page.goto(`/tools/${slug}/`, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => !document.querySelector('.tool-loading'));
}

/** How far the page scrolls sideways (0 = no overflow). */
export const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);

/** Width and height from a PNG header. */
export function pngSize(b: Buffer) {
  if (b.toString('ascii', 1, 4) !== 'PNG') return null;
  return { w: b.readUInt32BE(16), h: b.readUInt32BE(20) };
}

/**
 * Per-tool loops run only these tools when TB_TOOLS is set (a comma-separated list of slugs).
 * scripts/test-changed.mjs sets it so a change to one tool doesn't re-test all of them.
 */
export function selected<T extends { slug: string }>(list: readonly T[]): T[] {
  const only = (process.env.TB_TOOLS ?? '').split(',').filter(Boolean);
  return only.length ? list.filter((t) => only.includes(t.slug)) : [...list];
}

/** After a first visit: wait until the service worker has the whole offline copy (core + background). */
export async function waitForOfflineCopy(page: Page) {
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  // Asked from here, one answer at a time: waitForFunction takes an async check as done as soon
  // as it answers, even with "not yet", so it never waited.
  const done = () => page.evaluate(async () => {
    const reg = await navigator.serviceWorker.getRegistration();
    return new Promise<boolean>((res) => {
      const on = (e: MessageEvent) => { if (e.data?.type === 'tb:offline') { navigator.serviceWorker.removeEventListener('message', on); res(e.data.have === e.data.total); } };
      navigator.serviceWorker.addEventListener('message', on);
      reg?.active?.postMessage('status');
      setTimeout(() => { navigator.serviceWorker.removeEventListener('message', on); res(false); }, 2000);
    });
  });
  await expect.poll(done, { timeout: 120_000, intervals: [250, 500, 1000] }).toBe(true);
}
