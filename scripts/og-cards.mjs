// Post-build: screenshots the card pages at dist/og/<slug>/index.html (src/pages/og/[slug].astro)
// into dist/og/<slug>.png for og:image, then deletes the HTML so only the PNGs ship.
// Needs Playwright's Chromium (`npx playwright install --only-shell chromium`). Locally a
// missing browser only warns; in CI it fails the build.
import { readdir, readFile, rm } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { extname, join } from 'node:path';

const DIST = new URL('../dist/', import.meta.url).pathname;
const OG = join(DIST, 'og');
const TYPES = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.png': 'image/png' };

const slugs = (await readdir(OG, { withFileTypes: true })).filter((d) => d.isDirectory()).map((d) => d.name);
const cleanup = () => Promise.all(slugs.map((s) => rm(join(OG, s), { recursive: true, force: true })));

let browser;
try {
  const { chromium } = await import('@playwright/test');
  browser = await chromium.launch();
} catch (e) {
  await cleanup();
  const msg = `og-cards: could not start Chromium (${e.message.split('\n')[0]}). Social cards not generated.`;
  if (process.env.CI) { console.error(msg); process.exit(1); }
  console.warn(msg + ' Run `npx playwright install --only-shell chromium` to enable them.');
  process.exit(0);
}

const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 });
// Serve the built site straight from dist/, so no server is needed.
await page.route('http://og.local/**', async (route) => {
  let p = decodeURIComponent(new URL(route.request().url()).pathname);
  if (p.endsWith('/')) p += 'index.html';
  const file = join(DIST, p);
  if (!existsSync(file)) return route.fulfill({ status: 404, body: '' });
  route.fulfill({ status: 200, body: await readFile(file), contentType: TYPES[extname(file)] ?? 'application/octet-stream' });
});

for (const slug of slugs) {
  await page.goto(`http://og.local/og/${slug}/`, { waitUntil: 'load' });
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: join(OG, `${slug}.png`), type: 'png' });
}
await browser.close();
await cleanup();
console.log(`og-cards: ${slugs.length} social cards written to dist/og/`);
