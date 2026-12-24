import { readFileSync, writeFileSync } from 'node:fs';
import type { Page } from '@playwright/test';
import { test, expect, openTool, download } from './helpers';

const stat = (page: Page, label: string) => page.locator('.stat', { hasText: label }).locator('b');
const firstCells = (page: Page, col: number) => page.locator('.csv-table tbody tr:not(.csv-spacer)').locator(`td:nth-child(${col + 2})`);
const fixture = (name: string, text: string) => { const p = test.info().outputPath(name); writeFileSync(p, text); return p; };

test('sample: sort numbers as numbers, filter, stats, export', async ({ page }) => {
  await openTool(page, 'csv-viewer');
  await page.getByRole('button', { name: 'Try a sample' }).click();
  await expect(stat(page, 'rows')).toHaveText('8');
  await expect(stat(page, 'columns')).toHaveText('6');
  await expect(stat(page, 'delimiter')).toHaveText('comma');

  // "1,204.50" must sort as 1204.5, not as text.
  await page.getByRole('button', { name: 'Sort by total' }).click();
  await page.getByRole('button', { name: 'Sort by total' }).click(); // descending
  await expect(page.locator('th', { hasText: 'total' })).toHaveAttribute('aria-sort', 'descending');
  expect((await firstCells(page, 4).allInnerTexts()).slice(0, 4)).toEqual(['3310.00', '2045.10', '1980.40', '1500.00']);

  await page.locator('#csv-qc').selectOption({ label: 'active' });
  await page.locator('#csv-q').fill('false');
  await expect(stat(page, 'matching')).toHaveText('2');

  await page.locator('#csv-q').fill('');
  await page.locator('#csv-sc').selectOption({ label: 'total' });
  const kv = page.locator('dl.kv');
  await expect(kv).toContainText('number');
  await expect(kv).toContainText('98.75 / 3,310');
  await page.locator('#csv-sc').selectOption({ label: 'joined' });
  await expect(kv).toContainText('2021-12-01 / 2024-04-11');

  await page.getByRole('radio', { name: 'JSON' }).click();
  const { path } = await download(page, () => page.getByRole('button', { name: 'Download .json' }).click());
  const json = JSON.parse(readFileSync(path, 'utf8'));
  expect(json).toHaveLength(8);
  expect(json[0]).toMatchObject({ name: 'Grace Hopper', total: '3310.00' }); // keeps the sorted view
});

test('detects semicolon and tab delimiters; header toggle', async ({ page }) => {
  await openTool(page, 'csv-viewer');
  await page.setInputFiles('input[type=file]', fixture('semi.csv', 'a;b;c\n1;2;3\n4;5;6\n'));
  await expect(stat(page, 'delimiter')).toHaveText('semicolon');
  await expect(stat(page, 'columns')).toHaveText('3');
  await page.setInputFiles('input[type=file]', fixture('data.tsv', 'x\ty\n"quoted, with comma"\t2\n'));
  await expect(stat(page, 'delimiter')).toHaveText('tab');
  await expect(firstCells(page, 0).first()).toHaveText('quoted, with comma');
  await page.getByLabel('First row is the header').uncheck();
  await expect(stat(page, 'rows')).toHaveText('2');
  await expect(page.getByRole('button', { name: 'Sort by Column 1' })).toBeVisible();
});

test('JSON in (nested), CSV and Markdown out', async ({ page }) => {
  await openTool(page, 'csv-viewer');
  const data = [{ id: 1, name: 'A|B', address: { city: 'Pune' }, tags: ['x', 'y'] }, { id: 2, name: '=SUM(1)', extra: true }];
  await page.setInputFiles('input[type=file]', fixture('people.json', JSON.stringify(data)));
  await expect(stat(page, 'source')).toHaveText('JSON');
  await expect(page.getByRole('button', { name: 'Sort by address.city' })).toBeVisible();

  let { path } = await download(page, () => page.getByRole('button', { name: 'Download .csv' }).click());
  expect(readFileSync(path, 'utf8')).toBe('id,name,address.city,tags,extra\r\n1,A|B,Pune,"[""x"",""y""]",\r\n2,=SUM(1),,,true');
  await page.getByLabel(/safe to open in spreadsheets/).check();
  ({ path } = await download(page, () => page.getByRole('button', { name: 'Download .csv' }).click()));
  expect(readFileSync(path, 'utf8')).toContain("\r\n2,'=SUM(1),");

  await page.getByRole('radio', { name: 'Markdown' }).click();
  ({ path } = await download(page, () => page.getByRole('button', { name: 'Download .md' }).click()));
  const md = readFileSync(path, 'utf8').split('\n');
  expect(md[0]).toBe('| id | name | address.city | tags | extra |');
  expect(md[1]).toBe('| --- | --- | --- | --- | --- |');
  expect(md[2]).toBe('| 1 | A\\|B | Pune | ["x","y"] |  |');
});

test('pasted data parses as you type', async ({ page }) => {
  await openTool(page, 'csv-viewer');
  await page.getByRole('radio', { name: 'Paste data' }).click();
  await page.locator('#csv-paste').fill('k,v\none,1\ntwo,2');
  await expect(stat(page, 'rows')).toHaveText('2');
});

test('200,000 rows: parses in the background, draws only what is visible', async ({ page }) => {
  const lines = ['id,name,score,city'];
  for (let i = 1; i <= 200_000; i++) lines.push(`${i},user ${i},${(i * 37) % 1000},City ${i % 50}`);
  const big = fixture('big.csv', lines.join('\n'));
  await openTool(page, 'csv-viewer');
  const t0 = Date.now();
  await page.setInputFiles('input[type=file]', big);
  await expect(stat(page, 'rows')).toHaveText('200,000', { timeout: 30_000 });
  console.log(`200k rows parsed and shown in ${Date.now() - t0} ms`);
  expect(await page.locator('.csv-table tbody tr').count()).toBeLessThan(80);

  await page.locator('.csv-scroll').evaluate((el) => el.scrollTo(0, el.scrollHeight));
  await expect(page.locator('.csv-table tbody td.csv-rownum').last()).toHaveText('200000');

  await page.getByRole('button', { name: 'Sort by score' }).click();
  await page.locator('.csv-scroll').evaluate((el) => el.scrollTo(0, 0));
  await expect(firstCells(page, 2).first()).toHaveText('0');
  await page.locator('#csv-q').fill('user 19999');
  await expect(stat(page, 'matching')).toHaveText('11'); // 19999, 199990..199999
});

test('numbers with a decimal comma are read as such', async ({ page }) => {
  await openTool(page, 'csv-viewer');
  const kv = page.locator('dl.kv');
  // "1,234" is 1.234 here, because the other rows and the semicolons say what the comma means.
  await page.setInputFiles('input[type=file]', fixture('de.csv', 'preis;menge;ort\n1.204,50;1,250;Ulm\n12,5;2,125;Kiel\n98,75;0,001;Köln\n'));
  await expect(kv).toContainText('12.5 / 1,204.5');
  await expect(kv).toContainText('1,315.75');
  await page.getByRole('button', { name: 'Sort by preis' }).click();
  expect(await firstCells(page, 0).allInnerTexts()).toEqual(['12,5', '98,75', '1.204,50']);
  await page.locator('#csv-sc').selectOption({ label: 'menge' });
  await expect(kv).toContainText('0.001 / 2.125');
});

test('stats say what they leave out, and keep small numbers', async ({ page }) => {
  await openTool(page, 'csv-viewer');
  await page.getByRole('radio', { name: 'Paste data' }).click();
  await page.locator('#csv-paste').fill(`v,w\n${Array.from({ length: 19 }, () => '0.00001,x').join('\n')}\nn/a,x`);
  await expect(page.locator('dl.kv')).toContainText('0.00001 / 0.00001');
  await expect(page.locator('dl.kv')).not.toContainText('Sum0.0002');
  await expect(page.locator('.tool-root')).toContainText('1 filled cell isn’t a number and is left out of these figures.');
});

test('nothing gets lost: Windows-1252, UTF-16, long numbers, repeated names, one column', async ({ page }) => {
  await openTool(page, 'csv-viewer');
  const input = page.locator('input[type=file]');
  await input.setInputFiles({ name: 'a.csv', mimeType: 'text/csv', buffer: Buffer.from('name,ort\nJos\u00e9,K\u00f6ln\n', 'latin1') });
  await expect(firstCells(page, 0).first()).toHaveText('José');
  await input.setInputFiles({ name: 'a.csv', mimeType: 'text/csv', buffer: Buffer.from('\ufeffname\tort\nZoë\tŁódź\n', 'utf16le') });
  await expect(firstCells(page, 1).first()).toHaveText('Łódź');
  await input.setInputFiles(fixture('ids.json', '[{"id": 12345678901234567890, "more": [98765432109876543210], "none": {}}]'));
  await expect(firstCells(page, 0).first()).toHaveText('12345678901234567890');
  await expect(firstCells(page, 1).first()).toHaveText('[98765432109876543210]');
  await expect(firstCells(page, 2).first()).toHaveText('{}');
  await input.setInputFiles(fixture('twice.csv', 'a,a,a (2)\n1,2,3\n'));
  await page.getByRole('radio', { name: 'JSON' }).click();
  const { path } = await download(page, () => page.getByRole('button', { name: 'Download .json' }).click());
  expect(Object.values(JSON.parse(readFileSync(path, 'utf8'))[0])).toEqual(['1', '2', '3']);
  await input.setInputFiles(fixture('one.csv', 'name\nAda\nBob\n'));
  await expect(stat(page, 'rows')).toHaveText('2');
  await expect(page.locator('.tool-root')).not.toContainText('cleanly');
});

test('a .json file that isn’t a table is refused, and the last file is gone', async ({ page }) => {
  await openTool(page, 'csv-viewer');
  await page.setInputFiles('input[type=file]', fixture('good.csv', 'a,b\n1,2\n'));
  await expect(stat(page, 'rows')).toHaveText('1');
  for (const [text, says] of [['{"a": 1,', 'isn’t valid JSON'], ['3', 'Expected a JSON array'], ['[1, {"a": 2}]', 'every item']]) {
    await page.setInputFiles('input[type=file]', fixture('bad.json', text));
    await expect(page.locator('.error')).toContainText(says);
    await expect(page.locator('.csv-table')).toHaveCount(0);
  }
});
