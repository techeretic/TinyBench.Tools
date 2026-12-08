// Image to Text, Make PDF Searchable and PDF to Text's OCR fallback (TOOL-109), with the real
// English recognition data served by the playground. Scans are drawn in the browser.
import AxeBuilder from '@axe-core/playwright';
import { readFileSync } from 'node:fs';
import type { Page } from '@playwright/test';
import { PDFDocument, degrees } from 'pdf-lib';
import { test, expect, openTool, download } from './helpers';

/** A page "scan": black text lines on off-white, as a JPEG of w × h pixels. */
async function scan(page: Page, lines: string[], w = 1275, h = 1650, fontPx = 34): Promise<Buffer> {
  const bytes = await page.evaluate(async ([lines, w, h, fontPx]) => {
    const c = document.createElement('canvas'); c.width = w as number; c.height = h as number;
    const g = c.getContext('2d')!;
    g.fillStyle = '#f7f5f0'; g.fillRect(0, 0, c.width, c.height);
    g.fillStyle = '#111'; g.font = `${fontPx}px sans-serif`;
    (lines as string[]).forEach((l, i) => g.fillText(l, 110, 160 + i * (fontPx as number) * 1.8));
    const b: Blob = await new Promise((r) => c.toBlob((x) => r(x!), 'image/jpeg', 0.9));
    return Array.from(new Uint8Array(await b.arrayBuffer()));
  }, [lines, w, h, fontPx] as const);
  return Buffer.from(bytes);
}

const pageLines = (n: number) => [`Quarterly report page ${n}`, `Reference number ${7000 + n}`, 'The quick brown fox jumps over the lazy dog.'];

/** A 10-page image-only PDF (Letter size); page 2 is stored landscape and turned with /Rotate 90. */
async function scannedPdf(page: Page): Promise<Buffer> {
  const doc = await PDFDocument.create();
  for (let n = 1; n <= 10; n++) {
    const img = await doc.embedJpg(await scan(page, pageLines(n)));
    if (n === 2) {
      const p = doc.addPage([792, 612]);
      p.setRotation(degrees(90));
      // Drawn turned a quarter counter-clockwise, so it reads upright once the page is turned.
      p.drawImage(img, { x: 792, y: 0, width: 612, height: 792, rotate: degrees(90) });
    } else {
      doc.addPage([612, 792]).drawImage(img, { x: 0, y: 0, width: 612, height: 792 });
    }
  }
  return Buffer.from(await doc.save());
}

async function getData(page: Page, select = '#ocr-lang') {
  const panel = page.getByTestId('model-panel');
  await expect(panel).not.toHaveAttribute('data-status', 'checking');
  await expect(page.locator(select)).toHaveValue('eng');
  await expect(page.getByTestId('model-note')).toContainText('English text recognition data (3.9 MB)');
  await page.getByRole('button', { name: /Download the model/ }).click();
  await expect(panel).toHaveAttribute('data-status', 'ready', { timeout: 60_000 });
}

test('image to text: lines, paragraphs and a table, nothing sent off the page', async ({ page }) => {
  test.setTimeout(120_000);
  const offsite: string[] = [];
  page.on('request', (r) => { if (!/^(blob:)?http:\/\/localhost|^https:\/\/huggingface\.co\/pshetye\/[^/]+\/resolve\//.test(r.url())) offsite.push(r.url()); }); // model copies: refused in tests (helpers.ts)
  await openTool(page, 'image-to-text');
  await getData(page);
  const img = await page.evaluate(async () => {
    const c = document.createElement('canvas'); c.width = 1400; c.height = 900;
    const g = c.getContext('2d')!;
    g.fillStyle = '#fff'; g.fillRect(0, 0, 1400, 900); g.fillStyle = '#000'; g.font = '36px sans-serif';
    g.fillText('Monthly order summary', 80, 100);
    g.fillText('Shipped from the north warehouse.', 80, 160);
    const rows = [['Item', 'Quantity', 'Price'], ['Apples', '12', '4.50'], ['Oranges', '30', '9.75'], ['Lemons', '8', '2.20']];
    rows.forEach((r, i) => r.forEach((cell, j) => g.fillText(cell, 80 + j * 420, 330 + i * 80)));
    const b: Blob = await new Promise((r) => c.toBlob((x) => r(x!), 'image/png'));
    return Array.from(new Uint8Array(await b.arrayBuffer()));
  });
  await page.locator('.dropzone input[type=file]').first().setInputFiles({ name: 'orders.png', mimeType: 'image/png', buffer: Buffer.from(img) });
  await page.getByRole('button', { name: 'Read text' }).click();
  const text = page.getByTestId('ocr-text');
  await expect(text).toBeVisible({ timeout: 60_000 });
  const value = await text.inputValue();
  expect(value).toContain('Monthly order summary\nShipped from the north warehouse.\n\n');
  expect(value).toContain('Item\tQuantity\tPrice\nApples\t12\t4.50\nOranges\t30\t9.75\nLemons\t8\t2.20\n');
  await expect(page.getByRole('button', { name: 'Copy as table (CSV, 4 rows)' })).toBeVisible();
  const csv = await download(page, () => page.getByRole('button', { name: '.csv' }).click());
  expect(readFileSync(csv.path, 'utf8')).toBe('Item,Quantity,Price\nApples,12,4.50\nOranges,30,9.75\nLemons,8,2.20\n');
  const md = await download(page, () => page.getByRole('button', { name: '.md' }).click());
  expect(readFileSync(md.path, 'utf8')).toContain('| Item | Quantity | Price |\n| --- | --- | --- |\n| Apples | 12 | 4.50 |');
  expect(offsite).toEqual([]);
});

test('image to text: a 24 MP photo is read within the canvas limit', async ({ page }) => {
  test.setTimeout(180_000);
  await openTool(page, 'image-to-text');
  await getData(page);
  await page.locator('.dropzone input[type=file]').first().setInputFiles({ name: 'big.jpg', mimeType: 'image/jpeg', buffer: await scan(page, ['A very large photo of a page', 'with two lines of text'], 6000, 4000, 160) });
  await page.getByRole('button', { name: 'Read text' }).click();
  await expect(page.getByTestId('ocr-text')).toHaveValue(/A very large photo of a page\nwith two lines of text/, { timeout: 150_000 });
});

test('make PDF searchable: 10 scanned pages, then PDF to Text reads them', async ({ page }) => {
  test.setTimeout(300_000);
  const pdf = await scannedPdf(page);
  await openTool(page, 'searchable-pdf');
  await getData(page, '#sp-lang');
  await page.locator('.dropzone input[type=file]').first().setInputFiles({ name: 'scan.pdf', mimeType: 'application/pdf', buffer: pdf });
  await expect(page.locator('.dropzone')).toContainText('10 pages');
  await page.getByRole('button', { name: 'Make searchable' }).click();
  await expect(page.getByTestId('sp-result')).toContainText('Read 10 pages', { timeout: 280_000 });
  const out = await download(page, () => page.getByRole('button', { name: /Download PDF/ }).click());
  expect(out.name).toBe('scan-searchable.pdf');
  const bytes = readFileSync(out.path);
  const doc = await PDFDocument.load(bytes);
  expect(doc.getPageCount()).toBe(10);
  expect(doc.getPage(1).getRotation().angle).toBe(90);
  expect(bytes.length).toBeLessThan(pdf.length + 200_000); // the scans are untouched; text adds little

  await openTool(page, 'pdf-to-text');
  await page.locator('.dropzone input[type=file]').first().setInputFiles({ name: 'scan-searchable.pdf', mimeType: 'application/pdf', buffer: bytes });
  const text = await page.locator('textarea').inputValue();
  for (let n = 1; n <= 10; n++) expect(text).toContain(`Reference number ${7000 + n}`);
  expect(text).toContain('The quick brown fox jumps over the lazy dog.');
  await expect(page.getByTestId('ocr-fallback')).toHaveCount(0);
});

test('make PDF searchable: pages that already have text are skipped', async ({ page }) => {
  const doc = await PDFDocument.create();
  doc.addPage([612, 792]).drawText('This page already has a real text layer on it.', { x: 50, y: 700, size: 14 });
  await openTool(page, 'searchable-pdf');
  await getData(page, '#sp-lang');
  await page.locator('.dropzone input[type=file]').first().setInputFiles({ name: 'text.pdf', mimeType: 'application/pdf', buffer: Buffer.from(await doc.save()) });
  await page.getByRole('button', { name: 'Make searchable' }).click();
  await expect(page.getByTestId('sp-result')).toContainText('Read 0 pages (0 words)');
  await expect(page.getByTestId('sp-result')).toContainText('1 page already had text');
});

test('PDF to Text reads scanned pages with OCR when asked', async ({ page }) => {
  test.setTimeout(180_000);
  const doc = await PDFDocument.create();
  doc.addPage([612, 792]).drawText('Typed text on the first page.', { x: 50, y: 700, size: 14 });
  const img = await doc.embedJpg(await scan(page, pageLines(2)));
  doc.addPage([612, 792]).drawImage(img, { x: 0, y: 0, width: 612, height: 792 });
  await openTool(page, 'pdf-to-text');
  await page.locator('.dropzone input[type=file]').first().setInputFiles({ name: 'mixed.pdf', mimeType: 'application/pdf', buffer: Buffer.from(await doc.save()) });
  const fallback = page.getByTestId('ocr-fallback');
  await expect(fallback).toContainText('Page 2 has no text layer');
  await getData(page, '#ptt-ocr-lang');
  await page.getByRole('button', { name: 'Read the scanned page with OCR' }).click();
  await expect(page.locator('textarea')).toHaveValue(/--- Page 2 ---\nQuarterly report page 2\nReference number 7002/, { timeout: 120_000 });
  await expect(page.locator('textarea')).toHaveValue(/Typed text on the first page\./);
  await expect(fallback).toHaveCount(0);
});

for (const scheme of ['light', 'dark'] as const) {
  for (const slug of ['image-to-text', 'searchable-pdf']) {
    test(`accessibility: ${slug}, ${scheme}`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme });
      await openTool(page, slug);
      await page.evaluate((s) => { document.documentElement.dataset.scheme = s; }, scheme);
      await expect(page.getByTestId('model-panel')).not.toHaveAttribute('data-status', 'checking');
      await page.waitForTimeout(400);
      const v = await new AxeBuilder({ page }).include('.tool-root').withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
      expect(v.violations.map((x) => x.id)).toEqual([]);
    });
  }
}

// ---- Layout, in Node ------------------------------------------------------------------------
import { findTable, toLines, toMarkdown as ocrMarkdown, toText as ocrText, type Word } from '../src/lib/ocr-layout';

/** Words laid out like the engine reports them: `blocks` of lines, each line [x, text][] at y. */
function words(blocks: [number, [number, string][]][][]): Word[] {
  return blocks.flatMap((lines) => lines.flatMap(([y, ws]) => ws.map(([x, text], i) => ({
    text, confidence: 0.9, left: x, right: x + text.length * 14, top: y, bottom: y + 26, lineStart: i === 0, lineEnd: i === ws.length - 1,
  }))));
}
const line = (y: number, x: number, text: string): [number, [number, string][]] => {
  let at = x;
  return [y, text.split(' ').map((w) => { const r: [number, string] = [at, w]; at += w.length * 14 + 10; return r; })];
};

test('layout: two columns of running text stay columns, not a table', () => {
  const left = [100, 140, 180].map((y, i) => line(y, 50, ['The first column of this article', 'keeps going on the next line here', 'and ends with its last few words'][i]));
  const right = [100, 140, 180].map((y, i) => line(y, 600, ['A second column sits beside it', 'with its own sentences that wrap', 'down the right half of the page'][i]));
  const l = toLines(words([left, right]));
  expect(findTable(l)).toBeNull();
  expect(ocrText(l)).toBe('The first column of this article\nkeeps going on the next line here\nand ends with its last few words\n\nA second column sits beside it\nwith its own sentences that wrap\ndown the right half of the page\n');
});

test('layout: a table read as separate column blocks is joined into rows', () => {
  const head = [line(40, 50, 'Prices this week')];
  const c1 = [100, 140, 180].map((y, i) => line(y, 50, ['Name', 'Tea', 'Coffee'][i]));
  const c2 = [100, 140, 180].map((y, i) => line(y, 400, ['Cost', '2.10', '3.40'][i]));
  const l = toLines(words([head, c1, c2]));
  expect(findTable(l)?.rows).toEqual([['Name', 'Cost'], ['Tea', '2.10'], ['Coffee', '3.40']]);
  expect(ocrText(l)).toBe('Prices this week\n\nName\tCost\nTea\t2.10\nCoffee\t3.40\n');
  expect(ocrMarkdown(l)).toBe('Prices this week\n\n| Name | Cost |\n| --- | --- |\n| Tea | 2.10 |\n| Coffee | 3.40 |\n');
});
