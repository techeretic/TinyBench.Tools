import { readFileSync } from 'node:fs';
import { PDFDocument, PDFName, PDFDict, PDFStream, PDFTextField, PDFCheckBox, PDFDropdown, PDFRadioGroup } from 'pdf-lib';
import type { Page } from '@playwright/test';
import { test, expect, openTool, download, FIXTURES as F } from './helpers';

/** Number of image XObjects in a page's resources. */
function imageCount(doc: PDFDocument, index: number) {
  const xobj = doc.getPages()[index].node.Resources()?.lookupMaybe(PDFName.of('XObject'), PDFDict);
  if (!xobj) return 0;
  return xobj.keys().filter((k) => (xobj.lookup(k) as any)?.dict?.get(PDFName.of('Subtype'))?.toString() === '/Image').length;
}

async function drawOnPad(page: Page) {
  await page.locator('.sign-pad').scrollIntoViewIfNeeded();
  const box = (await page.locator('.sign-pad').boundingBox())!;
  await page.mouse.move(box.x + 40, box.y + 110);
  await page.mouse.down();
  for (let i = 0; i <= 20; i++) await page.mouse.move(box.x + 40 + i * 12, box.y + 110 - Math.sin(i / 2) * 40);
  await page.mouse.up();
}

/** Share of dark pixels inside a box (fractions of the page) on the rendered page image. */
async function inkIn(page: Page, r: { x: number; y: number; w: number; h: number }) {
  return page.locator('.sign-stage > img').evaluate(async (img: HTMLImageElement, r) => {
    await img.decode();
    const c = document.createElement('canvas');
    c.width = img.naturalWidth; c.height = img.naturalHeight;
    const g = c.getContext('2d')!;
    g.drawImage(img, 0, 0);
    const x = Math.round(r.x * c.width), y = Math.round(r.y * c.height);
    const d = g.getImageData(x, y, Math.max(1, Math.round(r.w * c.width)), Math.max(1, Math.round(r.h * c.height))).data;
    let dark = 0;
    for (let i = 0; i < d.length; i += 4) if (d[i] + d[i + 1] + d[i + 2] < 450) dark++;
    return dark / (d.length / 4);
  }, r);
}

/** The placed item's box as fractions of the page. */
async function itemBox(page: Page) {
  const s = (await page.locator('.sign-stage').boundingBox())!;
  const b = (await page.locator('.sign-item').first().boundingBox())!;
  return { x: (b.x - s.x) / s.width, y: (b.y - s.y) / s.height, w: b.width / s.width, h: b.height / s.height };
}

test('fill a form, sign, date, save; then flatten', async ({ page }) => {
  await openTool(page, 'sign-pdf');
  await page.setInputFiles('input[type=file]', F + 'form.pdf');
  await expect(page.locator('.sign-stage > img')).toBeVisible();
  await expect(page.getByText('Form fields (5)')).toBeVisible();

  await page.getByLabel('Full name').fill('Jane Q. Public');
  await page.getByLabel('Notes').fill('Line one\nLine two');
  await page.getByLabel('Agree').check();
  await page.getByLabel('Country').selectOption('India');
  await page.getByLabel('Plan').selectOption('Pro');

  await page.getByRole('button', { name: /Place signature/ }).click();
  await expect(page.getByRole('alert')).toContainText('Draw your signature first');
  await drawOnPad(page);
  await page.getByRole('button', { name: /Place signature/ }).click();
  await expect(page.locator('.sign-item[data-kind=image]')).toHaveCount(1);
  await page.locator('#sp-date').fill('3 December 2026');
  await page.getByRole('button', { name: 'Add date' }).click();
  await expect(page.locator('.sign-item[data-kind=text]')).toContainText('3 December 2026');

  // Remove and re-add the text with the keyboard to cover Delete.
  await page.locator('.sign-item[data-kind=text]').focus();
  await page.keyboard.press('Delete');
  await expect(page.locator('.sign-item[data-kind=text]')).toHaveCount(0);
  await page.getByRole('button', { name: 'Add date' }).click();

  let { path } = await download(page, () => page.getByRole('button', { name: 'Save signed PDF' }).click());
  let doc = await PDFDocument.load(readFileSync(path));
  const form = doc.getForm();
  expect(form.getField('Full name')).toBeInstanceOf(PDFTextField);
  expect((form.getField('Full name') as PDFTextField).getText()).toBe('Jane Q. Public');
  expect((form.getField('Notes') as PDFTextField).getText()).toBe('Line one\nLine two');
  expect((form.getField('Agree') as PDFCheckBox).isChecked()).toBe(true);
  expect((form.getField('Country') as PDFDropdown).getSelected()).toEqual(['India']);
  expect((form.getField('Plan') as PDFRadioGroup).getSelected()).toBe('Pro');
  expect(imageCount(doc, 0)).toBe(1);

  await page.getByLabel(/Flatten the form/).check();
  ({ path } = await download(page, () => page.getByRole('button', { name: 'Save signed PDF' }).click()));
  doc = await PDFDocument.load(readFileSync(path));
  expect(doc.getForm().getFields()).toHaveLength(0);
  expect(imageCount(doc, 0)).toBe(1);
});

test('non-Latin form text is filled with a Noto font; emoji give a clear error', async ({ page }) => {
  await openTool(page, 'sign-pdf');
  await page.setInputFiles('input[type=file]', F + 'form.pdf');
  await page.getByLabel('Full name').fill('😀 Jane');
  await page.getByRole('button', { name: 'Save signed PDF' }).click();
  await expect(page.getByRole('alert')).toContainText("can't be drawn in a PDF: 😀");

  // A 4-character name spans several Noto SC chunks, plus Devanagari: one appearance, many fonts.
  await page.getByLabel('Full name').fill('山田太郎 / राम');
  const { path } = await download(page, () => page.getByRole('button', { name: 'Save signed PDF' }).click());
  const doc = await PDFDocument.load(readFileSync(path));
  const field = doc.getForm().getTextField('Full name');
  expect(field.getText()).toBe('山田太郎 / राम');
  const ap = field.acroField.getWidgets()[0].dict.lookup(PDFName.of('AP'), PDFDict).lookup(PDFName.of('N'), PDFStream);
  const fonts = ap.dict.lookup(PDFName.of('Resources'), PDFDict).lookup(PDFName.of('Font'), PDFDict);
  expect(fonts.keys().length).toBeGreaterThanOrEqual(3);
});

test('typed signature lands where it was placed, on a rotated page', async ({ page }) => {
  await openTool(page, 'sign-pdf');
  await page.setInputFiles('input[type=file]', F + 'mixed.pdf');
  await page.getByRole('button', { name: 'Next page' }).click(); // page 2 has /Rotate 90
  await expect(page.getByText('Page 2 of 3')).toBeVisible();
  await expect(page.locator('.sign-stage > img')).toBeVisible();

  await page.getByRole('radio', { name: 'Type' }).click();
  await page.locator('#sp-name').fill('Jane Public');
  await page.getByRole('button', { name: /Place signature on page 2/ }).click();
  // Drag it into the top-left area.
  const item = page.locator('.sign-item').first();
  const b = (await item.boundingBox())!;
  const s = (await page.locator('.sign-stage').boundingBox())!;
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
  await page.mouse.down();
  await page.mouse.move(s.x + b.width / 2 + s.width * 0.08, s.y + b.height / 2 + s.height * 0.1, { steps: 8 });
  await page.mouse.up();
  const box = await itemBox(page);
  expect(box.x).toBeLessThan(0.2);
  expect(box.y).toBeLessThan(0.2);

  const { path } = await download(page, () => page.getByRole('button', { name: 'Save signed PDF' }).click());
  const doc = await PDFDocument.load(readFileSync(path));
  expect(doc.getPages()[1].getRotation().angle).toBe(90);
  expect(imageCount(doc, 1)).toBe(1);

  // Open the result and check the ink is where the box was, not mirrored or rotated away.
  await page.setInputFiles('input[type=file]', path);
  await expect(page.locator('.dropzone').first()).toContainText('mixed-signed.pdf');
  await expect(page.getByText('Page 1 of 3', { exact: true })).toBeVisible(); // fresh file, nothing placed
  await page.getByRole('button', { name: 'Next page' }).click();
  await expect(page.getByText('Page 2 of 3')).toBeVisible();
  await expect(page.locator('.sign-stage > img')).toBeVisible();
  expect(await inkIn(page, box)).toBeGreaterThan(0.03);
  expect(await inkIn(page, { ...box, x: 1 - box.x - box.w, y: 1 - box.y - box.h })).toBe(0);
});
