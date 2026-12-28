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

test.describe('languages (#129)', () => {
  /** As it was saved before the tool had other languages. */
  const old = {
    number: 'INV-0041', issued: '2026-12-01', due: '2026-12-31', currency: 'USD',
    from: { name: 'Studio Nine', address: '12 Harbour Lane\nPortsmouth', email: 'hi@example.com', taxId: 'GB 123' },
    to: { name: 'Acme Widgets Ltd', address: '', email: '', taxId: '' },
    items: [{ desc: 'Due: website, Tax advice', qty: 2.5, price: 1234.5 }, { desc: 'Hosting', qty: 1, price: 99.99 }],
    taxRate: 8.875, taxLabel: 'Tax', discountType: 'percent', discount: 7.5,
    notes: 'Total due by bank transfer.', accent: '#4f46e5', pageSize: 'a4', logo: '',
  };
  // 3086.25 + 99.99 = 3186.24; 7.5% off = 238.968 → 238.97; 2947.27; tax 8.875% = 261.5702 → 261.57; total 3208.84
  const total = 3208.84;
  const words = {
    en: ['INVOICE', 'Invoice no.', 'Issued', 'BILL TO', 'Description', 'Unit price', 'Discount (7.5%)', 'Tax (8.875%)', 'Total due', 'NOTES', 'Dec 31, 2026', '2.5'],
    es: ['FACTURA', 'N.º de factura', 'Emitida', 'FACTURAR A', 'Descripción', 'Precio unitario', 'Descuento (7,5 %)', 'Impuesto (8,875 %)', 'Total a pagar', 'NOTAS', '31 dic 2026', '2,5'],
    'pt-BR': ['FATURA', 'Nº da fatura', 'Emissão', 'CLIENTE', 'Descrição', 'Preço unitário', 'Desconto (7,5%)', 'Imposto (8,875%)', 'Total a pagar', 'OBSERVAÇÕES', '31 de dez. de 2026', '2,5'],
    fr: ['FACTURE', 'N° de facture', 'Émise le', 'FACTURER À', 'Description', 'Prix unitaire', 'Remise (7,5 %)', 'Taxe (8,875 %)', 'Total à payer', 'NOTES', '31 déc. 2026', '2,5'],
    de: ['RECHNUNG', 'Rechnungsnr.', 'Datum', 'RECHNUNG AN', 'Beschreibung', 'Einzelpreis', 'Rabatt (7,5 %)', 'Steuer (8,875 %)', 'Gesamtbetrag', 'HINWEISE', '31. Dez. 2026', '2,5'],
    // Only words whose signs are read back in the order they are written: a PDF keeps them in the order they are drawn.
    hi: ['इनवॉइस', 'जारी', 'मात्रा', 'छूट (7.5%)', 'टैक्स (8.875%)', 'कुल देय', '2.5'],
    mr: ['इनव्हॉइस', 'सवलत (7.5%)', 'कर (8.875%)', 'एकूण देय', '2.5'],
    'zh-Hans': ['账单', '账单编号', '开具日期', '付款方', '说明', '单价', '折扣（7.5%）', '税费（8.875%）', '应付总额', '备注', '2026年12月31日', '2.5'],
    ko: ['청구서', '청구서 번호', '발행일', '받는 사람', '설명', '단가', '할인(7.5%)', '세금(8.875%)', '총 청구 금액', '메모', '2026년 12월 31일', '2.5'],
  };
  /** Reading a PDF back puts spaces between Chinese and Korean characters, and around signs. */
  const joined = (language: string, s: string) => (['hi', 'mr', 'zh-Hans', 'ko'].includes(language) ? s.replace(/\s/g, '') : s);
  const spaces = (s: string) => s.replace(/\s+/g, ' ');
  const open = async (page: import('@playwright/test').Page, language: string) => {
    await page.goto(`/tools/invoice-generator/?lang=${language}`, { waitUntil: 'networkidle' });
    await expect(page.locator('.inv-preview img')).toBeVisible();
  };
  const draft = (page: import('@playwright/test').Page) => page.evaluate(() => JSON.parse(localStorage.getItem('pa:invoice:draft')!));
  const save = async (page: import('@playwright/test').Page) => {
    const { path } = await download(page, () => page.locator('.inv-side .btn.primary').click());
    return spaces((await pdfText(path)).join(' '));
  };

  for (const [language, printed] of Object.entries(words)) {
    test(`an invoice saved before languages opens in ${language}, with nothing of the person's changed`, async ({ page }) => {
      const fonts: string[] = [];
      page.on('request', (r) => { if (r.url().includes('/vendor/fonts/')) fonts.push(r.url()); });
      await page.goto('/tools/slug-generator/');
      await page.evaluate((d) => localStorage.setItem('pa:invoice:draft', JSON.stringify(d)), old);
      await open(page, language);
      // The same amounts and dates; only the word nobody chose is no longer stored.
      expect(await draft(page)).toEqual({ ...old, taxLabel: null, v: 2 });
      await expect(page.locator('#inv-no')).toHaveValue('INV-0041');
      await expect(page.locator('#inv-due')).toHaveValue('2026-12-31');
      await expect(page.locator('#inv-cur')).toHaveValue('USD');
      await expect(page.getByTestId('inv-total')).toHaveText(new Intl.NumberFormat(language, { style: 'currency', currency: 'USD', numberingSystem: 'latn' }).format(total).replace(/\u202f/g, '\u00a0'));
      const text = await save(page);
      for (const s of [...printed, 'INV-0041', 'Studio Nine', 'Portsmouth', 'GB 123', 'Due: website, Tax advice', 'Total due by bank transfer.']) expect(joined(language, text)).toContain(joined(language, s));
      expect(text).toContain(spaces(new Intl.NumberFormat(language, { style: 'currency', currency: 'USD', numberingSystem: 'latn' }).format(total)));
      if (language !== 'en') for (const s of words.en.filter((w) => !printed.includes(w))) expect(text.replace(old.notes, '').replace(old.items[0].desc, '')).not.toContain(s);
      if (['hi', 'mr', 'zh-Hans', 'ko'].includes(language)) expect(fonts.length, 'its letters come from our own fonts').toBeGreaterThan(0);
      else expect(fonts, 'the printed words need no extra font').toEqual([]);
      // Leaving a field without changing it changes nothing.
      for (const id of ['#inv-tax', '#inv-disc', '#inv-no', '#inv-notes']) { await page.locator(id).focus(); await page.locator(id).blur(); }
      expect(await draft(page)).toEqual({ ...old, taxLabel: null, v: 2 });
      // And back in English it is the invoice it was.
      await open(page, 'en');
      expect(await save(page)).toContain('Tax (8.875%)');
    });
  }

  test('an invoice made on a German page opens in every language, with its own words', async ({ page }) => {
    await open(page, 'de');
    await expect(page.locator('#inv-no')).toHaveValue('RE-0001');
    await page.locator('#inv-cur').selectOption('EUR');
    await page.locator('.inv-item input').nth(0).fill('Übergröße für Mädchen');
    await page.locator('.inv-item input').nth(1).fill('');
    await page.locator('.inv-item input').nth(1).pressSequentially('1,5');
    await page.locator('.inv-item input').nth(2).fill('');
    await page.locator('.inv-item input').nth(2).pressSequentially('1.234,50');
    await page.locator('#inv-tax').fill('19');
    await page.locator('#inv-taxl').fill('Tax'); // chosen by the person: it stays
    await page.locator('#inv-taxl').blur();
    await expect(page.locator('.inv-item input').nth(2)).toHaveValue('1234,5');
    await expect(page.getByTestId('inv-total')).toHaveText('2.203,58\u00a0€'); // 1851.75 + 351.83
    const made = await draft(page);
    expect(made).toMatchObject({ number: 'RE-0001', currency: 'EUR', taxLabel: 'Tax', taxRate: 19, items: [{ desc: 'Übergröße für Mädchen', qty: 1.5, price: 1234.5 }] });
    for (const language of Object.keys(words)) {
      await open(page, language);
      await expect(page.locator('#inv-taxl')).toHaveValue('Tax');
      await expect(page.getByTestId('inv-total')).toHaveText(new Intl.NumberFormat(language, { style: 'currency', currency: 'EUR', numberingSystem: 'latn' }).format(2203.58).replace(/\u202f/g, '\u00a0'));
      expect(await draft(page)).toEqual(made);
      expect(await save(page)).toMatch(/Übergröße für Mädchen.*Tax ?[（(] ?19/);
    }
  });

  test('every accented letter of the four languages prints with the font of the PDF', async ({ page }) => {
    const fonts: string[] = [];
    page.on('request', (r) => { if (r.url().includes('/vendor/fonts/')) fonts.push(r.url()); });
    const letters = 'ÄÖÜäöüß ÁÉÍÓÚÑáéíóúñ¿¡ ÃÕÂÊÔÀÇãõâêôàç ÆŒÈËÎÏÙÛŸæœèëîïùûÿ «»„“”‚‘’ €–—…ºª°';
    await open(page, 'fr');
    await page.locator('.inv-item input').first().fill(letters);
    await page.locator('#inv-to-name').fill(letters);
    const text = await save(page);
    for (const part of letters.split(' ')) expect(text.split(part).length - 1).toBeGreaterThanOrEqual(2);
    expect(fonts).toEqual([]);
  });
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
