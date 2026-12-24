import { readFileSync, statSync } from 'node:fs';
import { PDFDocument } from 'pdf-lib';
import { test, expect, openFlow, download, pdfPages, imageSize, unzip, FIXTURES as F } from './helpers';
import { canAdd, chainError, decodeShare, encodeShare, fits, makeStep, openRecipe, outputName, parseRecipe, starters } from '../src/lib/pdf-flow';

const viaLink = async (page: import('@playwright/test').Page, recipe: Record<string, unknown>) => {
  await page.goto('/flows/pdf-flows/#' + encodeShare(parseRecipe(recipe)), { waitUntil: 'networkidle' });
  await page.waitForFunction(() => !document.querySelector('.tool-loading'));
};

test('recipes: checking, terminals, share links and names', () => {
  const r = parseRecipe({
    v: 1, name: '  ', output: { pattern: '{name}-{n}' },
    steps: [
      { kind: 'rotate', options: { angle: 45 } },
      { kind: 'compress', options: { level: 'weird', gray: 'yes' } },
      { kind: 'watermark', options: { opacity: 2 } },
      { kind: 'merge', options: {} }, { kind: 'merge', options: {} },
      { kind: 'future-step' },
    ],
  });
  expect(r.name).toBe('Untitled flow');
  expect(r.steps.map((s) => s.kind)).toEqual(['rotate', 'compress', 'watermark', 'merge']); // second merge dropped
  expect(r.steps[0].options).toEqual({ angle: 90 });
  expect(r.steps[1].options).toEqual({ level: 'balanced', gray: false });
  expect((r.steps[2].options as { opacity: number }).opacity).toBe(1); // clamped, not rounded away
  expect(() => parseRecipe({ v: 2, steps: [] })).toThrow(/newer version/);
  expect(() => parseRecipe('nope')).toThrow(/not a PDF Flows recipe/);

  expect(fits(null, 'rotate')).toBe(true);
  expect(fits('rotate', 'to-images')).toBe(true);
  expect(fits('to-images', 'rotate')).toBe(false);
  expect(fits('protect', 'rotate')).toBe(false);
  expect(fits('merge', 'page-numbers')).toBe(true);

  const back = decodeShare('#' + encodeShare(starters()[0]))!;
  expect(back.name).toBe('Numbered and watermarked');
  expect(decodeShare('#other=1')).toBeNull();
  expect(() => decodeShare('#r=bm90IGpzb24')).toThrow(/damaged/);

  expect(outputName('{name}-{n}', 'Report.PDF', 2, 'pdf')).toBe('Report-2.pdf');
  expect(outputName('{name}', 'a/b', 1, 'png', 3)).toBe('a-b-page-003.png');
});

test('runs a rotate flow on a PDF', async ({ page }) => {
  await viaLink(page, { v: 1, name: 'Turn', output: { pattern: '{name}' }, steps: [{ kind: 'rotate', options: { angle: 90 } }] });
  await page.setInputFiles('input[type=file][accept="application/pdf,.pdf"]', F + 'alpha.pdf');
  await page.getByRole('button', { name: 'Run on 1 PDF' }).click();
  await expect(page.getByRole('status')).toHaveText('Done: 1 of 1 PDFs.');
  const { path, name } = await download(page, () => page.getByRole('button', { name: 'Download', exact: true }).first().click());
  expect(name).toBe('alpha.pdf');
  expect(await pdfPages(path)).toEqual(Array(5).fill('595x842r90'));
});

test('merges a batch into one PDF with the starter', async ({ page }) => {
  await openFlow(page, 'pdf-flows');
  await page.getByLabel('Load a flow').selectOption({ label: 'Merge into one PDF' });
  await expect(page.getByLabel('Flow name')).toHaveValue('Merge into one PDF');
  await page.setInputFiles('input[type=file][accept="application/pdf,.pdf"]', [F + 'alpha.pdf', F + 'beta.pdf']);
  await page.getByRole('button', { name: 'Run on 2 PDFs' }).click();
  await expect(page.getByRole('status')).toHaveText('Done: 2 of 2 PDFs.');
  const { path, name } = await download(page, () => page.getByRole('button', { name: 'Download', exact: true }).first().click());
  expect(name).toBe('alpha-merged.pdf');
  const pages = await pdfPages(path);
  expect(pages).toHaveLength(8);
  expect(pages[0]).toBe('595x842r0');
  expect(pages[5]).toBe('612x792r0');
});

test('compresses and turns pages into images', async ({ page }) => {
  await viaLink(page, { v: 1, name: 'Small', output: { pattern: '{name}' }, steps: [{ kind: 'compress', options: { level: 'strong', gray: false } }] });
  await page.setInputFiles('input[type=file][accept="application/pdf,.pdf"]', F + 'photos.pdf');
  await page.getByRole('button', { name: 'Run on 1 PDF' }).click();
  await expect(page.getByRole('status')).toHaveText('Done: 1 of 1 PDFs.');
  const { path } = await download(page, () => page.getByRole('button', { name: 'Download', exact: true }).first().click());
  expect(statSync(path).size).toBeLessThan(statSync(F + 'photos.pdf').size / 2);
  expect(await pdfPages(path)).toHaveLength(3);
  await page.getByRole('button', { name: 'Clear PDFs' }).click();

  await viaLink(page, { v: 1, name: 'Images', output: { pattern: '{name}' }, steps: [{ kind: 'to-images', options: { format: 'png', dpi: 72 } }] });
  await page.setInputFiles('input[type=file][accept="application/pdf,.pdf"]', F + 'alpha.pdf');
  await page.getByRole('button', { name: 'Run on 1 PDF' }).click();
  await expect(page.getByRole('status')).toHaveText('Done: 1 of 1 PDFs.');
  const zip = await download(page, () => page.getByRole('button', { name: 'Download all (ZIP)' }).click());
  const files = unzip(zip.path);
  expect(Object.keys(files).sort()).toEqual(['alpha-page-001.png', 'alpha-page-002.png', 'alpha-page-003.png', 'alpha-page-004.png', 'alpha-page-005.png']);
  expect(imageSize(files['alpha-page-001.png'])).toEqual({ type: 'png', w: 595, h: 842 });
});

test('protects with a run-time password that is not saved in the recipe', async ({ page }) => {
  await viaLink(page, { v: 1, name: 'Locked', output: { pattern: '{name}' }, steps: [{ kind: 'protect', options: { print: true, copy: false, edit: false } }] });
  await page.setInputFiles('input[type=file][accept="application/pdf,.pdf"]', F + 'alpha.pdf');
  await page.getByLabel(/Password for the Protect step/).fill('correct horse');
  await page.getByRole('button', { name: 'Run on 1 PDF' }).click();
  await expect(page.getByRole('status')).toHaveText('Done: 1 of 1 PDFs.');
  const { path } = await download(page, () => page.getByRole('button', { name: 'Download', exact: true }).first().click());
  const raw = readFileSync(path).toString('latin1');
  expect(raw).toMatch(/\/Encrypt\s/);
  expect(raw).toMatch(/\/AESV3/);
  await expect(PDFDocument.load(readFileSync(path))).rejects.toThrow(/encrypt/i);
  // The password field is cleared after the run, and nothing about it is in the shared recipe.
  await expect(page.getByLabel(/Password for the Protect step/)).toHaveValue('');
  const shared = parseRecipe({ v: 1, name: 'Locked', steps: [{ kind: 'protect', options: { print: true, copy: false, edit: false } }] });
  expect(JSON.stringify(shared)).not.toContain('correct horse');
});

test('keeps going past a broken file', async ({ page }) => {
  await viaLink(page, { v: 1, name: 'Turn', output: { pattern: '{name}' }, steps: [{ kind: 'rotate', options: { angle: 90 } }] });
  await page.setInputFiles('input[type=file][accept="application/pdf,.pdf"]', [
    { name: 'broken.pdf', mimeType: 'application/pdf', buffer: Buffer.from('not a pdf') },
    { name: 'alpha.pdf', mimeType: 'application/pdf', buffer: readFileSync(F + 'alpha.pdf') },
  ]);
  await page.getByRole('button', { name: 'Run on 2 PDFs' }).click();
  await expect(page.getByRole('status')).toHaveText('Done: 1 of 2 PDFs, 1 failed.');
  await expect(page.getByText('Could not read this PDF. It may be damaged.')).toBeVisible();
});

test('step order: recipes are put in an order that can run (#115)', () => {
  const kinds = (steps: unknown[]) => parseRecipe({ v: 1, name: 'x', steps }).steps.map((s) => s.kind);
  expect(kinds([{ kind: 'to-images' }, { kind: 'rotate' }])).toEqual(['rotate', 'to-images']);
  expect(kinds([{ kind: 'protect' }, { kind: 'merge' }, { kind: 'compress' }])).toEqual(['merge', 'compress', 'protect']);
  expect(kinds([{ kind: 'to-images' }, { kind: 'protect' }, { kind: 'merge' }, { kind: 'merge' }])).toEqual(['merge', 'to-images']);
  // A link made by hand, not through encodeShare, is fixed the same way.
  const raw = Buffer.from(JSON.stringify({ v: 1, name: 'Bad', steps: [{ kind: 'protect' }, { kind: 'rotate' }] })).toString('base64url');
  expect(decodeShare('#r=' + raw)!.steps.map((s) => s.kind)).toEqual(['rotate', 'protect']);

  const steps = (...k: Parameters<typeof makeStep>[0][]) => k.map(makeStep);
  expect(chainError(steps('rotate', 'merge', 'to-images'))).toBeNull();
  expect(chainError(steps('protect', 'rotate'))).toBe('Protect must be the last step.');
  expect(chainError(steps('to-images', 'merge'))).toBe('PDF to images must be the last step.');
  expect(chainError(steps('merge', 'rotate', 'merge'))).toBe('A flow can only merge once.');
  expect(canAdd(steps('protect'), 'protect')).toBe(false);
  expect(canAdd(steps('merge'), 'merge')).toBe(false);
  expect(canAdd(steps('merge'), 'rotate')).toBe(true);
});

test('step order: Add step and the move buttons only allow orders that can run (#115)', async ({ page }) => {
  await viaLink(page, { v: 1, name: 'Order', output: { pattern: '{name}' }, steps: [{ kind: 'rotate', options: { angle: 90 } }] });
  const add = page.getByRole('button', { name: 'Add step' });
  await page.getByLabel('Add a step').selectOption('merge');
  await add.click();
  // Merge can't be added twice: the choice moves on to a step that can follow.
  await expect(page.getByLabel('Add a step')).not.toHaveValue('merge');
  await page.getByLabel('Add a step').selectOption('protect');
  await add.click();
  await expect(page.locator('.flow-step legend b')).toHaveText(['1. Rotate', '2. Merge', '3. Protect']);
  // Nothing can follow Protect, and pressing Add step again doesn't add a second one.
  await expect(add).toBeDisabled();
  await expect(page.getByText('Protect is the last step, so nothing can be added after it.')).toBeVisible();
  // Protect can't move up, and the step before it can't move below it.
  await expect(page.getByRole('button', { name: 'Move Protect up' })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Move Merge down' })).toBeDisabled();
  await page.getByRole('button', { name: 'Move Merge up' }).click();
  await expect(page.locator('.flow-step legend b')).toHaveText(['1. Merge', '2. Rotate', '3. Protect']);
});

test('results with the same name are all kept, in the list and the ZIP (#116)', async ({ page }) => {
  await viaLink(page, { v: 1, name: 'Same', output: { pattern: 'output' }, steps: [{ kind: 'rotate', options: { angle: 90 } }] });
  const alpha = readFileSync(F + 'alpha.pdf');
  await page.setInputFiles('input[type=file][accept="application/pdf,.pdf"]', [
    { name: 'scan.pdf', mimeType: 'application/pdf', buffer: alpha },
    { name: 'scan.pdf', mimeType: 'application/pdf', buffer: alpha },
    { name: 'other.pdf', mimeType: 'application/pdf', buffer: alpha },
  ]);
  await page.getByRole('button', { name: 'Run on 3 PDFs' }).click();
  await expect(page.getByRole('status')).toHaveText('Done: 3 of 3 PDFs.');
  for (const n of ['output.pdf', 'output (2).pdf', 'output (3).pdf']) await expect(page.getByRole('button', { name: `Download ${n}` })).toBeVisible();
  const zip = await download(page, () => page.getByRole('button', { name: 'Download all (ZIP)' }).click());
  expect(Object.keys(unzip(zip.path)).sort()).toEqual(['output (2).pdf', 'output (3).pdf', 'output.pdf']);
});

test('cancelling PDF to images keeps none of the cancelled file’s pages (#117)', async ({ page }) => {
  // A long PDF, so Cancel lands while its pages are being rendered.
  const doc = await PDFDocument.create();
  for (let i = 0; i < 80; i++) doc.addPage([595, 842]).drawText(`Page ${i + 1}`, { x: 50, y: 780, size: 40 });
  const long = Buffer.from(await doc.save());
  await viaLink(page, { v: 1, name: 'Images', output: { pattern: '{name}' }, steps: [{ kind: 'to-images', options: { format: 'png', dpi: 300 } }] });
  await page.setInputFiles('input[type=file][accept="application/pdf,.pdf"]', { name: 'long.pdf', mimeType: 'application/pdf', buffer: long });
  await page.getByRole('button', { name: 'Run on 1 PDF' }).click();
  await expect(page.getByText('Working…')).toBeVisible();
  await page.waitForTimeout(1500); // some pages rendered, most not
  await page.getByRole('button', { name: 'Cancel' }).click();
  await expect(page.getByRole('status')).toHaveText('Cancelled. 0 of 1 finished.', { timeout: 30_000 });
  await expect(page.getByText('Cancelled', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: /^Download/ })).toHaveCount(0);
});

test('a page number format of its own, from a link, is the one shown', async ({ page }) => {
  await viaLink(page, { v: 1, name: 'Own', steps: [{ kind: 'page-numbers', options: { format: 'Annex {n}' } }] });
  await expect(page.getByLabel('Format').locator('option:checked')).toHaveText('Annex 3');
  await page.getByLabel('Start at').fill('10000');
  await expect(page.getByLabel('Start at')).toHaveAttribute('aria-invalid', 'true');
});

test('results keep their own names next to a file that is called “(2)” already', async ({ page }) => {
  await viaLink(page, { v: 1, name: 'Same', steps: [{ kind: 'rotate', options: { angle: 90 } }] });
  const alpha = readFileSync(F + 'alpha.pdf');
  await page.setInputFiles('input[type=file][accept="application/pdf,.pdf"]', ['scan.pdf', 'scan.pdf', 'scan (2).pdf'].map((name) => ({ name, mimeType: 'application/pdf', buffer: alpha })));
  await page.getByRole('button', { name: 'Run on 3 PDFs' }).click();
  await expect(page.getByRole('status')).toHaveText('Done: 3 of 3 PDFs.');
  const zip = await download(page, () => page.getByRole('button', { name: 'Download all (ZIP)' }).click());
  expect(Object.keys(unzip(zip.path)).sort()).toEqual(['scan (2).pdf', 'scan (3).pdf', 'scan.pdf']);
});

test('compressing keeps text only in stamps that come after it, as the page says', async ({ page }) => {
  const number = { kind: 'page-numbers', options: { format: '{n}' } }, small = { kind: 'compress', options: { level: 'strong' } };
  for (const [steps, fonts] of [[[small, number], true], [[number, small], false]] as const) {
    await viaLink(page, { v: 1, name: 'Order', steps: [...steps] });
    await expect(page.getByText('Put this step before stamps if you want them crisp.')).toBeVisible();
    await page.setInputFiles('input[type=file][accept="application/pdf,.pdf"]', F + 'beta.pdf');
    await page.getByRole('button', { name: 'Run on 1 PDF' }).click();
    const { path } = await download(page, () => page.getByRole('button', { name: 'Download', exact: true }).first().click());
    const doc = await PDFDocument.load(readFileSync(path));
    expect(!!doc.getPages()[0].node.normalizedEntries().Font?.keys().length).toBe(fonts);
    await page.goto('about:blank');
  }
});

const TURN = { v: 1, name: 'Turn', output: { pattern: '{name}' }, steps: [{ kind: 'rotate', options: { angle: 90 } }] };
const LOCK = { ...TURN, name: 'Locked', steps: [{ kind: 'protect', options: { print: true, copy: false, edit: false } }] };

test('a flow loaded from a link doesn’t offer the results of the one before it, nor keep a password', async ({ page }) => {
  await viaLink(page, TURN);
  await page.setInputFiles('input[type=file][accept="application/pdf,.pdf"]', F + 'alpha.pdf');
  await page.getByRole('button', { name: 'Run on 1 PDF' }).click();
  await expect(page.getByRole('status')).toHaveText('Done: 1 of 1 PDFs.');
  await page.evaluate((h) => { location.hash = h; }, encodeShare(parseRecipe(LOCK)));
  await expect(page.getByLabel('Flow name')).toHaveValue('Locked');
  await expect(page.getByRole('button', { name: /^Download/ })).toHaveCount(0);
  await expect(page.getByText('Waiting')).toBeVisible();

  const password = page.getByLabel(/Password for the Protect step/);
  await password.fill('correct horse');
  await page.evaluate((h) => { location.hash = h; }, encodeShare(parseRecipe({ ...LOCK, name: 'Locked too' })));
  await expect(page.getByLabel('Flow name')).toHaveValue('Locked too');
  await expect(password).toHaveValue('');
  await password.fill('correct horse');
  await page.getByRole('button', { name: 'Clear PDFs' }).click();
  await page.setInputFiles('input[type=file][accept="application/pdf,.pdf"]', F + 'alpha.pdf');
  await expect(password).toHaveValue('');
});

test('a PDF that is removed from the list is not in the results any more', async ({ page }) => {
  await viaLink(page, TURN);
  await page.setInputFiles('input[type=file][accept="application/pdf,.pdf"]', [F + 'alpha.pdf', F + 'beta.pdf']);
  await page.getByRole('button', { name: 'Run on 2 PDFs' }).click();
  await expect(page.getByRole('status')).toHaveText('Done: 2 of 2 PDFs.');
  await page.getByRole('button', { name: 'Remove beta.pdf' }).click();
  await expect(page.getByRole('button', { name: /^Download/ })).toHaveCount(0);
  await page.getByRole('button', { name: 'Run on 1 PDF' }).click();
  const { name } = await download(page, () => page.getByRole('button', { name: 'Download', exact: true }).first().click());
  expect(name).toBe('alpha.pdf');
});

test('a link or file that would lose a step is refused', () => {
  const steps = (...k: string[]) => ({ ...TURN, steps: k.map((kind) => ({ kind })) });
  expect(() => openRecipe(steps('rotate', 'lock'))).toThrow(/doesn’t know/);
  expect(() => openRecipe(steps('to-images', 'protect'))).toThrow(/both PDF to images and Protect/);
  expect(openRecipe(steps('protect', 'rotate')).steps.map((s) => s.kind)).toEqual(['rotate', 'protect']);
});
