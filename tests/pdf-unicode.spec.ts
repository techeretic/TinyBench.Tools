// TOOL-27: PDF tools draw non-Latin text with Noto Sans chunks (src/lib/pdf-fonts.ts) and
// keep plain Latin on the built-in Helvetica without downloading any font.
import { readFileSync } from 'node:fs';
import { PDFDocument, PDFDict, PDFName } from 'pdf-lib';
import { test, expect, openTool, download, pdfPages, FIXTURES as F } from './helpers';

/** BaseFont names of every font in the file, without the 6-letter subset prefix. */
function fontNames(doc: PDFDocument) {
  const names = new Set<string>();
  for (const [, obj] of doc.context.enumerateIndirectObjects()) {
    if (!(obj instanceof PDFDict) || obj.get(PDFName.of('Type')) !== PDFName.of('Font')) continue;
    const base = obj.get(PDFName.of('BaseFont'));
    if (base instanceof PDFName) names.add(base.decodeText().replace(/^[A-Z]{6}\+/, ''));
  }
  return [...names].sort();
}

test('watermark mixes scripts in one line, and the text can be extracted again', async ({ page }) => {
  const fontRequests: string[] = [];
  page.on('request', (r) => { if (r.url().includes('/vendor/fonts/')) fontRequests.push(r.url()); });

  await openTool(page, 'watermark-pdf');
  await page.setInputFiles('input[type=file]', F + 'mixed.pdf');
  await page.locator('img[alt^="Preview"]').waitFor();
  expect(fontRequests, 'plain Latin needs no font download').toHaveLength(0);

  await page.locator('input[type=text]').fill('机密 DRAFT मसुदा');
  await expect(page.locator('img[alt^="Preview"]')).toBeVisible();
  await expect(page.locator('.error')).toHaveCount(0);
  const { path } = await download(page, () => page.getByRole('button', { name: /Watermark 3 pages/ }).click());
  expect(await pdfPages(path)).toHaveLength(3);
  const doc = await PDFDocument.load(readFileSync(path));
  // Watermark text is bold by default. CJK comes from Noto Sans SC; Latin and Devanagari
  // from Noto Sans chunks (one font per chunk, so at least two).
  const names = fontNames(doc);
  expect(names.filter((n) => n.startsWith('NotoSansSC')).length).toBeGreaterThan(0);
  expect(names.filter((n) => /^NotoSans-Bold/.test(n)).length).toBeGreaterThanOrEqual(2);
  expect(fontRequests.some((u) => /manifest-700\.json$/.test(u))).toBe(true);
  expect(fontRequests.filter((u) => u.endsWith('.ttf')).length).toBeLessThan(6); // only the chunks this text needs

  // Round trip: PDF to Text reads every script back (pdf.js puts each font run on its own line).
  await openTool(page, 'pdf-to-text');
  await page.setInputFiles('input[type=file]', path);
  await expect(page.locator('textarea')).toHaveValue(/机\s*密[\s\S]*DRAFT[\s\S]*मसुदा/);
});

test('emoji in a watermark give a clear error', async ({ page }) => {
  await openTool(page, 'watermark-pdf');
  await page.setInputFiles('input[type=file]', F + 'mixed.pdf');
  await page.locator('img[alt^="Preview"]').waitFor();
  await page.locator('input[type=text]').fill('OK 🚀');
  await expect(page.locator('.error')).toContainText("can't be drawn in a PDF: 🚀");
});

test('page numbers in Devanagari (bold) and Arabic', async ({ page }) => {
  await openTool(page, 'pdf-page-numbers');
  await page.setInputFiles('input[type=file]', F + 'mixed.pdf');
  await page.locator('img[alt^="Preview"]').waitFor();
  await page.getByLabel('Format', { exact: true }).selectOption('custom');
  const format = page.locator('#pn-custom');
  await format.fill('पृष्ठ {n} / {total}');
  await page.getByLabel('Bold').check();
  await expect(page.locator('.error')).toHaveCount(0);
  let { path } = await download(page, () => page.getByRole('button', { name: /Number 3 pages/ }).click());
  expect(fontNames(await PDFDocument.load(readFileSync(path))).some((n) => /^NotoSans-Bold/.test(n))).toBe(true);

  await format.fill('صفحة {n}');
  ({ path } = await download(page, () => page.getByRole('button', { name: /Number 3 pages/ }).click()));
  expect(fontNames(await PDFDocument.load(readFileSync(path))).some((n) => n.startsWith('NotoSansArabic'))).toBe(true);
});
