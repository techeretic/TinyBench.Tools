// Real languages (#69, #71): their pages fit a phone, and the first tools do their job through
// translated buttons. A new language is one more entry here.
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { PDFDocument } from 'pdf-lib';
import { test, expect, overflow } from '../helpers';

const LANGUAGES = [
  { code: 'es', counts: 'prevalece la versión en inglés', byAi: 'tradujo una IA', merge: 'Unir PDF', merged: 'unido.pdf', input: 'Entrada', error: /línea 1, columna \d/, strong: /Muy fuerte/, search: 'juntar pdf', sample: ['mañana', 'bWHDsWFuYQ=='] },
  { code: 'pt-BR', counts: 'prevalece a versão em inglês', byAi: 'traduzida por IA', merge: 'Juntar PDF', merged: 'pdf-unido.pdf', input: 'Entrada', error: /linha 1, coluna \d/, strong: /Muito forte/, search: 'unir pdf', sample: ['amanhã', 'YW1hbmjDow=='] },
  { code: 'de', counts: 'gilt die englische Fassung', byAi: 'von einer KI übersetzt', merge: 'PDF zusammenfügen', merged: 'zusammengefuegt.pdf', input: 'Eingabe', error: /Zeile 1, Spalte \d/, strong: /Sehr stark/, search: 'pdf verbinden', sample: ['schön', 'c2Now7Zu'] },
  { code: 'fr', counts: 'version anglaise qui fait foi', byAi: 'traduite par une IA', merge: 'Fusionner des PDF', merged: 'pdf-fusionne.pdf', input: 'Entrée', error: /ligne 1, colonne \d/, strong: /Très fort/, search: 'assembler pdf', sample: ['déjà', 'ZMOpasOg'] },
];

for (const l of LANGUAGES) test.describe(l.code, () => {
  const base = `/${l.code.toLowerCase()}`;
  const pages = () => (readdirSync(`dist-langs${base}`, { recursive: true }) as string[]).filter((f) => f.endsWith('index.html')).map((f) => `${base}/${f.replace(/index\.html$/, '')}`);

  test('every page is translated and fits a small phone', async ({ page }) => {
    test.setTimeout(180_000);
    expect(pages().length).toBeGreaterThanOrEqual(22);
    for (const width of [320, 360]) {
      await page.setViewportSize({ width, height: 780 });
      for (const path of pages()) {
        await page.goto(path);
        await expect(page.locator('html')).toHaveAttribute('lang', l.code);
        expect(await overflow(page), `${path} at ${width} px`).toBeLessThanOrEqual(0);
      }
    }
  });

  test('privacy page says the English version counts, and pages say AI translated them', async ({ page }) => {
    await page.goto(`${base}/privacy/`);
    await expect(page.getByTestId('english-counts')).toContainText(l.counts);
    await expect(page.getByTestId('by-ai')).toContainText(l.byAi);
    await expect(page.getByTestId('by-ai').getByRole('link')).toHaveCount(2);
  });

  test('every site page is there, and Self-host has the same commands, tags and addresses as in English', async ({ page }) => {
    for (const p of ['', 'flows/', 'settings/', 'privacy/', 'about/', 'self-host/']) expect(existsSync(`dist-langs${base}/${p}index.html`), p).toBe(true);
    const code = async (path: string) => { await page.goto(path); return page.locator('main code').allTextContents(); };
    const english = await code('/self-host/');
    expect(english.length).toBeGreaterThan(15);
    expect(await code(`${base}/self-host/`)).toEqual(english);
    const sizes = (s: string) => [...s.replace(/\s/g, ' ').matchAll(/(\d+) M[Bo]\b/g)].map((m) => m[1]);
    const own = sizes(await page.locator('main').innerText());
    await page.goto('/self-host/');
    expect(own).toEqual(sizes(await page.locator('main').innerText()));
  });

  test('merge-pdf joins two files', async ({ page }) => {
    const pdf = async () => { const d = await PDFDocument.create(); d.addPage(); return Buffer.from(await d.save()); };
    await page.goto(`${base}/tools/merge-pdf/`);
    await page.locator('input[type=file]').first().setInputFiles([
      { name: 'a.pdf', mimeType: 'application/pdf', buffer: await pdf() }, { name: 'b.pdf', mimeType: 'application/pdf', buffer: await pdf() },
    ]);
    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: l.merge }).click();
    const file = await download;
    expect(file.suggestedFilename()).toBe(l.merged);
    expect((await PDFDocument.load(readFileSync((await file.path())!))).getPageCount()).toBe(2);
  });

  test('json-formatter explains a mistake, and base64 and passwords work', async ({ page }) => {
    await page.goto(`${base}/tools/json-formatter/`);
    await page.getByRole('textbox', { name: l.input }).fill('{"a":1,}');
    await expect(page.getByText(l.error)).toBeVisible();
    await page.goto(`${base}/tools/base64/`);
    await page.getByRole('textbox').first().fill(l.sample[0]);
    await expect(page.getByText(l.sample[1])).toBeVisible();
    await page.goto(`${base}/tools/password-generator/`);
    await expect(page.getByText(l.strong)).toBeVisible();
  });

  test('search finds tools by its own words', async ({ page }) => {
    await page.goto(`${base}/`, { waitUntil: 'networkidle' });
    // The shortcut works once the page's code has loaded, so press it until the search opens.
    await expect(async () => {
      if (!(await page.getByRole('combobox').first().isVisible())) await page.keyboard.press('/');
      await expect(page.getByRole('combobox').first()).toBeFocused({ timeout: 500 });
    }).toPass();
    await page.keyboard.type(l.search);
    await expect(page.getByRole('option').first()).toContainText(l.merge);
  });
});

test('pages that tell search engines to stay away are not in the sitemap', () => {
  const listed = [...readFileSync('dist-langs/sitemap-0.xml', 'utf8').matchAll(/<loc>https:\/\/tinybench\.tools([^<]*)<\/loc>/g)].map((m) => m[1]);
  expect(listed.length).toBeGreaterThan(200);
  expect(listed.filter((p) => existsSync(`dist-langs${p}index.html`) && readFileSync(`dist-langs${p}index.html`, 'utf8').includes('content="noindex"'))).toEqual([]);
});
