import { statSync } from 'node:fs';
import { test, expect, openTool, download, pdfPages, unzip, FIXTURES as F } from './helpers';

test('merge: reorder then merge', async ({ page }) => {
  await openTool(page, 'merge-pdf');
  await page.setInputFiles('input[type=file]', [F + 'alpha.pdf', F + 'beta.pdf']);
  await page.getByText('8 pages').waitFor();
  await page.getByRole('button', { name: 'Move down' }).first().click(); // beta first
  const { path } = await download(page, () => page.getByRole('button', { name: 'Merge PDFs' }).click());
  const pages = await pdfPages(path);
  expect(pages).toHaveLength(8);
  expect(pages[0]).toBe('612x792r0'); // beta's letter-size page leads
  expect(pages[3]).toBe('595x842r0');
});

test('split: ranges to zip, extract to one file, bad range', async ({ page }) => {
  await openTool(page, 'split-pdf');
  await page.setInputFiles('input[type=file]', F + 'alpha.pdf');
  await page.getByText('Result: 2 PDFs').waitFor();
  let { path } = await download(page, () => page.getByRole('button', { name: 'Split PDF' }).click());
  expect(Object.keys(unzip(path)).filter((n) => n.endsWith('.pdf'))).toHaveLength(2);

  await page.locator('input[type=text]').fill('2, 4-5');
  await page.getByLabel(/Put all selected pages/).check();
  ({ path } = await download(page, () => page.getByRole('button', { name: 'Split PDF' }).click()));
  expect(await pdfPages(path)).toHaveLength(3);

  await page.locator('input[type=text]').fill('9-12');
  await expect(page.locator('.row .error')).toBeVisible();
});

test('organize: rotate, delete, reorder', async ({ page }) => {
  await openTool(page, 'organize-pdf');
  await page.setInputFiles('input[type=file]', F + 'alpha.pdf');
  await expect(page.locator('img[alt^="Page"]')).toHaveCount(5, { timeout: 30_000 });
  await page.getByRole('button', { name: 'Rotate', exact: true }).first().click();
  await page.getByRole('button', { name: 'Delete', exact: true }).nth(1).click();
  await page.getByRole('button', { name: 'Move left' }).last().click();
  const { path } = await download(page, () => page.getByRole('button', { name: 'Save PDF' }).click());
  const pages = await pdfPages(path);
  expect(pages).toHaveLength(4);
  expect(pages.map((p) => p.split('r')[1])).toEqual(['90', '0', '0', '0']);
});

test('compress: every level shrinks the file', async ({ page }) => {
  await openTool(page, 'compress-pdf');
  await page.setInputFiles('input[type=file]', F + 'photos.pdf');
  for (const level of ['Lossless', 'Balanced', 'Strong']) {
    await page.getByRole('button', { name: new RegExp('^' + level) }).click();
    await page.getByRole('button', { name: 'Compress PDF' }).click();
    await page.getByRole('button', { name: 'Download' }).waitFor({ timeout: 60_000 });
  }
  const { path } = await download(page, () => page.getByRole('button', { name: 'Download' }).click());
  expect(statSync(path).size).toBeLessThan(statSync(F + 'photos.pdf').size / 2);
  expect(await pdfPages(path)).toHaveLength(3);
});

test('images to PDF: A4 and fit-to-image', async ({ page }) => {
  await openTool(page, 'images-to-pdf');
  await page.setInputFiles('input[type=file]', [F + 'landscape.jpg', F + 'portrait.webp', F + 'noise.png']);
  let { path } = await download(page, () => page.getByRole('button', { name: 'Create PDF' }).click());
  const a4 = await pdfPages(path);
  expect(a4).toHaveLength(3);
  for (const p of a4) expect(['595x842r0', '842x595r0']).toContain(p);

  await page.getByRole('radio', { name: 'Fit image' }).click();
  ({ path } = await download(page, () => page.getByRole('button', { name: 'Create PDF' }).click()));
  const ratios = (await pdfPages(path)).map((p) => { const [w, h] = p.split('r')[0].split('x').map(Number); return +(w / h).toFixed(2); });
  // Page follows each image's shape (plus a margin): landscape, portrait, landscape.
  expect(ratios.map((r) => r > 1)).toEqual([true, false, true]);
});

test('PDF to images: zip of PNGs', async ({ page }) => {
  await openTool(page, 'pdf-to-images');
  await page.setInputFiles('input[type=file]', F + 'beta.pdf');
  await page.getByRole('button', { name: 'Convert' }).click();
  await page.getByRole('button', { name: 'Download all (ZIP)' }).waitFor({ timeout: 30_000 });
  const { path } = await download(page, () => page.getByRole('button', { name: 'Download all (ZIP)' }).click());
  expect(Object.keys(unzip(path))).toHaveLength(3);
});

test('rotate: click and right-click thumbnails', async ({ page }) => {
  await openTool(page, 'rotate-pdf');
  await page.setInputFiles('input[type=file]', F + 'mixed.pdf');
  await page.locator('.page-thumb img').first().waitFor();
  await page.locator('.page-thumb').first().click();
  await page.locator('.page-thumb').nth(2).click({ button: 'right' });
  const { path } = await download(page, () => page.getByRole('button', { name: /Save rotated/ }).click());
  expect((await pdfPages(path)).map((p) => p.split('r')[1])).toEqual(['90', '90', '270']);
});

test('page numbers and watermark produce PDFs', async ({ page }) => {
  await openTool(page, 'pdf-page-numbers');
  await page.setInputFiles('input[type=file]', F + 'mixed.pdf');
  await page.locator('img[alt^="Preview"]').waitFor();
  let { path } = await download(page, () => page.getByRole('button', { name: /Number 3 pages/ }).click());
  expect(await pdfPages(path)).toHaveLength(3);

  await openTool(page, 'watermark-pdf');
  await page.setInputFiles('input[type=file]', F + 'mixed.pdf');
  await page.locator('img[alt^="Preview"]').waitFor();
  await page.getByRole('radio', { name: 'Tiled' }).click();
  await page.locator('input[type=text]').fill('DRAFT');
  await expect(page.locator('.error')).toHaveCount(0);
  ({ path } = await download(page, () => page.getByRole('button', { name: /Watermark 3 pages/ }).click()));
  expect(await pdfPages(path)).toHaveLength(3);
});

test('PDF to text and metadata', async ({ page }) => {
  await openTool(page, 'pdf-to-text');
  await page.setInputFiles('input[type=file]', F + 'text.pdf');
  await expect(page.locator('textarea')).toHaveValue(/Hello page one[\s\S]*Invoice total 42\.00/);
  await page.locator('input[type=search]').fill('total');
  await expect(page.locator('.tool-root')).toContainText('page 2 (1)');

  await openTool(page, 'pdf-metadata');
  await page.setInputFiles('input[type=file]', F + 'text.pdf');
  await expect(page.locator('#pm-title')).toHaveValue('Secret Plan');
  await expect(page.locator('#pm-author')).toHaveValue('Jane Doe');
  await page.locator('#pm-title').fill('New Title');
  const { PDFDocument } = await import('pdf-lib');
  const { readFileSync } = await import('node:fs');
  let { path } = await download(page, () => page.getByRole('button', { name: 'Save edited PDF' }).click());
  let doc = await PDFDocument.load(readFileSync(path));
  expect([doc.getTitle(), doc.getAuthor()]).toEqual(['New Title', 'Jane Doe']);
  ({ path } = await download(page, () => page.getByRole('button', { name: 'Remove all metadata' }).click()));
  doc = await PDFDocument.load(readFileSync(path), { updateMetadata: false });
  expect([doc.getTitle(), doc.getAuthor(), doc.getPageCount()]).toEqual([undefined, undefined, 2]);
});

test('redact: boxes burn in, the text under them is gone, other pages untouched (TOOL-68)', async ({ page }) => {
  const { readFileSync } = await import('node:fs');
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const textOf = async (path: string) => {
    const doc = await pdfjs.getDocument({ data: new Uint8Array(readFileSync(path)), standardFontDataUrl: 'node_modules/pdfjs-dist/standard_fonts/' }).promise;
    const out: string[] = [];
    for (let i = 1; i <= doc.numPages; i++) out.push((await (await doc.getPage(i)).getTextContent()).items.map((it) => ('str' in it ? it.str : '')).join(' ').trim());
    return out;
  };
  // Every stream in the file, decompressed: the redacted words must not be anywhere in it.
  // pdf-lib writes standard-font text as hex strings, so look for that encoding.
  const { PDFDocument, PDFRawStream, decodePDFRawStream } = await import('pdf-lib');
  const hex = (s: string) => Buffer.from(s, 'latin1').toString('hex').toUpperCase();
  const allContent = async (path: string) => {
    const d = await PDFDocument.load(readFileSync(path));
    let all = '';
    for (const [, obj] of d.context.enumerateIndirectObjects()) {
      if (!(obj instanceof PDFRawStream)) continue;
      try { all += Buffer.from(decodePDFRawStream(obj).decode()).toString('latin1'); } catch { all += Buffer.from(obj.contents).toString('latin1'); }
    }
    return all.toUpperCase();
  };
  expect(await allContent(F + 'alpha.pdf')).toContain(hex('Alpha page 1')); // the check can see the text when it is there

  await openTool(page, 'redact-pdf');
  await page.locator('input[type=file]').setInputFiles(F + 'alpha.pdf');
  await expect(page.getByTestId('rd-page')).toHaveText('Page 1 of 5');

  // search boxes the match on page 3 and jumps there
  await page.locator('#rd-q').fill('PAGE 3');
  await page.getByRole('button', { name: 'Box all matches' }).click();
  await expect(page.getByRole('status')).toContainText('Boxed 1 match on page 3');
  await expect(page.getByTestId('rd-page')).toHaveText('Page 3 of 5');
  await expect(page.locator('.rd-box')).toHaveCount(1);
  // a box can be removed with the keyboard, and search finds nothing that isn't there
  await page.locator('.rd-box').focus();
  await page.keyboard.press('Delete');
  await expect(page.locator('.rd-box')).toHaveCount(0);
  await page.getByRole('button', { name: 'Box all matches' }).click();
  await expect(page.locator('.rd-box')).toHaveCount(1);
  await page.locator('#rd-q').fill('nothing like this');
  await page.getByRole('button', { name: 'Box all matches' }).click();
  await expect(page.getByRole('status')).toContainText('No matches');

  // draw a box by hand over the heading on page 1
  await page.getByRole('button', { name: 'Previous page' }).click();
  await page.getByRole('button', { name: 'Previous page' }).click();
  await expect(page.getByTestId('rd-page')).toHaveText('Page 1 of 5');
  await expect(page.locator('.rd-stage img')).toBeVisible();
  const st = (await page.getByTestId('rd-stage').boundingBox())!;
  await page.mouse.move(st.x + st.width * 0.03, st.y + st.height * 0.04);
  await page.mouse.down();
  await page.mouse.move(st.x + st.width * 0.3, st.y + st.height * 0.08, { steps: 4 });
  await page.mouse.move(st.x + st.width * 0.65, st.y + st.height * 0.13, { steps: 4 });
  await page.mouse.up();
  await expect(page.locator('.rd-box')).toHaveCount(1);
  // a click without a drag doesn't leave a stray box
  await page.mouse.click(st.x + st.width * 0.5, st.y + st.height * 0.6);
  await expect(page.locator('.rd-box')).toHaveCount(1);
  await expect(page.getByRole('button', { name: 'Page 3', exact: true })).toHaveAttribute('aria-pressed', 'false');
  await expect(page.getByRole('button', { name: 'Page 1', exact: true })).toHaveAttribute('aria-pressed', 'true');

  const { path } = await download(page, () => page.getByRole('button', { name: 'Save redacted PDF' }).click());
  await expect(page.locator('.tool-root')).toContainText('2 pages were redacted');
  const text = await textOf(path);
  expect(text).toHaveLength(5);
  expect(text[0]).toBe('');            // heading boxed by hand: gone
  expect(text[2]).toBe('');            // redacted page is an image: no text layer at all
  expect(text[1]).toBe('Alpha page 2'); // untouched pages keep their text
  expect(text[3]).toBe('Alpha page 4');
  expect(text[4]).toBe('Alpha page 5');
  const raw = await allContent(path);
  expect(raw).not.toContain(hex('Alpha page 1'));
  expect(raw).not.toContain(hex('Alpha page 3'));
  expect(raw).toContain(hex('Alpha page 2'));
  const out = await PDFDocument.load(readFileSync(path));
  expect(out.getPageCount()).toBe(5);
  expect(Math.round(out.getPage(0).getWidth())).toBe(595);
  expect(Math.round(out.getPage(0).getHeight())).toBe(842);
});

test('redact: "Box all matches" covers every letter of a match, and not its neighbours', async ({ page }) => {
  const { PDFDocument, StandardFonts, degrees, pushGraphicsState, popGraphicsState, setCharacterSpacing, setWordSpacing, setCharacterSqueeze } = await import('pdf-lib');
  // Runs whose letters differ a lot in width, so a guess from the number of characters is far off.
  const CASES = [
    { text: 'MR WILLIAM HAMMOND, bill still in the till, ID 12345678', q: 'William Hammond' },
    { text: 'Social Security number: 123-45-6789 (filed in full)', q: '123-45-6789' },
    { text: 'The initial bill is still with little Emma Hammond', q: 'emma hammond' },
    { text: 'Patient ID: 4471882, Willowmere Medical Group, MMXWW', q: '4471882', font: StandardFonts.TimesRomanItalic },
    { text: 'illicit little WWWW lilt', q: 'wwww', spacing: 1, word: 6 },
    { text: 'illicit little MMMM lilt', q: 'mmmm', squeeze: 60 },
    { text: 'ill WW ill MM ill WW ill', q: 'ww', n: 2 },
    { text: 'illicit little OMWOMW lilt', q: 'omwomw', turned: true },
  ];
  const SIZE = 14, X = 40, Y = 100, W = 600, H = 400;
  for (const c of CASES) {
    const doc = await PDFDocument.create();
    const font = await doc.embedFont(c.font ?? StandardFonts.Helvetica);
    const p = doc.addPage([W, H]);
    p.pushOperators(pushGraphicsState(), setCharacterSpacing(c.spacing ?? 0), setWordSpacing(c.word ?? 0), setCharacterSqueeze(c.squeeze ?? 100));
    p.drawText(c.text, { x: X, y: Y, size: SIZE, font, rotate: degrees(c.turned ? 90 : 0) });
    p.pushOperators(popGraphicsState());
    /** Where a piece of the text starts or ends, from the font's own widths. */
    const upTo = (n: number) => { const s = c.text.slice(0, n); return ([...s].reduce((w, ch) => w + font.widthOfTextAtSize(ch, SIZE), 0) + n * (c.spacing ?? 0) + (s.split(' ').length - 1) * (c.word ?? 0)) * ((c.squeeze ?? 100) / 100); };
    await openTool(page, 'redact-pdf');
    await page.locator('input[type=file]').setInputFiles({ name: 'case.pdf', mimeType: 'application/pdf', buffer: Buffer.from(await doc.save()) });
    await page.locator('#rd-q').fill(c.q);
    await page.getByRole('button', { name: 'Box all matches' }).click();
    await expect(page.locator('.rd-box'), c.q).toHaveCount(c.n ?? 1);
    const boxes = await page.locator('.rd-box').evaluateAll((els) => els.map((el) => {
      const r = el.getBoundingClientRect(), s = el.closest('[data-testid=rd-stage]')!.getBoundingClientRect();
      return { x: (r.x - s.x) / s.width, y: (r.y - s.y) / s.height, w: r.width / s.width, h: r.height / s.height };
    }));
    const low = c.text.toLowerCase();
    for (let i = low.indexOf(c.q.toLowerCase()), k = 0; i >= 0; i = low.indexOf(c.q.toLowerCase(), i + c.q.length), k++) {
      const from = upTo(i), to = upTo(i + c.q.length) - (c.spacing ?? 0) * ((c.squeeze ?? 100) / 100);
      // Along the text: across the page, or up it when turned.
      const [b0, b1] = c.turned ? [H * (1 - boxes[k].y - boxes[k].h) - Y, H * (1 - boxes[k].y) - Y] : [boxes[k].x * W - X, (boxes[k].x + boxes[k].w) * W - X];
      expect(b0, `${c.q}: start`).toBeLessThanOrEqual(from - 0.5);
      expect(b1, `${c.q}: end`).toBeGreaterThanOrEqual(to + 0.5);
      expect(b0, `${c.q}: not much before it`).toBeGreaterThan(from - 4);
      expect(b1, `${c.q}: not much after it`).toBeLessThan(to + 4);
    }
  }
});

test('redact: "Box all matches" finds a match drawn in pieces or going on to the next line', async ({ page }) => {
  const { PDFDocument, StandardFonts } = await import('pdf-lib');
  const doc = await PDFDocument.create();
  const [plain, bold] = [await doc.embedFont(StandardFonts.Helvetica), await doc.embedFont(StandardFonts.HelveticaBold)];
  const p = doc.addPage([600, 400]);
  // "Will" + "iam" in two fonts, then the surname on the next line.
  p.drawText('Dear Will', { x: 40, y: 300, size: 14, font: plain });
  p.drawText('iam', { x: 40 + plain.widthOfTextAtSize('Dear Will', 14), y: 300, size: 14, font: bold });
  p.drawText('Hammond, hello', { x: 40, y: 282, size: 14, font: plain });
  await openTool(page, 'redact-pdf');
  await page.locator('input[type=file]').setInputFiles({ name: 'pieces.pdf', mimeType: 'application/pdf', buffer: Buffer.from(await doc.save()) });
  await page.locator('#rd-q').fill('william hammond');
  await page.getByRole('button', { name: 'Box all matches' }).click();
  await expect(page.locator('.rd-box')).toHaveCount(3);
  await page.locator('#rd-q').fill('dear hammond');
  await page.getByRole('button', { name: 'Box all matches' }).click();
  await expect(page.getByText(/No matches in the text layer/)).toBeVisible();
});
