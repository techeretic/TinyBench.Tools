// Make your own flow (#53): steps of any kind in one flow, saved in the browser.
import { readFileSync } from 'node:fs';
import { PDFDocument } from 'pdf-lib';
import { test, expect, openFlow, openTool, download, pdfPages, imageSize, unzip, FIXTURES as F } from './helpers';
import {
  STEP_KINDS, canAdd, chainError, decodeShare, encodeShare, fits, flowSummary, inputOf, limitsFor, loadSaved, makeStep,
  openRecipe, outputName, outputOf, parseRecipe, recipeJson, saveRecipe, deleteRecipe, starters, STORAGE_KEY,
} from '../src/lib/own-flow';
import { STEP_KINDS as IMAGE_KINDS } from '../src/lib/flow';
import { STEP_KINDS as PDF_KINDS } from '../src/lib/pdf-flow';

type Page = import('@playwright/test').Page;
const viaLink = async (page: Page, recipe: Record<string, unknown>) => {
  await page.goto('/flows/make-your-own/#' + encodeShare(parseRecipe(recipe)), { waitUntil: 'networkidle' });
  await page.waitForFunction(() => !document.querySelector('.tool-loading'));
};
const drop = (page: Page, files: Parameters<Page['setInputFiles']>[1]) => page.setInputFiles('.dropzone input[type=file]', files);
const add = async (page: Page, name: string) => { await page.getByLabel('Add a step').selectOption({ label: name }); await page.getByRole('button', { name: 'Add step' }).click(); };

test('recipes: every step is checked, and only steps that fit can follow each other', () => {
  // Every step of Image Flows and PDF Flows is a step here, under its kind of file.
  for (const k of IMAGE_KINDS) expect(STEP_KINDS).toContain(`image.${k}`);
  for (const k of PDF_KINDS) expect(STEP_KINDS).toContain(`pdf.${k}`);
  for (const k of STEP_KINDS) {
    const s = makeStep(k);
    expect(s.kind).toBe(k);
    expect(parseRecipe({ steps: [recipeJson({ v: 1, name: 'x', steps: [s], output: { pattern: '{name}' } }).steps[0]] }).steps[0].options, k).toEqual(s.options);
  }

  const r = parseRecipe({
    v: 1, name: '  ', output: { pattern: '{name}-{n}' },
    steps: [
      { kind: 'image.resize', options: { w: -5, h: 'big' } },
      { kind: 'future.step' },
      { kind: 'image.to-pdf', options: { size: 'huge', margin: 7 } },
      { kind: 'pdf.to-text', options: { markers: 'yes' } },
      { kind: 'text.replace', options: { find: 'a'.repeat(900), regex: 1 } },
      { kind: 'text.clean', options: { on: ['sort', 'explode', 'trim'] } },
      { kind: 'image.resize' }, // text can't go into an image step: the flow stops before it
      { kind: 'text.case' },
    ],
  });
  expect(r.name).toBe('Untitled flow');
  expect(r.steps.map((s) => s.kind)).toEqual(['image.resize', 'image.to-pdf', 'pdf.to-text', 'text.replace', 'text.clean']);
  expect(r.steps[0].options).toEqual({ w: 0, h: 2048 });
  expect(r.steps[1].options).toEqual({ size: 'a4', orient: 'auto', margin: 24 });
  expect(r.steps[2].options).toEqual({ markers: false });
  expect(r.steps[3].options).toMatchObject({ regex: false, matchCase: false });
  expect((r.steps[3].options as { find: string }).find).toHaveLength(500);
  expect(r.steps[4].options).toEqual({ on: ['trim', 'sort'] });
  expect(() => parseRecipe({ v: 2, steps: [] })).toThrow(/newer version/);
  expect(() => parseRecipe('nope')).toThrow(/not a flow made with/);

  expect(fits(null, 'text.clean')).toBe(true);
  expect(fits('image.resize', 'image.to-pdf')).toBe(true);
  expect(fits('image.to-pdf', 'pdf.merge')).toBe(true);
  expect(fits('image.to-pdf', 'image.resize')).toBe(false);
  expect(fits('pdf.to-images', 'image.convert')).toBe(true); // not the last step here, unlike in PDF Flows
  expect(fits('pdf.to-text', 'text.case')).toBe(true);
  for (const k of STEP_KINDS) expect(fits('pdf.protect', k), k).toBe(false);
  const steps = [makeStep('image.resize'), makeStep('pdf.rotate')];
  expect(chainError(steps)).toBe('“Rotate” can’t come after “Resize”. Move or remove one of them.');
  expect(canAdd([makeStep('pdf.to-images')], 'image.compress')).toBe(true);
  expect(inputOf(r.steps)).toBe('image');
  expect(outputOf(r.steps)).toBe('text');
  expect(inputOf([])).toBeNull();
  expect(limitsFor([makeStep('pdf.merge')]).files).toBe(20);
  expect(limitsFor([makeStep('text.case')]).files).toBe(50);

  // A file or link that would lose a step, or whose steps don't fit, is refused.
  expect(() => openRecipe({ steps: [{ kind: 'image.strip' }, { kind: 'future.step' }] })).toThrow(/doesn’t know/);
  expect(() => openRecipe({ steps: [{ kind: 'pdf.protect' }, { kind: 'pdf.rotate' }] })).toThrow(/can’t come after “Protect”/);
  expect(() => openRecipe({ steps: Array(21).fill({ kind: 'text.case' }) })).toThrow(/more than 20 steps/);

  const back = decodeShare('#' + encodeShare(starters()[1]))!;
  expect(back.name).toBe('PDF pages to web images');
  expect(back.steps.map((s) => s.kind)).toEqual(['pdf.to-images', 'image.resize', 'image.convert', 'image.compress']);
  expect(decodeShare('#open=My%20flow')).toBeNull();
  expect(() => decodeShare('#r=bm90IGpzb24')).toThrow(/damaged/);
  for (const s of starters()) expect(chainError(s.steps), s.name).toBeNull();

  expect(outputName('{name}-{n}', 'Report', 2, 'pdf')).toBe('Report-2.pdf');
  expect(outputName('', 'a/b', 1, 'txt')).toBe('a-b.txt');

  // What the page says before a run: photo details, joining, the password.
  expect(flowSummary(starters()[0].steps)).toBe('Photo details (camera, date, location) are removed. All files become one PDF.');
  expect(flowSummary([makeStep('image.resize')])).toMatch(/^Camera details, including the location, are kept/);
  expect(flowSummary([makeStep('pdf.protect')])).toMatch(/type a password/);
  expect(flowSummary([makeStep('text.case')])).toBe('');
});

test('saved flows: kept under their name, in their own place, never with a password', () => {
  const data = new Map<string, string>();
  const storage = { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v) };
  const flow = parseRecipe({ name: 'Scans', steps: [{ kind: 'pdf.to-images' }, { kind: 'image.watermark', options: { text: '© Your name' } }] });
  saveRecipe(storage, flow);
  saveRecipe(storage, parseRecipe({ name: 'Locked', steps: [{ kind: 'pdf.protect', options: { password: 'hunter2' } }] }));
  saveRecipe(storage, { ...flow, name: 'scans', steps: flow.steps.slice(0, 1) }); // the same name: replaces it
  expect([...data.keys()]).toEqual([STORAGE_KEY]);
  expect(STORAGE_KEY).toBe('tb-own-flows');
  expect(data.get(STORAGE_KEY)).not.toContain('hunter2');
  expect(loadSaved(storage).map((r) => [r.name, r.steps.length])).toEqual([['scans', 1], ['Locked', 1]]);
  expect(deleteRecipe(storage, 'scans').map((r) => r.name)).toEqual(['Locked']);
  data.set(STORAGE_KEY, 'not json');
  expect(loadSaved(storage)).toEqual([]);
  expect(loadSaved(null)).toEqual([]);
});

test('steps of one flow never share an id, whatever made them', () => {
  // Image Flows and PDF Flows count their steps apart, so their ids could meet in one flow.
  const kinds = ['pdf.rotate', 'pdf.watermark', 'pdf.page-numbers', 'pdf.compress', 'pdf.to-images', 'image.resize', 'image.convert', 'image.to-pdf', 'pdf.compress', 'pdf.protect'];
  for (let i = 0; i < 300; i++) {
    const ids = openRecipe({ steps: kinds.map((kind) => ({ kind })) }).steps.map((x) => x.id);
    expect(new Set(ids).size).toBe(ids.length);
  }
  const made = STEP_KINDS.map((k) => makeStep(k).id);
  expect(new Set(made).size).toBe(made.length);
});

test('saving or deleting one flow leaves the others exactly as they are stored', () => {
  const data = new Map<string, string>();
  const storage = { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v) };
  // From a newer version of the page, with a step this one doesn't know, and not a flow at all.
  const others = [
    { v: 2, name: 'Newer', steps: [{ kind: 'image.strip' }] },
    { v: 1, name: 'Has future', steps: [{ kind: 'image.strip', options: { what: 'all' } }, { kind: 'image.future' }, { kind: 'image.to-pdf' }], output: { pattern: '{name}' } },
    'junk',
  ];
  data.set(STORAGE_KEY, JSON.stringify(others));
  saveRecipe(storage, parseRecipe({ name: 'Mine', steps: [{ kind: 'text.case' }] }));
  expect(JSON.parse(data.get(STORAGE_KEY)!).slice(1)).toEqual(others);
  deleteRecipe(storage, 'Mine');
  expect(JSON.parse(data.get(STORAGE_KEY)!)).toEqual(others);
  deleteRecipe(storage, 'Has future');
  expect(JSON.parse(data.get(STORAGE_KEY)!)).toEqual([others[0], others[2]]);
});

test('a flow from a link or a file with a pattern that can’t work is refused', () => {
  const bad = (find: string) => () => openRecipe({ steps: [{ kind: 'text.replace', options: { find, regex: true } }] });
  expect(bad('a(')).toThrow(/regular expression has a mistake/);
  expect(bad('a'.repeat(499) + '()')).toThrow(/regular expression has a mistake/); // cut at 500 letters, it no longer closes
  expect(openRecipe({ steps: [{ kind: 'text.replace', options: { find: 'a(', regex: false } }] }).steps).toHaveLength(1);
  expect(() => parseRecipe({ v: '2', steps: [] })).toThrow(/newer version/);
});

test('running flows of every kind asks no other site for anything', async ({ page, baseURL }) => {
  const home = new URL(baseURL!).origin;
  const outside: string[] = [];
  page.on('request', (r) => { if (/^(https?|wss?):/.test(r.url()) && new URL(r.url()).origin !== home) outside.push(r.url()); });
  await viaLink(page, { name: 'Round', steps: [{ kind: 'pdf.to-images', options: { format: 'png', dpi: 72 } }, { kind: 'image.resize', options: { w: 200, h: 200 } }, { kind: 'image.convert', options: { format: 'image/webp' } }, { kind: 'image.to-pdf' }, { kind: 'pdf.compress' }, { kind: 'pdf.protect' }] });
  await drop(page, [F + 'beta.pdf', F + 'alpha.pdf']);
  await page.getByLabel(/Password for the Protect step/).fill('pw');
  await page.getByRole('button', { name: 'Run on 2 files' }).click();
  await expect(page.getByRole('status')).toHaveText('Done: 1 result.');
  // One PDF from all the files: named after the first file dropped, not after its first page.
  await expect(page.getByTestId('flow-results')).toContainText('beta.pdf');
  await viaLink(page, { name: 'Words', steps: [{ kind: 'pdf.to-text' }, { kind: 'text.replace', options: { find: '\\s+', replace: ' ', regex: true } }, { kind: 'text.case', options: { to: 'upper' } }, { kind: 'text.clean', options: { on: ['trim'] } }] });
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForFunction(() => !document.querySelector('.tool-loading'));
  await drop(page, F + 'alpha.pdf');
  await page.getByRole('button', { name: 'Run on 1 file' }).click();
  await expect(page.getByRole('status')).toHaveText('Done: 1 result.');
  expect(outside).toEqual([]);
});

test('builds a flow from nothing: the first step decides what it takes, and only fitting steps are offered', async ({ page }) => {
  await openFlow(page, 'make-your-own');
  await expect(page.getByLabel('Flow name')).toHaveValue('Untitled flow');
  await expect(page.getByText('Add a first step.')).toBeVisible();
  await expect(page.locator('.dropzone')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Save', exact: true })).toBeDisabled();
  const option = (name: string) => page.getByLabel('Add a step').locator('option', { hasText: new RegExp(`^${name}$`) });

  await add(page, 'PDF to images');
  await expect(page.locator('.flow-step')).toHaveCount(1);
  await expect(page.locator('.flow-io').first()).toHaveText('PDF → Images');
  await expect(page.getByTestId('flow-next')).toHaveText('After “PDF to images”, the next step gets: Images.');
  await expect(option('Resize')).toBeEnabled();
  await expect(option('Merge')).toBeDisabled();
  await expect(option('Change case')).toBeDisabled();
  await expect(page.getByText('Drop PDFs here')).toBeVisible();

  await add(page, 'Resize');
  await add(page, 'Images to PDF');
  await add(page, 'Protect');
  await expect(page.getByRole('status')).toHaveText('Protect added as step 4.');
  await expect(page.getByTestId('flow-next')).toHaveText('“Protect” is the last step, so nothing can be added after it.');
  await expect(page.getByRole('button', { name: 'Add step' })).toBeDisabled();
  await expect(page.locator('.flow-io')).toHaveText(['PDF → Images', 'Images → Images', 'Images → PDF', 'PDF → Protected PDF']);

  // A move that would break the order doesn't break the page: it says what is wrong, and Run waits.
  await page.locator('.flow-steps li').nth(1).getByRole('button', { name: 'Move Resize up' }).click();
  await expect(page.locator('.error')).toHaveText('“PDF to images” can’t come after “Resize”. Move or remove one of them.');
  await expect(page.getByRole('button', { name: 'Save', exact: true })).toBeDisabled();
  await page.locator('.flow-steps li').first().getByRole('button', { name: 'Move Resize down' }).click();
  await expect(page.locator('.error')).toHaveCount(0);
});

test('PDF pages become images, are resized, and go back into one numbered PDF', async ({ page }) => {
  await viaLink(page, {
    name: 'Round trip', output: { pattern: '{name}-small' }, steps: [
      { kind: 'pdf.to-images', options: { format: 'jpg', dpi: 72 } },
      { kind: 'image.resize', options: { w: 300, h: 300 } },
      { kind: 'image.to-pdf', options: { size: 'fit', orient: 'auto', margin: 0 } },
      { kind: 'pdf.page-numbers', options: {} },
    ],
  });
  await expect(page.getByRole('status')).toHaveText('Loaded the shared flow “Round trip”. Drop files, then press Run.');
  await drop(page, [F + 'alpha.pdf', F + 'beta.pdf']);
  await page.getByRole('button', { name: 'Run on 2 files' }).click();
  await expect(page.getByRole('status')).toHaveText('Done: 1 result.');
  await expect(page.getByTestId('flow-results')).toContainText('1 result · PDF');
  const { path, name } = await download(page, () => page.getByRole('button', { name: 'Download', exact: true }).first().click());
  expect(name).toBe('alpha-small.pdf'); // the first file's name, as the page says
  const pages = await pdfPages(path);
  expect(pages).toHaveLength(8); // 5 + 3 pages, each now an image
  expect(pages[0]).toBe('212x300r0');
});

test('photos go into one PDF without their photo details', async ({ page }) => {
  await openFlow(page, 'make-your-own');
  await page.getByLabel('Load a flow').selectOption({ label: 'Photos to one PDF' });
  await expect(page.getByLabel('Flow name')).toHaveValue('Photos to one PDF');
  await expect(page.locator('.flow-step')).toHaveCount(3);
  await drop(page, [F + 'gps.jpg', F + 'landscape.jpg', F + 'alpha.pdf']);
  await expect(page.locator('.error')).toHaveText('1 file is not what this flow takes and was left out.');
  await page.getByRole('button', { name: 'Run on 2 files' }).click();
  await expect(page.getByRole('status')).toHaveText('Done: 1 result.');
  const { path, name } = await download(page, () => page.getByRole('button', { name: 'Download', exact: true }).first().click());
  expect(name).toBe('gps.pdf');
  expect(await pdfPages(path)).toHaveLength(2);
  expect(readFileSync(path).toString('latin1')).not.toMatch(/Exif\0\0/); // the photos' details didn't come along
  // Without the step that removes them, they do: the page says so.
  await page.locator('.flow-steps li').first().getByRole('button', { name: /^Remove Remove photo details$/ }).click();
  await expect(page.getByText('Camera details, including the location, are kept')).toBeVisible();
  // Removing a step leaves the keyboard where it was: on the step now in its place.
  await expect(page.locator('.flow-steps li').first().getByRole('button', { name: 'Remove Resize' })).toBeFocused();
});

test('photos straight into a PDF: said to keep their details, turned the right way up, and one bad file doesn’t stop the rest', async ({ page }) => {
  await viaLink(page, { name: 'Album', steps: [{ kind: 'image.to-pdf', options: { size: 'fit', orient: 'auto', margin: 0 } }] });
  await expect(page.getByText('Photos go into the PDF with their photo details (camera, date, location). Add “Remove photo details” before it to leave them out.')).toBeVisible();
  // The same photo, stored on its side as a phone does: a tag says to turn it (after the 20 bytes of its JFIF header).
  const photo = readFileSync(F + 'landscape.jpg');
  const tagged = (turn: number) => Buffer.concat([photo.subarray(0, 20), Buffer.from([0xff, 0xe1, 0, 34, 0x45, 0x78, 0x69, 0x66, 0, 0, 0x4d, 0x4d, 0, 0x2a, 0, 0, 0, 8, 0, 1, 0x01, 0x12, 0, 3, 0, 0, 0, 1, 0, turn, 0, 0, 0, 0, 0, 0]), photo.subarray(20)]);
  await drop(page, [
    { name: 'gps.jpg', mimeType: 'image/jpeg', buffer: readFileSync(F + 'gps.jpg') },
    { name: 'not-a-photo.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('this is not a photo') },
    { name: 'flat.jpg', mimeType: 'image/jpeg', buffer: tagged(1) },
    { name: 'turned.jpg', mimeType: 'image/jpeg', buffer: tagged(6) },
  ]);
  await page.getByRole('button', { name: 'Run on 4 files' }).click();
  await expect(page.getByRole('status')).toHaveText('Done: 1 result, 1 failed.');
  await expect(page.getByTestId('flow-failures')).toHaveText(/not-a-photo\.jpg: This file could not be read, so it was left out\. The others were joined\./);
  const { path } = await download(page, () => page.getByRole('button', { name: 'Download', exact: true }).first().click());
  const pages = await pdfPages(path);
  expect(pages).toHaveLength(3);
  const [w, h] = pages[1].split(/[xr]/).map(Number);
  expect(w).toBeGreaterThan(h); // as it is stored
  expect(pages[2]).toBe(`${h}x${w}r0`); // the one on its side: upright, not a wide page
  expect(readFileSync(path).toString('latin1')).toMatch(/Exif\0\0/); // the upright photo went in as it is, details and all, as the page said
});

test('another flow is not opened over unsaved changes without a yes', async ({ page }) => {
  await openFlow(page, 'make-your-own');
  await page.getByLabel('Load a flow').selectOption({ label: 'Photos to one PDF' }); // nothing to lose yet: opens at once
  await expect(page.locator('.flow-step')).toHaveCount(3);
  await add(page, 'Rotate');
  await page.getByLabel('Load a flow').selectOption({ label: 'Clean text from PDFs' });
  await expect(page.getByTestId('flow-unsaved')).toContainText('has changes that are not saved. Opening “Clean text from PDFs” replaces it.');
  await expect(page.locator('.flow-step')).toHaveCount(4);
  await page.getByRole('button', { name: 'Keep working on mine' }).click();
  await expect(page.getByTestId('flow-unsaved')).toHaveCount(0);
  await expect(page.locator('.flow-step')).toHaveCount(4);
  const importer = page.locator('input[type=file][accept^=".json"]');
  await importer.setInputFiles({ name: 'x.flow.json', mimeType: 'application/json', buffer: Buffer.from('{"name":"From a file","steps":[{"kind":"text.case"}]}') });
  await expect(page.getByTestId('flow-unsaved')).toContainText('Opening “From a file” replaces it.');
  await page.getByRole('button', { name: 'Open it' }).click();
  await expect(page.getByRole('status')).toHaveText('Imported “From a file” with 1 step.');
  await expect(page.locator('.flow-step')).toHaveCount(1);
  // Saved: nothing unsaved, so the next one opens at once.
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await page.getByLabel('Load a flow').selectOption({ label: 'Photos to one PDF' });
  await expect(page.locator('.flow-step')).toHaveCount(3);
});

test('text files keep their byte order mark and their line ends, and a document is not taken for text', async ({ page }) => {
  await viaLink(page, { name: 'Tidy', steps: [{ kind: 'text.clean', options: { on: ['trim', 'empty'] } }, { kind: 'text.case', options: { to: 'upper' } }] });
  await drop(page, [
    { name: 'win.txt', mimeType: 'text/plain', buffer: Buffer.from('\uFEFF  one \r\n\r\ntwo\r\n') },
    { name: 'report.docx', mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', buffer: Buffer.from('PK') },
  ]);
  await expect(page.locator('.error')).toHaveText('1 file is not what this flow takes and was left out.');
  await page.getByRole('button', { name: 'Run on 1 file' }).click();
  await expect(page.getByRole('status')).toHaveText('Done: 1 result.');
  const { path } = await download(page, () => page.getByRole('button', { name: 'Download', exact: true }).first().click());
  expect(readFileSync(path, 'utf8')).toBe('\uFEFFONE\r\nTWO');
});

test('PDF text is taken out and cleaned, and a failing file is reported', async ({ page }) => {
  await viaLink(page, {
    name: 'Words', steps: [
      { kind: 'pdf.to-text', options: { markers: true } },
      { kind: 'text.replace', options: { find: 'page (\\d)', replace: 'p.$1', regex: true, matchCase: true } },
      { kind: 'text.case', options: { to: 'upper' } },
      { kind: 'text.clean', options: { on: ['empty'] } },
    ],
  });
  await drop(page, [{ name: 'alpha.pdf', mimeType: 'application/pdf', buffer: readFileSync(F + 'alpha.pdf') }, { name: 'broken.pdf', mimeType: 'application/pdf', buffer: Buffer.from('not a pdf') }]);
  await page.getByRole('button', { name: 'Run on 2 files' }).click();
  await expect(page.getByRole('status')).toHaveText('Done: 1 result, 1 failed.');
  await expect(page.getByTestId('flow-failures')).toContainText('broken.pdf');
  const { path, name } = await download(page, () => page.getByRole('button', { name: 'Download', exact: true }).first().click());
  expect(name).toBe('alpha.txt');
  expect(readFileSync(path, 'utf8')).toBe(['--- PAGE 1 ---', 'ALPHA P.1', '--- PAGE 2 ---', 'ALPHA P.2', '--- PAGE 3 ---', 'ALPHA P.3', '--- PAGE 4 ---', 'ALPHA P.4', '--- PAGE 5 ---', 'ALPHA P.5'].join('\n'));
});

test('text files keep their kind, and several results download as a ZIP', async ({ page }) => {
  await viaLink(page, { name: 'Tidy: lists', output: { pattern: '{n}-{name}' }, steps: [{ kind: 'text.clean', options: { on: ['trim', 'empty', 'dedupe', 'sort'] } }] });
  await drop(page, [
    { name: 'fruit.csv', mimeType: 'text/csv', buffer: Buffer.from(' pear \n\napple\npear\n') },
    { name: 'notes.md', mimeType: 'text/markdown', buffer: Buffer.from('b\r\na\r\n') },
    { name: 'photo.bin', mimeType: 'application/octet-stream', buffer: Buffer.from([0xff, 0xfe, 0x00]) },
  ]);
  await page.getByRole('button', { name: 'Run on 2 files' }).click();
  await expect(page.getByRole('status')).toHaveText('Done: 2 results.');
  const zip = await download(page, () => page.getByRole('button', { name: 'Download all (ZIP)' }).click());
  expect(zip.name).toBe('tidy-lists.zip');
  const files = unzip(zip.path);
  expect(Object.keys(files).sort()).toEqual(['1-fruit.csv', '2-notes.md']);
  expect(Buffer.from(files['1-fruit.csv']).toString()).toBe('apple\npear');
  expect(Buffer.from(files['2-notes.md']).toString()).toBe('a\r\nb'); // its lines end as they did
});

test('PDF pages to web images with the starter', async ({ page }) => {
  await openFlow(page, 'make-your-own');
  await page.getByLabel('Load a flow').selectOption({ label: 'PDF pages to web images' });
  await drop(page, F + 'beta.pdf');
  await page.getByRole('button', { name: 'Run on 1 file' }).click();
  await expect(page.getByRole('status')).toHaveText('Done: 3 results.');
  const zip = await download(page, () => page.getByRole('button', { name: 'Download all (ZIP)' }).click());
  const files = unzip(zip.path);
  expect(Object.keys(files).sort()).toEqual(['beta-page-001.webp', 'beta-page-002.webp', 'beta-page-003.webp']);
  expect(imageSize(files['beta-page-001.webp'])).toMatchObject({ type: 'webp', h: 1600 });
});

test('protects with a password typed for the run, which is in no saved or shared flow', async ({ page }) => {
  await viaLink(page, { name: 'Locked', steps: [{ kind: 'pdf.merge' }, { kind: 'pdf.protect', options: { print: true, copy: false, edit: false } }] });
  await drop(page, [F + 'alpha.pdf', F + 'beta.pdf']);
  await expect(page.getByRole('button', { name: 'Run on 2 files' })).toBeDisabled();
  await page.getByLabel(/Password for the Protect step/).fill('correct horse');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await page.getByRole('button', { name: 'Run on 2 files' }).click();
  await expect(page.getByRole('status')).toHaveText('Done: 1 result.');
  const { path } = await download(page, () => page.getByRole('button', { name: 'Download', exact: true }).first().click());
  expect(readFileSync(path).toString('latin1')).toMatch(/\/Encrypt\s/);
  await expect(PDFDocument.load(readFileSync(path))).rejects.toThrow(/encrypt/i);
  await expect(page.getByLabel(/Password for the Protect step/)).toHaveValue('');
  expect(await page.evaluate(() => JSON.stringify({ ...localStorage }))).not.toContain('correct horse');
  // It opens with the password that was typed, and only with it: both files' pages are in it.
  await openTool(page, 'unlock-pdf');
  await page.setInputFiles('input[type=file]', path);
  await page.locator('#up-pw').fill('wrong horse');
  await page.getByRole('button', { name: 'Unlock PDF' }).click();
  await expect(page.getByRole('alert')).toContainText('not correct');
  await page.locator('#up-pw').fill('correct horse');
  await page.locator('#up-pw').press('Enter');
  const unlocked = await download(page, () => page.locator('.result-card').getByRole('button', { name: 'Download' }).click());
  expect(await pdfPages(unlocked.path)).toHaveLength(8);
});

test('a flow is saved in the browser, is there after a reload, and opens from a link by its name', async ({ page }) => {
  await openFlow(page, 'make-your-own');
  await add(page, 'Change case');
  await add(page, 'Clean up lines');
  await page.getByLabel('Flow name').fill('My tidy text');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByRole('status')).toHaveText('Saved “My tidy text” on this device.');
  const stored = JSON.parse((await page.evaluate(() => localStorage.getItem('tb-own-flows')))!);
  expect(stored).toEqual([{ v: 1, name: 'My tidy text', steps: [{ kind: 'text.case', options: { to: 'lower' } }, { kind: 'text.clean', options: { on: ['trim', 'empty'] } }], output: { pattern: '{name}' } }]);

  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForFunction(() => !document.querySelector('.tool-loading'));
  await expect(page.locator('.flow-step')).toHaveCount(0); // a new flow, until one is chosen
  await page.getByLabel('Load a flow').selectOption({ label: 'My tidy text' });
  await expect(page.locator('.flow-step')).toHaveCount(2);

  await openFlow(page, 'make-your-own', '#open=My%20tidy%20text');
  await expect(page.getByLabel('Flow name')).toHaveValue('My tidy text');
  await expect(page.locator('.flow-step')).toHaveCount(2);
  await page.getByRole('button', { name: 'Delete saved' }).click();
  await expect(page.getByTestId('flow-ask')).toHaveText('Press “Delete saved” again to remove “My tidy text” from this browser.');
  expect(JSON.parse((await page.evaluate(() => localStorage.getItem('tb-own-flows')))!)).toHaveLength(1); // asked first
  await page.getByRole('button', { name: 'Delete saved' }).click();
  await expect(page.getByRole('status')).toHaveText('Deleted “My tidy text” from this device.');
  expect(await page.evaluate(() => localStorage.getItem('tb-own-flows'))).toBe('[]');
  expect(new URL(page.url()).hash).toBe(''); // the link to it is gone too

  await page.goto('about:blank');
  await openFlow(page, 'make-your-own', '#open=Gone');
  await expect(page.locator('.error')).toHaveText('“Gone” is not saved in this browser any more.');
  await page.goto('about:blank');
  await openFlow(page, 'make-your-own', '#open=%E0%A4%A'); // a name that can't be read: said, not ignored
  await expect(page.locator('.error')).toContainText('is not saved in this browser any more.');
});

test('saving never quietly replaces another flow, and the Share button copies a link that opens the same flow', async ({ page, context, baseURL }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await openFlow(page, 'make-your-own');
  const save = page.getByRole('button', { name: 'Save', exact: true });
  const stored = async () => (JSON.parse((await page.evaluate(() => localStorage.getItem('tb-own-flows'))) ?? '[]') as { name: string; steps: unknown[] }[]).map((r) => [r.name, r.steps.length]);
  for (const step of ['Change case', 'Clean up lines', 'Find and replace']) await add(page, step);
  await save.click(); // with the name every new flow starts with
  await save.click(); // the flow that is open: saved again without being asked
  await expect(page.getByTestId('flow-ask')).toHaveCount(0);
  expect(await stored()).toEqual([['Untitled flow', 3]]);

  // A second new flow with the same name, in other letters: asked before it replaces the first.
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForFunction(() => !document.querySelector('.tool-loading'));
  await add(page, 'Resize');
  await page.getByLabel('Flow name').fill('untitled FLOW');
  await save.click();
  await expect(page.getByTestId('flow-ask')).toHaveText('Another flow is saved as “Untitled flow”. Press “Save” again to replace it, or change the name.');
  expect(await stored()).toEqual([['Untitled flow', 3]]);
  await page.getByLabel('Flow name').fill('Small photos'); // another name: no question
  await expect(page.getByTestId('flow-ask')).toHaveCount(0);
  await save.click();
  expect(await stored()).toEqual([['Small photos', 1], ['Untitled flow', 3]]);
  await page.getByLabel('Flow name').fill('Untitled flow');
  await save.click();
  await save.click(); // pressed again: replaced
  expect(await stored()).toEqual([['Untitled flow', 1], ['Small photos', 1]]);

  await page.getByRole('button', { name: 'Copy share link' }).click();
  const link = await page.evaluate(() => navigator.clipboard.readText());
  expect(link.startsWith(`${new URL(baseURL!).origin}/flows/make-your-own/#r=`)).toBe(true);
  expect(decodeShare(new URL(link).hash)!.steps.map((x) => x.kind)).toEqual(['image.resize']);
  await page.goto('about:blank');
  await page.goto(link, { waitUntil: 'networkidle' });
  await expect(page.locator('.flow-step')).toHaveCount(1);
  await expect(page.getByLabel('Flow name')).toHaveValue('Untitled flow');
});

test('a password typed before other changes is still there, and a scan gives no empty text file', async ({ page }) => {
  await viaLink(page, { name: 'Locked', steps: [{ kind: 'pdf.rotate' }, { kind: 'pdf.protect' }] });
  await drop(page, F + 'alpha.pdf');
  await page.getByLabel(/Password for the Protect step/).fill('correct horse');
  await drop(page, F + 'beta.pdf'); // another file, a setting: the password stays
  await page.locator('.flow-step').first().locator('input, select').first().focus();
  await expect(page.getByLabel(/Password for the Protect step/)).toHaveValue('correct horse');
  await expect(page.getByText('downloads its encryption engine the first time')).toBeVisible();

  await viaLink(page, { name: 'Scan', steps: [{ kind: 'image.to-pdf' }, { kind: 'pdf.to-text' }] });
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForFunction(() => !document.querySelector('.tool-loading'));
  await drop(page, F + 'landscape.jpg');
  await page.getByRole('button', { name: 'Run on 1 file' }).click();
  await expect(page.getByTestId('flow-failures')).toContainText('This PDF has no text in it. It may be a scan.');
  await expect(page.getByTestId('flow-results')).toHaveCount(0);
});

test('exports and imports a flow, and refuses files that are not one', async ({ page }) => {
  await viaLink(page, { name: 'Scan pack', steps: [{ kind: 'image.strip', options: { what: 'location' } }, { kind: 'image.to-pdf' }, { kind: 'pdf.compress' }] });
  const { path, name } = await download(page, () => page.getByRole('button', { name: 'Export JSON' }).click());
  expect(name).toBe('scan-pack.flow.json');
  const json = JSON.parse(readFileSync(path, 'utf8'));
  expect(json.steps.map((s: { kind: string }) => s.kind)).toEqual(['image.strip', 'image.to-pdf', 'pdf.compress']);

  await openFlow(page, 'make-your-own');
  const importer = page.locator('input[type=file][accept^=".json"]');
  await importer.setInputFiles(path);
  await expect(page.getByRole('status')).toHaveText('Imported “Scan pack” with 3 steps.');
  await expect(page.locator('.flow-step')).toHaveCount(3);
  await importer.setInputFiles({ name: 'x.json', mimeType: 'application/json', buffer: Buffer.from('{"steps":[{"kind":"image.strip"},{"kind":"pdf.rotate"}]}') });
  await expect(page.locator('.error')).toHaveText('“Rotate” can’t come after “Remove photo details”. Move or remove one of them.');
  await importer.setInputFiles({ name: 'x.json', mimeType: 'application/json', buffer: Buffer.from('{"v":1,"name":"Image","steps":[{"kind":"resize"}]}') });
  await expect(page.locator('.error')).toContainText('doesn’t know');
  await expect(page.locator('.flow-step')).toHaveCount(3); // what was open is still there
});

test('caps a batch, cancels a run, and fits a phone', async ({ page }) => {
  await viaLink(page, { name: 'Turn', steps: [{ kind: 'pdf.rotate' }] });
  const pdf = readFileSync(F + 'alpha.pdf');
  await drop(page, Array.from({ length: 21 }, (_, i) => ({ name: `f${i}.pdf`, mimeType: 'application/pdf', buffer: pdf })));
  await expect(page.locator('.error')).toHaveText('At most 20 files at a time.');
  // A pattern that never ends on this text (the kind a shared link could carry): it runs off the
  // page's thread, so Cancel still works and stops it.
  await viaLink(page, { name: 'Stuck', steps: [{ kind: 'text.case', options: { to: 'lower' } }, { kind: 'text.replace', options: { find: '(a+)+$', replace: '', regex: true } }] });
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForFunction(() => !document.querySelector('.tool-loading'));
  await drop(page, [{ name: 'ok.txt', mimeType: 'text/plain', buffer: Buffer.from('fine') }, { name: 'stuck.txt', mimeType: 'text/plain', buffer: Buffer.from('A'.repeat(60) + 'b') }]);
  await page.getByRole('button', { name: 'Run on 2 files' }).click();
  await expect(page.locator('#flow-progress')).toBeVisible();
  await drop(page, { name: 'late.txt', mimeType: 'text/plain', buffer: Buffer.from('late') }); // not while it runs
  await page.getByRole('button', { name: 'Cancel' }).click();
  await expect(page.getByRole('status')).toHaveText('Cancelled. Nothing was kept.');
  await expect(page.getByTestId('flow-results')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Run on 2 files' })).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
});
