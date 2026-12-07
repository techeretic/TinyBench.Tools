// Renders the PNG icon set from the mark (public/favicon.svg's shapes, light version).
// Run after changing the mark: `npm run icons`. The PNGs are committed.
import { chromium } from '@playwright/test';

const OUT = new URL('../public/icons/', import.meta.url).pathname;
// pad = share of the tile left around the mark (maskable icons need the middle 80% safe).
const mark = (size, pad = 0) => {
  const s = 64 / (1 - 2 * pad), o = (s - 64) / 2;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="${-o} ${-o} ${s} ${s}">
    <rect x="${-o}" y="${-o}" width="${s}" height="${s}" fill="#111111"/>
    <rect fill="#fafaf7" x="9" y="34" width="46" height="8"/>
    <rect fill="#fafaf7" x="14" y="42" width="8" height="13"/>
    <rect fill="#fafaf7" x="42" y="42" width="8" height="13"/>
    <rect fill="#ff4d2e" x="26" y="19" width="13" height="13"/></svg>`;
};
const SET = [
  ['favicon-32.png', 32, 0], ['apple-touch-icon.png', 180, 0.08], ['icon-192.png', 192, 0],
  ['icon-512.png', 512, 0], ['icon-maskable-512.png', 512, 0.16],
];
const browser = await chromium.launch();
const page = await browser.newPage();
for (const [name, size, pad] of SET) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(`<style>html,body{margin:0}</style>${mark(size, pad)}`);
  await page.locator('svg').screenshot({ path: OUT + name, omitBackground: true });
}
await browser.close();
console.log(`icons: ${SET.length} PNGs in public/icons/`);
