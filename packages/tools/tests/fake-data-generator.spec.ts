// Fake Data Generator (TOOL-132).
import AxeBuilder from '@axe-core/playwright';
import { readFile } from 'node:fs/promises';
import { unzipSync } from 'fflate';
import { test, expect, openTool } from './helpers';
import { errorReply } from '../src/i18n/errors';
import { errorText } from '../src/i18n/error-text';
import { DEFAULT_SHAPE, LOCALES, fromJsonSchema, fromTypeScript, generateRows, render, rng, type Shape } from '../src/lib/fake-data';

/** What the page says when `f` can't work. */
const said = (f: () => unknown) => { try { f(); return ''; } catch (e) { return errorText(errorReply(e)); } };
const PINNED = 'id,name,email,city,signed_up,plan\r\n1,Richard Gonzalez,richard.gonzalez36@example.com,Burlington,2023-01-22,pro\r\n2,John Johnson,john.johnson@example.com,Springfield,2025-08-17,free\r\n';
const PINNED_RNG = ['0.561654', '0.856289', '0.826736'];
const big = (rows: number): Shape => ({ ...DEFAULT_SHAPE, tables: [{ ...DEFAULT_SHAPE.tables[0], rows, fields: [...DEFAULT_SHAPE.tables[0].fields, { name: 'id2', kind: 'uuid' }, { name: 'bio', kind: 'sentence' }, { name: 'score', kind: 'decimal', min: 0, max: 100, decimals: 1, nulls: 0.2 }] }] });

test('the same seed gives the same data; another seed gives other data', () => {
  const a = render(DEFAULT_SHAPE.tables[1], generateRows(DEFAULT_SHAPE).get('orders')!, 'csv');
  const b = render(DEFAULT_SHAPE.tables[1], generateRows(structuredClone(DEFAULT_SHAPE)).get('orders')!, 'csv');
  expect(a).toBe(b);
  const c = render(DEFAULT_SHAPE.tables[1], generateRows({ ...DEFAULT_SHAPE, seed: 'other' }).get('orders')!, 'csv');
  expect(c).not.toBe(a);
  // Pinned output for the default seed: a change to the generator must be deliberate.
  expect(render(DEFAULT_SHAPE.tables[0], generateRows(DEFAULT_SHAPE).get('customers')!.slice(0, 2), 'csv')).toBe(PINNED);
  expect(Array.from({ length: 3 }, rng('x')).map((v) => v.toFixed(6))).toEqual(PINNED_RNG);
});

test('references point at rows that exist; values stay in their ranges; emails match names', () => {
  const out = generateRows(DEFAULT_SHAPE);
  const ids = new Set(out.get('customers')!.map((r) => r[0]));
  const orders = out.get('orders')!;
  expect(orders).toHaveLength(300);
  for (const o of orders) {
    expect(ids.has(o[1])).toBe(true);
    expect(o[3] as number).toBeGreaterThanOrEqual(5); expect(o[3] as number).toBeLessThanOrEqual(500);
  }
  for (const c of out.get('customers')!) {
    const [first, last] = String(c[1]).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').split(' ');
    expect(String(c[2])).toMatch(new RegExp(`^${first.replace(/[^a-z0-9]/g, '')}\\.${last.replace(/[^a-z0-9]/g, '')}\\d*@example\\.`));
    expect(['free', 'pro', 'team']).toContain(c[5]);
    expect(String(c[4]) >= '2023-01-01' && String(c[4]) <= '2025-12-31').toBe(true);
  }
  // Tables that refer to each other in a loop are refused.
  expect(said(() => generateRows({ ...DEFAULT_SHAPE, tables: [{ name: 'a', rows: 1, fields: [{ name: 'x', kind: 'ref', ref: 'b.y' }] }, { name: 'b', rows: 1, fields: [{ name: 'y', kind: 'ref', ref: 'a.x' }] }] }))).toMatch(/loop/);
});

test('phone numbers are from the ranges for examples, and nothing else changed for a seed', () => {
  const phones = (locale: string) => generateRows({ seed: 's', locale, tables: [{ name: 'p', rows: 200, fields: [{ name: 'phone', kind: 'phone' }, { name: 'n', kind: 'integer' }] }] }).get('p')!;
  for (const [locale, range] of [['en-US', /^\(\d{3}\) 555-01\d\d$/], ['en-GB', /^07700 900\d{3}$/], ['de-DE', /^\+49 30 23125\d{3}$/], ['fr-FR', /^\+33 1 99 00 \d\d \d\d$/]] as const) {
    for (const [p] of phones(locale)) expect(p).toMatch(range);
  }
  expect(phones('en-US').slice(0, 3).map((r) => r[1])).toEqual([524, 663, 646]);
});

test('email domains are only the three that are reserved for examples, in every locale', () => {
  // example.co.uk, example.in and the like can belong to someone; example.com, .org and .net can't.
  for (const loc of LOCALES) expect(loc.domains.slice().sort(), loc.id).toEqual(['example.com', 'example.net', 'example.org']);
  for (const loc of LOCALES) {
    const rows = generateRows({ seed: 'd', locale: loc.id, tables: [{ name: 'p', rows: 300, fields: [{ name: 'email', kind: 'email' }, { name: 'n', kind: 'integer' }] }] }).get('p')!;
    const domains = new Set(rows.map(([e]) => String(e).split('@')[1]));
    expect([...domains].sort(), loc.id).toEqual(['example.com', 'example.net', 'example.org']);
  }
});

test('one end of a range is enough, and names can have dots', () => {
  const one = (f: object) => generateRows({ seed: 's', locale: 'en-US', tables: [{ name: 't', rows: 300, fields: [{ name: 'x', kind: 'integer', ...f }] }] }).get('t')!.map((r) => r[0] as number);
  expect(Math.min(...one({ min: 5000 }))).toBeGreaterThanOrEqual(5000);
  expect(Math.max(...one({ max: -5 }))).toBeLessThanOrEqual(-5);
  const words = generateRows({ seed: 's', locale: 'en-US', tables: [{ name: 't', rows: 50, fields: [{ name: 'x', kind: 'words', min: 10 }] }] }).get('t')!;
  for (const [w] of words) expect(String(w).split(' ').length).toBeGreaterThanOrEqual(10);
  const shape: Shape = { seed: 's', locale: 'en-US', tables: [{ name: 'b', rows: 5, fields: [{ name: 'a', kind: 'ref', ref: 'my.a.id' }] }, { name: 'my.a', rows: 5, fields: [{ name: 'id', kind: 'id' }] }] };
  const rows = generateRows(shape).get('b')!;
  expect(rows.every((r) => Number(r[0]) > 0)).toBe(true);
  expect(render(shape.tables[0], rows, 'sql', { createTable: true, tables: shape.tables })).toContain('"a" INTEGER REFERENCES "my.a"("id")');
});

test('references follow a new name, and what can’t work is said instead of leaving columns empty', async ({ page }) => {
  await openTool(page, 'fake-data-generator');
  const generate = page.getByRole('button', { name: 'Generate' }), error = page.locator('.tool-root .error');
  await page.getByLabel('Table name').first().fill('people');
  await page.locator('#fd-t0-f0-name').fill('no');
  await expect(page.locator('#fd-t1-f1-ref')).toHaveValue('people.no');
  await generate.click();
  await expect(page.getByTestId('fd-summary')).toContainText('100 people, 300 orders');
  await page.locator('#fd-t0-f1-name').fill('no');
  await generate.click();
  await expect(error).toContainText('Every field in people needs its own name.');
  await page.locator('#fd-t0-f1-name').fill('name');
  await page.getByRole('button', { name: 'Remove field no' }).click();
  await generate.click();
  await expect(error).toContainText('Choose the field that customer_id in orders refers to.');
  await page.locator('#fd-t1-f3-min').fill('0,5');
  await page.locator('#fd-t1-f3-min').blur();
  await expect(page.locator('#fd-t1-f3-min')).toHaveValue('0.5');
});

test('CSV quotes where needed, SQL escapes and batches, JSON and NDJSON parse', () => {
  const t = { name: 'notes', rows: 3, fields: [{ name: 'id', kind: 'id' as const }, { name: 'text', kind: 'constant' as const, value: 'He said "hi", it\'s fine' }, { name: 'n', kind: 'integer' as const, min: 1, max: 1, nulls: 0 }] };
  const rows = generateRows({ seed: 's', locale: 'en-US', tables: [t] }).get('notes')!;
  expect(render(t, rows, 'csv').split('\r\n')[1]).toBe('1,"He said ""hi"", it\'s fine",1');
  const sql = render(t, rows, 'sql', { createTable: true });
  expect(sql).toContain('CREATE TABLE "notes" (\n  "id" INTEGER PRIMARY KEY,\n  "text" TEXT,\n  "n" INTEGER\n);');
  expect(sql).toContain(`(1, 'He said "hi", it''s fine', 1)`);
  expect(JSON.parse(render(t, rows, 'json'))).toHaveLength(3);
  expect(render(t, rows, 'ndjson').trim().split('\n').map((l) => JSON.parse(l).id)).toEqual([1, 2, 3]);
  const many = generateRows({ seed: 's', locale: 'en-US', tables: [{ ...t, rows: 1201 }] }).get('notes')!;
  expect(render(t, many, 'sql').match(/INSERT INTO/g)).toHaveLength(3);
});

test('shapes from a JSON Schema and from a TypeScript type', () => {
  const s = fromJsonSchema(JSON.stringify({ title: 'User', type: 'object', properties: { id: { type: 'integer' }, email: { type: 'string', format: 'email' }, role: { enum: ['admin', 'user'] }, born: { type: 'string', format: 'date' }, nick: { type: ['string', 'null'] }, score: { type: 'number', minimum: 1, maximum: 5 } } }));
  expect(s.name).toBe('user');
  expect(s.fields.map((f) => f.kind)).toEqual(['id', 'email', 'enum', 'date', 'words', 'decimal']);
  expect(s.fields[4].nulls).toBe(0.1);
  const t = fromTypeScript('export interface BlogPost {\n  id: number;\n  title: string; // headline\n  authorEmail: string;\n  status: "draft" | "published";\n  createdAt: Date;\n  tags?: string[];\n  meta: { a: string; b: number };\n}');
  expect(t.name).toBe('blog_posts');
  expect(t.fields.map((f) => [f.name, f.kind])).toEqual([['id', 'id'], ['title', 'sentence'], ['authorEmail', 'email'], ['status', 'enum'], ['createdAt', 'datetime'], ['tags', 'words'], ['meta', 'words']]);
  expect(t.fields[3].values).toEqual(['draft', 'published']);
  expect(said(() => fromJsonSchema('{"type": "string"}'))).toMatch(/properties/);
});

test('100,000 rows generate in the worker in under 3 s, and the page stays responsive', async ({ page }) => {
  test.setTimeout(120_000);
  await openTool(page, 'fake-data-generator');
  await page.getByLabel('Rows').first().fill('100000');
  await page.getByRole('button', { name: 'Remove table' }).nth(1).click();
  await page.getByRole('radio', { name: 'CSV' }).click();
  const t0 = Date.now();
  await page.getByRole('button', { name: 'Generate' }).click();
  // While it runs, the page still answers.
  const ticks = await page.evaluate(() => new Promise<number>((res) => { let n = 0; const id = setInterval(() => n++, 20); setTimeout(() => { clearInterval(id); res(n); }, 300); }));
  expect(ticks).toBeGreaterThan(8);
  await expect(page.getByTestId('fd-summary')).toContainText('100,000 customers', { timeout: 30_000 });
  const secs = Number(/in ([\d.]+) s/.exec(await page.getByTestId('fd-summary').innerText())![1]);
  console.log(`100k rows: ${secs} s in the worker, ${(Date.now() - t0) / 1000} s overall`);
  expect(secs).toBeLessThan(process.env.CI ? 9 : 3);
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download customers.csv' }).click()]);
  const text = await readFile((await dl.path())!, 'utf8');
  expect(text.trim().split('\r\n')).toHaveLength(100_001);
  // And the same seed in Node gives the same file.
  const shape: Shape = { ...DEFAULT_SHAPE, tables: [{ ...DEFAULT_SHAPE.tables[0], rows: 100_000 }] };
  expect(text).toBe(render(shape.tables[0], generateRows(shape).get('customers')!, 'csv'));
  expect(big(10).tables[0].fields).toHaveLength(9);
});

test('two linked tables download as a ZIP; SQL has CREATE TABLE with REFERENCES', async ({ page }) => {
  await openTool(page, 'fake-data-generator');
  await page.getByRole('radio', { name: 'SQL' }).click();
  await page.getByRole('button', { name: 'Generate' }).click();
  await expect(page.getByTestId('fd-summary')).toContainText('100 customers, 300 orders');
  await expect(page.getByTestId('fd-preview').locator('tbody tr')).toHaveCount(20);
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download all (ZIP)' }).click()]);
  const files = unzipSync(new Uint8Array(await readFile((await dl.path())!)));
  expect(Object.keys(files).sort()).toEqual(['customers.sql', 'orders.sql']);
  expect(new TextDecoder().decode(files['orders.sql'])).toContain('"customer_id" INTEGER REFERENCES "customers"("id")');
});

test('adding a table from a TypeScript type, then opening it in CSV Viewer', async ({ page, context }) => {
  await openTool(page, 'fake-data-generator');
  await page.getByText('Start from a JSON Schema or a TypeScript type').click();
  await page.getByLabel('Schema or type').fill('interface Pet { id: number; name: string; kind: "cat" | "dog" }');
  await page.getByRole('button', { name: 'Add from TypeScript' }).click();
  await expect(page.getByRole('group', { name: 'Table pets' })).toBeVisible();
  await page.getByRole('button', { name: 'Generate' }).click();
  await page.getByRole('radio', { name: 'pets' }).click();
  await expect(page.getByTestId('fd-preview').locator('thead')).toContainText('idnamekind');
  const [tab] = await Promise.all([context.waitForEvent('page'), page.getByRole('button', { name: 'Open in CSV Viewer' }).click()]);
  await expect(tab.locator('body')).toContainText('pets.csv', { timeout: 15_000 });
});

for (const scheme of ['light', 'dark'] as const) {
  test(`accessibility (${scheme})`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await openTool(page, 'fake-data-generator');
    await page.getByRole('button', { name: 'Generate' }).click();
    await expect(page.getByTestId('fd-summary')).toBeVisible();
    await page.getByText('Start from a JSON Schema or a TypeScript type').click();
    await page.waitForTimeout(300);
    const r = await new AxeBuilder({ page }).include('.tool-root').withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
    expect(r.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(', ')}`)).toEqual([]);
  });
}
