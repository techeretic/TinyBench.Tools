// The 10 most useful tools in every browser project (TOOL-145): Chromium, Firefox and WebKit on
// desktop, WebKit on an iPhone and Chromium on an Android phone. Each tool: load, run on a
// sample, get a result. PDF and image tools also get a large file (~50 MB PDF, 20 MP photo).
// Deploys run these in Chromium only; .github/workflows/browsers.yml runs every project nightly.
//
// Privacy claims (#19): every test records each request the page and its workers make, and fails
// on an upload (a request with a body) or any request to another site. With TB_OFFLINE=1 (npm run
// test:offline) each test starts from a fresh browser, visits the site once, waits for the offline
// copy, goes offline, and only then uses the tool. Large-file tests are skipped offline.
import { readFileSync, statSync } from 'node:fs';
import { PDFDocument } from 'pdf-lib';
import type { Download, Page } from '@playwright/test';
import { test, expect, openTool, waitForOfflineCopy } from '../helpers';
import { BIG_PDF, BIG_PDF_PAGES, PHOTO_20MP, PHOTO_W, PHOTO_H, SMALL_JPG, TEXT_PDF } from './fixtures';

const OFFLINE = process.env.TB_OFFLINE === '1';
// The anonymous visit counter named on the Privacy page; it carries nothing from the tools.
const VISIT_COUNTER = /(^|\.)cloudflareinsights\.com$/;
let sent: string[] = [];

test.beforeEach(async ({ page, context, baseURL }, info) => {
  sent = [];
  const home = new URL(baseURL!).origin;
  context.on('request', (r) => {
    const u = new URL(r.url());
    if (!/^https?:$/.test(u.protocol) || VISIT_COUNTER.test(u.hostname)) return;
    if (u.origin !== home) sent.push(`request to another site: ${r.method()} ${r.url()}`);
    else if (r.postDataBuffer()?.length) sent.push(`upload: ${r.method()} ${u.pathname} (${r.postDataBuffer()!.length} bytes)`);
  });
  if (OFFLINE) {
    test.skip(/large/.test(info.title), 'large files run online only');
    await page.goto('/', { waitUntil: 'networkidle' });
    await waitForOfflineCopy(page);
    await context.setOffline(true);
  }
});
test.afterEach(() => {
  expect(sent, 'nothing leaves the device').toEqual([]);
});

const ALPHA = new URL('../fixtures/alpha.pdf', import.meta.url).pathname;
const LARGE = { timeout: 300_000 };

async function download(page: Page, action: () => Promise<unknown>, timeout = 60_000): Promise<{ path: string; d: Download }> {
  const [d] = await Promise.all([page.waitForEvent('download', { timeout }), action()]);
  const path = test.info().outputPath(d.suggestedFilename());
  await d.saveAs(path);
  return { path, d };
}
const pageCount = async (path: string) => (await PDFDocument.load(readFileSync(path), { ignoreEncryption: true })).getPageCount();
/** JPEG/PNG/WebP width and height from the file header. */
function imageSize(b: Buffer): { w: number; h: number } {
  if (b[0] === 0x89) return { w: b.readUInt32BE(16), h: b.readUInt32BE(20) };
  if (b.toString('ascii', 8, 12) === 'WEBP') {
    const kind = b.toString('ascii', 12, 16);
    if (kind === 'VP8X') return { w: 1 + b.readUIntLE(24, 3), h: 1 + b.readUIntLE(27, 3) };
    if (kind === 'VP8L') { const n = b.readUInt32LE(21); return { w: 1 + (n & 0x3fff), h: 1 + ((n >> 14) & 0x3fff) }; }
    return { w: b.readUInt16LE(26) & 0x3fff, h: b.readUInt16LE(28) & 0x3fff };
  }
  for (let i = 2; i < b.length;) {
    const m = b[i + 1], len = b.readUInt16BE(i + 2);
    if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return { w: b.readUInt16BE(i + 7), h: b.readUInt16BE(i + 5) };
    i += 2 + len;
  }
  throw new Error('not an image');
}

test.describe('PDF', () => {
  test('merge-pdf: two files into one', async ({ page }) => {
    await openTool(page, 'merge-pdf');
    await page.setInputFiles('.tool-root input[type=file]', [ALPHA, TEXT_PDF]);
    const n = (await pageCount(ALPHA)) + 2;
    await page.getByText(`${n} pages`).waitFor();
    const { path } = await download(page, () => page.getByRole('button', { name: 'Merge PDFs' }).click());
    expect(await pageCount(path)).toBe(n);
  });

  test('merge-pdf: large file (~50 MB)', async ({ page }) => {
    test.setTimeout(LARGE.timeout);
    await openTool(page, 'merge-pdf');
    await page.setInputFiles('.tool-root input[type=file]', [BIG_PDF, TEXT_PDF]);
    await page.getByText(`${BIG_PDF_PAGES + 2} pages`).waitFor({ timeout: 120_000 });
    const { path } = await download(page, () => page.getByRole('button', { name: 'Merge PDFs' }).click(), 240_000);
    expect(await pageCount(path)).toBe(BIG_PDF_PAGES + 2);
    expect(statSync(path).size).toBeGreaterThan(statSync(BIG_PDF).size * 0.9);
  });

  test('compress-pdf: sample', async ({ page }) => {
    await openTool(page, 'compress-pdf');
    await page.setInputFiles('.tool-root input[type=file]', ALPHA);
    await page.getByRole('button', { name: 'Compress PDF' }).click();
    const { path } = await download(page, () => page.locator('.tool-root').getByRole('button', { name: 'Download' }).click({ timeout: 60_000 }));
    expect(await pageCount(path)).toBe(await pageCount(ALPHA));
  });

  test('compress-pdf: large file (~50 MB) gets smaller', async ({ page }) => {
    test.setTimeout(LARGE.timeout);
    await openTool(page, 'compress-pdf');
    await page.setInputFiles('.tool-root input[type=file]', BIG_PDF);
    await page.getByRole('button', { name: 'Compress PDF' }).click();
    const { path } = await download(page, () => page.locator('.tool-root').getByRole('button', { name: 'Download' }).click({ timeout: 240_000 }));
    expect(await pageCount(path)).toBe(BIG_PDF_PAGES);
    expect(statSync(path).size).toBeLessThan(statSync(BIG_PDF).size / 2);
  });

  test('pdf-to-text: sample', async ({ page }) => {
    await openTool(page, 'pdf-to-text');
    await page.setInputFiles('.tool-root input[type=file]', TEXT_PDF);
    await expect(page.locator('.tool-root textarea')).toHaveValue(/Hello from page one[\s\S]*Invoice total 42\.00/);
  });

  test('pdf-to-text: large file (~50 MB)', async ({ page }) => {
    test.setTimeout(LARGE.timeout);
    await openTool(page, 'pdf-to-text');
    await page.setInputFiles('.tool-root input[type=file]', BIG_PDF);
    await expect(page.locator('.tool-root textarea')).toHaveValue(new RegExp(`Large file page ${BIG_PDF_PAGES} of ${BIG_PDF_PAGES}`), { timeout: 120_000 });
  });
});

test.describe('Images', () => {
  for (const [label, file, w, h] of [['sample', SMALL_JPG, 1200, 800], ['large 20 MP photo', PHOTO_20MP, PHOTO_W, PHOTO_H]] as const) {
    const big = file === PHOTO_20MP;

    test(`image-compressor: ${label}`, async ({ page }) => {
      if (big) test.setTimeout(LARGE.timeout);
      await openTool(page, 'image-compressor');
      await page.setInputFiles('.tool-root input[type=file]', file);
      const row = page.locator('.tool-root table.list tbody tr').first();
      const save = row.getByRole('button', { name: 'Download' });
      await expect(save).toBeEnabled({ timeout: big ? 120_000 : 30_000 });
      const { path } = await download(page, () => save.click());
      const out = readFileSync(path);
      expect(imageSize(out)).toEqual({ w, h });
      expect(out.length).toBeLessThan(statSync(file).size);
    });

    test(`image-resizer: ${label} to 50%`, async ({ page }) => {
      if (big) test.setTimeout(LARGE.timeout);
      await openTool(page, 'image-resizer');
      await page.setInputFiles('.tool-root input[type=file]', file);
      await page.locator('.tool-root table.list tr').first().waitFor({ timeout: big ? 60_000 : 15_000 });
      await page.getByRole('radio', { name: 'Percent' }).click();
      await page.getByRole('button', { name: 'Resize 1 image' }).click();
      const { path } = await download(page, () => page.locator('.tool-root').getByRole('button', { name: 'Download', exact: true }).click({ timeout: big ? 120_000 : 30_000 }));
      expect(imageSize(readFileSync(path))).toEqual({ w: Math.round(w / 2), h: Math.round(h / 2) });
    });

    test(`image-converter: ${label} to PNG`, async ({ page }) => {
      if (big) test.setTimeout(LARGE.timeout);
      await openTool(page, 'image-converter');
      await page.getByRole('radio', { name: 'PNG' }).click();
      await page.setInputFiles('.tool-root input[type=file]', file);
      const save = page.locator('.tool-root table.list').getByRole('button', { name: 'Download' }).first();
      await save.waitFor({ timeout: big ? 120_000 : 30_000 });
      const { path } = await download(page, () => save.click());
      const out = readFileSync(path);
      expect(out[0], 'PNG signature').toBe(0x89);
      expect(imageSize(out)).toEqual({ w, h });
    });
  }
});

test('image-converter: the default WebP download really is WebP', async ({ page, context, browserName }) => {
  await openTool(page, 'image-converter');
  await page.setInputFiles('.tool-root input[type=file]', SMALL_JPG);
  const save = page.locator('.tool-root table.list').getByRole('button', { name: 'Download' }).first();
  await save.waitFor({ timeout: 30_000 });
  let out: Buffer;
  if (browserName === 'firefox') {
    // Firefox's default for WebP and AVIF (browser.download.viewableInternally) opens the image in
    // a new tab instead of saving it; a page can't change that. Check that a tab opens, and that
    // the file the page handed over is a real WebP.
    await page.evaluate(() => {
      const click = HTMLAnchorElement.prototype.click;
      HTMLAnchorElement.prototype.click = function (this: HTMLAnchorElement) {
        (window as any).__file = fetch(this.href).then((r) => r.arrayBuffer()).then((b) => Array.from(new Uint8Array(b)));
        return click.call(this);
      };
    });
    await Promise.all([context.waitForEvent('page'), save.dispatchEvent('click')]);
    out = Buffer.from(await page.evaluate(() => (window as any).__file as Promise<number[]>));
  } else {
    const { path, d } = await download(page, () => save.click());
    expect(d.suggestedFilename()).toMatch(/\.webp$/);
    out = readFileSync(path);
  }
  expect(out.toString('ascii', 8, 12), 'WebP contents').toBe('WEBP');
});

test.describe('Text and security', () => {
  test('json-formatter: formats and catches errors', async ({ page }) => {
    await openTool(page, 'json-formatter');
    const input = page.locator('.tool-root textarea').first();
    await input.fill('{"b":2,"a":[1,2]}');
    await expect(page.locator('.tool-root textarea').nth(1)).toHaveValue('{\n  "b": 2,\n  "a": [\n    1,\n    2\n  ]\n}');
    await input.fill('{"a":1,}');
    await expect(page.locator('.tool-root .error')).toBeVisible();
  });

  test('base64: encode and decode text with emoji', async ({ page }) => {
    await openTool(page, 'base64');
    await page.locator('.tool-root textarea').first().fill('Hello, 👋');
    await expect(page.locator('.tool-root textarea').nth(1)).toHaveValue('SGVsbG8sIPCfkYs=');
    await page.getByRole('button', { name: '⇄ Swap' }).click();
    await expect(page.locator('.tool-root textarea').nth(1)).toHaveValue('Hello, 👋');
  });

  test('qr-code-generator: preview and PNG download', async ({ page }) => {
    await openTool(page, 'qr-code-generator');
    await page.locator('.tool-root textarea').fill('https://tinybench.tools/');
    await expect(page.getByAltText('QR code preview')).toHaveAttribute('src', /^data:image\/png/);
    const { path } = await download(page, () => page.getByRole('button', { name: 'Download PNG' }).click());
    const size = imageSize(readFileSync(path));
    expect(size.w).toBe(size.h);
    expect(size.w).toBeGreaterThan(100);
  });

  test('password-generator: new password each time, strength shown', async ({ page }) => {
    await openTool(page, 'password-generator');
    const pw = page.locator('.tool-root code').first();
    await expect(pw).not.toHaveText('—');
    const first = await pw.innerText();
    expect(first.length).toBeGreaterThanOrEqual(12);
    await page.getByRole('button', { name: '↻ New' }).click();
    await expect(pw).not.toHaveText(first);
    await expect(page.getByRole('meter', { name: 'Password strength' })).toHaveAttribute('aria-valuetext', /strong/i);
  });
});
