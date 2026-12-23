import { readFileSync } from 'node:fs';
import { PDFDocument } from 'pdf-lib';
import { test, expect, openTool, download } from './helpers';

/** All text in a PDF, page by page (pdf.js in Node). */
async function pdfText(path: string): Promise<string[]> {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const doc = await pdfjs.getDocument({ data: new Uint8Array(readFileSync(path)), useSystemFonts: false, standardFontDataUrl: 'node_modules/pdfjs-dist/standard_fonts/' }).promise;
  const out: string[] = [];
  for (let i = 1; i <= doc.numPages; i++) {
    const c = await (await doc.getPage(i)).getTextContent();
    out.push(c.items.map((it) => ('str' in it ? it.str : '')).join(' '));
  }
  return out;
}

test('totals, PDF contents, remembered sender and next number', async ({ page }) => {
  await openTool(page, 'invoice-generator');
  await page.locator('#inv-no').fill('INV-0041');
  await page.locator('#inv-issued').fill('2026-12-01');
  await page.getByRole('button', { name: '30 days' }).click();
  await expect(page.locator('#inv-due')).toHaveValue('2026-12-31');
  await page.locator('#inv-cur').selectOption('USD');

  await page.locator('#inv-from-name').fill('Studio Nine');
  await page.locator('#inv-from-addr').fill('12 Harbour Lane\nPortsmouth');
  await page.locator('#inv-to-name').fill('Acme Widgets Ltd');

  await page.getByLabel('Item 1 description').fill('Website design');
  await page.getByLabel('Item 1 quantity').fill('3');
  await page.getByLabel('Item 1 unit price').fill('120.5');
  await page.getByRole('button', { name: '+ Add item' }).click();
  await page.getByLabel('Item 2 description').fill('Hosting (12 months) with a very long description that has to wrap onto a second line in the PDF table');
  await page.getByLabel('Item 2 quantity').fill('1');
  await page.getByLabel('Item 2 unit price').fill('99.99');

  // 361.50 + 99.99 = 461.49; 10% off = 46.149 → 46.15; 415.34; tax 20% = 83.068 → 83.07; total 498.41
  await page.locator('#inv-disc').fill('10');
  await page.locator('#inv-taxl').fill('VAT');
  await page.locator('#inv-tax').fill('20');
  await expect(page.getByTestId('inv-total')).toHaveText('$498.41');
  await expect(page.locator('.inv-totals')).toContainText('-$46.15');
  await expect(page.locator('.inv-totals')).toContainText('VAT (20%)');
  await expect(page.getByAltText(/Preview of invoice INV-0041/)).toBeVisible();

  await page.locator('#inv-notes').fill('Pay by bank transfer to 12-34-56 87654321.');
  const { path, name } = await download(page, () => page.getByRole('button', { name: 'Download PDF' }).click());
  expect(name).toBe('invoice-INV-0041-Acme-Widgets-Ltd.pdf');
  const doc = await PDFDocument.load(readFileSync(path));
  expect(doc.getTitle()).toBe('Invoice INV-0041');
  const [text] = await pdfText(path);
  for (const s of ['INVOICE', 'INV-0041', 'Studio Nine', 'Portsmouth', 'Acme Widgets Ltd', 'Website design', '$361.50', '$498.41', 'VAT (20%)', '-$46.15', 'bank transfer', 'Dec 31, 2026'])
    expect(text).toContain(s);
  await expect(page.getByRole('status')).toContainText('INV-0042');

  // A new invoice keeps the sender and uses the next number, but clears the client and items.
  await page.getByRole('button', { name: 'New invoice' }).click();
  await expect(page.locator('#inv-no')).toHaveValue('INV-0042');
  await expect(page.locator('#inv-from-name')).toHaveValue('Studio Nine');
  await expect(page.locator('#inv-to-name')).toHaveValue('');
  await expect(page.locator('#inv-notes')).toHaveValue(/bank transfer/);
  await expect(page.locator('#inv-tax')).toHaveValue('20');

  // The draft survives a reload.
  await page.locator('#inv-to-name').fill('Draft Client');
  await page.reload();
  await expect(page.locator('#inv-to-name')).toHaveValue('Draft Client');
});

test('many items flow onto a second page; non-Latin text and zero-decimal currency', async ({ page }) => {
  await openTool(page, 'invoice-generator');
  await page.locator('#inv-cur').selectOption('JPY');
  await page.locator('#inv-to-name').fill('株式会社テスト');
  for (let i = 1; i <= 30; i++) {
    if (i > 1) await page.getByRole('button', { name: '+ Add item' }).click();
    await page.getByLabel(`Item ${i} description`).fill(`Item number ${i}`);
    await page.getByLabel(`Item ${i} unit price`).fill('1000.4');
  }
  await expect(page.getByTestId('inv-total')).toHaveText(/30,000$/);
  await expect(page.getByText(/Page 1 of 2/)).toBeVisible({ timeout: 20_000 });
  const { path } = await download(page, () => page.getByRole('button', { name: 'Download PDF' }).click());
  const pages = await pdfText(path);
  expect(pages).toHaveLength(2);
  expect(pages[1]).toContain('Item number 30');
  expect(pages[1]).toContain('Page 2 of 2');
  expect(pages[0].replace(/\s+/g, '')).toContain('株式会社テスト');
});

test('fits a phone', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await openTool(page, 'invoice-generator');
  await page.getByLabel('Item 1 description').fill('Consulting');
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
});

test('says that the open invoice is kept, and New invoice removes the client from this browser', async ({ page }) => {
  await openTool(page, 'invoice-generator');
  await expect(page.locator('.tool-root')).toContainText('with your client’s details, until you press New invoice');
  await page.locator('#inv-to-name').fill('Acme Widgets Ltd');
  await page.getByLabel('Item 1 description').fill('Secret project');
  const stored = () => page.evaluate(() => JSON.stringify({ ...localStorage }));
  await expect.poll(stored).toContain('Acme Widgets Ltd');
  await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: /Download/ }).click()]);
  await page.getByRole('button', { name: 'New invoice' }).click();
  await expect(page.locator('#inv-to-name')).toHaveValue('');
  await expect.poll(stored).not.toContain('Acme');
  expect(await stored()).not.toContain('Secret project');
});

test('a price typed with a decimal comma stays that price', async ({ page }) => {
  await openTool(page, 'invoice-generator');
  await page.locator('#inv-cur').selectOption('USD');
  const price = page.getByLabel('Item 1 unit price'), total = page.getByTestId('inv-total');
  // Key by key: that is how a browser's own number field loses the comma.
  for (const [typed, sum, shown] of [['12,50', '$12.50', '12.5'], ['1.234,56', '$1,234.56', '1234.56'], ['1,234.56', '$1,234.56', '1234.56'], ['1,234', '$1,234.00', '1234']]) {
    await price.fill('');
    await price.pressSequentially(typed);
    await expect(total).toHaveText(sum);
    await price.blur();
    await expect(price).toHaveValue(shown); // the number that is used
  }
  await price.fill('12x');
  await expect(price).toHaveAttribute('aria-invalid', 'true');
  await price.blur();
  await expect(price).toHaveValue('1234');
});
