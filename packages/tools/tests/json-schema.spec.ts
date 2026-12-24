// JSON Schema Validator & Generator (TOOL-131): the official JSON-Schema-Test-Suite (release 1.041),
// run through the same validator set-up the tool uses (no schema is ever fetched; the suite's
// remote schemas are registered up front).
import fs from 'node:fs';
import path from 'node:path';
import { registerSchema, setShouldValidateFormat, unregisterSchema, validate } from '@hyperjump/json-schema/draft-2020-12';
import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { test, expect, openTool } from './helpers';
import { dialectOf, GEN_DEFAULTS, generate, nodeAt, parseJson, validate as validateTool, type Draft } from '../src/lib/json-schema';

const ROOT = new URL('./assets/json-schema-suite/', import.meta.url).pathname;
const remotes: [string, never][] = [];
const walk = (dir: string, rel = ''): void => {
  for (const f of fs.readdirSync(dir)) {
    const p = path.join(dir, f);
    if (fs.statSync(p).isDirectory()) walk(p, `${rel}${f}/`);
    else if (f.endsWith('.json')) remotes.push([rel + f, JSON.parse(fs.readFileSync(p, 'utf8')) as never]);
  }
};
walk(path.join(ROOT, 'remotes'));

/**
 * Cases the validator doesn't pass. The two "file URI" cases are refused on purpose (a schema
 * that wasn't read from a file may not claim a file: address; the library's own suite run skips
 * them too). The draft-7 ones are edge cases of $ref next to $id in that older draft.
 */
const KNOWN: Record<string, string[]> = {
  'draft2020-12': ['ref.json › $id with file URI still resolves pointers - *nix', 'ref.json › $id with file URI still resolves pointers - windows'],
  'draft2019-09': ['ref.json › $id with file URI still resolves pointers - *nix', 'ref.json › $id with file URI still resolves pointers - windows'],
  draft7: [
    'ref.json › $ref prevents a sibling $id from changing the base uri › $ref resolves to /definitions/base_foo, data does not validate',
    'ref.json › $ref prevents a sibling $id from changing the base uri › $ref resolves to /definitions/base_foo, data validates',
    'ref.json › $id with file URI still resolves pointers - *nix',
    'ref.json › $id with file URI still resolves pointers - windows',
    'refRemote.json › base URI change - change folder in subschema',
  ],
};

test.describe.serial('official test suite', () => { // the validator's schema registry is shared
for (const [dir, draft] of [['draft2020-12', '2020-12'], ['draft2019-09', '2019-09'], ['draft7', '07']] as [string, Draft][]) {
  test(`official test suite: ${dir}`, async () => {
    test.setTimeout(300_000);
    setShouldValidateFormat(undefined as never); // the draft's own default, as the suite expects
    const registered: string[] = [];
    for (const [rel, s] of remotes) {
      const uri = `http://localhost:1234/${rel}`;
      try { registerSchema(s, uri, dialectOf(draft)); registered.push(uri); } catch { /* registered by its $id already */ }
    }
    const failures: string[] = [];
    let count = 0, n = 0;
    for (const f of fs.readdirSync(path.join(ROOT, 'tests', dir)).filter((x) => x.endsWith('.json'))) {
      for (const group of JSON.parse(fs.readFileSync(path.join(ROOT, 'tests', dir, f), 'utf8'))) {
        const id = `https://suite.tinybench.invalid/${dir}/${n++}.json`;
        let check: (v: unknown) => { valid: boolean };
        try { registerSchema(group.schema, id, dialectOf(draft)); check = await validate(id) as never; }
        catch { failures.push(`${f} › ${group.description}`); count += group.tests.length; try { unregisterSchema(id); } catch { /* */ } continue; }
        for (const t of group.tests) { count++; if (check(t.data).valid !== t.valid) failures.push(`${f} › ${group.description} › ${t.description}`); }
        unregisterSchema(id);
      }
    }
    for (const uri of registered) unregisterSchema(uri);
    console.log(`${dir}: ${count - failures.length} of ${count} pass`);
    expect(failures).toEqual(KNOWN[dir]);
  });
}

});

/* ---------------- The tool ---------------- */

const fill = async (page: Page, label: string, text: string) => page.getByLabel(label, { exact: true }).fill(text);

test('the example shows every problem with its line and column, in plain English', async ({ page }) => {
  await openTool(page, 'json-schema-validator');
  const r = page.getByTestId('js-result');
  await expect(r).toContainText('Not valid: 3 problems (draft 2020-12)');
  await expect(r).toContainText('Line 3:12/email');
  await expect(r).toContainText('Line 4:10/age');
  await expect(r).toContainText('Line 5:20/tags/1 Expected a string');
  // Clicking a problem selects the value in the data box.
  await r.getByRole('button', { name: 'Line 5:20' }).click();
  const sel = await page.getByLabel('JSON data', { exact: true }).evaluate((t: HTMLTextAreaElement) => t.value.slice(t.selectionStart, t.selectionEnd));
  expect(sel).toBe('42');
  await fill(page, 'JSON data', '{"name": "Ada", "email": "ada@example.com", "age": 36, "tags": ["math"]}');
  await expect(r).toContainText('Valid: the JSON matches the schema');
});

test('formats can be left unchecked; missing and extra properties are named', async ({ page }) => {
  await openTool(page, 'json-schema-validator');
  await fill(page, 'JSON data', '{"email": "nope", "extra": 1}');
  const r = page.getByTestId('js-result');
  await expect(r).toContainText('required property: name');
  await expect(r).toContainText('extra');
  await expect(r).toContainText('/email');
  await page.getByRole('checkbox', { name: /Check formats/ }).uncheck();
  await expect(r).not.toContainText('/email');
});

test('the draft comes from $schema; draft 7 rules apply to a draft 7 schema', async ({ page }) => {
  await openTool(page, 'json-schema-validator');
  // In draft 7, "items" as an array checks positions; in 2020-12 that's "prefixItems".
  await fill(page, 'Schema', '{"$schema": "http://json-schema.org/draft-07/schema#", "items": [{"type": "string"}], "additionalItems": false}');
  await fill(page, 'JSON data', '["a", 1]');
  await expect(page.getByRole('radio', { name: 'Auto (Draft 7)' })).toBeVisible();
  await expect(page.getByTestId('js-result')).toContainText('Not valid');
  await expect(page.getByTestId('js-result')).toContainText('(draft 7)');
  await fill(page, 'JSON data', '["a"]');
  await expect(page.getByTestId('js-result')).toContainText('Valid');
});

test('$ref inside the schema works; a $ref to the web is reported, never fetched; bad JSON says where', async ({ page }) => {
  const requests: string[] = [];
  page.on('request', (r) => { if (!r.url().startsWith('http://localhost') && !r.url().startsWith('http://127.0.0.1')) requests.push(r.url()); });
  await openTool(page, 'json-schema-validator');
  await fill(page, 'Schema', '{"$defs": {"pos": {"type": "integer", "minimum": 1}}, "type": "array", "items": {"$ref": "#/$defs/pos"}}');
  await fill(page, 'JSON data', '[1, 2, 0]');
  await expect(page.getByTestId('js-result')).toContainText('/2');
  await fill(page, 'Schema', '{"$ref": "https://example.com/address.schema.json"}');
  await expect(page.getByTestId('js-result')).toContainText('refers to another schema that isn’t included');
  expect(requests.filter((u) => /(^|\.)example\.com$/.test(new URL(u).hostname))).toEqual([]);
  await fill(page, 'Schema', '{"type": "object",}');
  await expect(page.getByTestId('js-result')).toContainText('The schema isn’t valid JSON');
  await expect(page.getByTestId('js-result')).toContainText('line 1');
});

test('generated schemas: types, required, formats, nullable and enums', () => {
  const samples = [
    { id: 1, name: 'a', email: 'a@x.io', role: 'admin', when: '2024-01-02T03:04:05Z', score: 1 },
    { id: 2, name: 'b', email: 'b@x.io', role: 'user', when: '2024-02-02T03:04:05Z', score: 2.5, team: null },
    { id: 3, name: 'c', email: 'c@x.io', role: 'user', when: '2024-03-02T03:04:05Z', score: 3, team: 'x' },
  ];
  const s = generate(samples, { ...GEN_DEFAULTS, enums: true }) as any;
  expect(s.$schema).toBe('https://json-schema.org/draft/2020-12/schema');
  expect(s.required).toEqual(['id', 'name', 'email', 'role', 'when', 'score']);
  expect(s.properties.id).toEqual({ type: 'integer' });
  expect(s.properties.score).toEqual({ type: 'number' });
  expect(s.properties.email).toEqual({ type: 'string', format: 'email' });
  expect(s.properties.when).toEqual({ type: 'string', format: 'date-time' });
  expect(s.properties.role).toEqual({ type: 'string', enum: ['admin', 'user'] });
  expect(s.properties.team).toEqual({ type: ['null', 'string'] });
  expect(generate([{ a: [{ b: 1 }, { b: 2, c: true }] }]) as any).toMatchObject({ properties: { a: { type: 'array', items: { required: ['b'], properties: { c: { type: 'boolean' } } } } } });
});

test('positions: a JSON pointer finds its value, even with escapes', () => {
  const text = '{\n  "a/b": [10, {"~k": true}]\n}';
  const p = parseJson(text, 'data');
  if (!p.ok) throw new Error('parse');
  const n = nodeAt(p.tree, '#/a~1b/1/~0k')!;
  expect(text.slice(n.offset, n.offset + n.length)).toBe('true');
});

test('generate, then validate a sample with the new schema', async ({ page }) => {
  await openTool(page, 'json-schema-validator');
  await page.getByRole('radio', { name: 'Generate a schema' }).click();
  await expect(page.getByTestId('js-generated')).toHaveValue(/"format": "date-time"/);
  await page.getByRole('checkbox', { name: 'No extra properties' }).check();
  await expect(page.getByTestId('js-generated')).toHaveValue(/"additionalProperties": false/);
  await page.getByRole('button', { name: 'Validate a sample with it' }).click();
  await expect(page.getByTestId('js-result')).toContainText('Valid: the JSON matches the schema');
});

test('JSON Formatter and JSON to TypeScript send their JSON here', async ({ page, context }) => {
  await openTool(page, 'json-formatter');
  await page.locator('textarea').first().fill('{"x": 1}');
  let [tab] = await Promise.all([context.waitForEvent('page'), page.getByRole('button', { name: 'Validate against a schema' }).click()]);
  await expect(tab.getByLabel('JSON data', { exact: true })).toHaveValue('{"x": 1}');
  await openTool(page, 'json-to-typescript');
  await page.getByLabel('JSON', { exact: true }).fill('[{"x": 1}, {"x": 2, "y": "a"}]');
  [tab] = await Promise.all([context.waitForEvent('page'), page.getByRole('button', { name: 'Make a JSON Schema' }).click()]);
  await expect(tab.getByTestId('js-generated')).toHaveValue(/"required": \[\s*"x"\s*\]/);
});

for (const scheme of ['light', 'dark'] as const) {
  test(`accessibility (${scheme})`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await openTool(page, 'json-schema-validator');
    await expect(page.getByTestId('js-result')).toContainText('Not valid');
    await page.waitForTimeout(300);
    let r = await new AxeBuilder({ page }).include('.tool-root').withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
    expect(r.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(', ')}`)).toEqual([]);
    await page.getByRole('radio', { name: 'Generate a schema' }).click();
    await page.waitForTimeout(300);
    r = await new AxeBuilder({ page }).include('.tool-root').withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
    expect(r.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(', ')}`)).toEqual([]);
  });
}

test('a picked draft wins over $schema, and draft 6 is read as draft 7', async () => {
  const items = { items: [{ type: 'string' }] }; // positions in draft 7, a mistake in 2020-12
  const latest = { $schema: 'https://json-schema.org/draft/2020-12/schema', ...items };
  await expect(validateTool(latest, [1], '2020-12')).rejects.toThrow('doesn’t follow the rules of its draft');
  expect((await validateTool(latest, [1], '07', { formats: true, asDraft: true })).valid).toBe(false);
  expect((await validateTool({ $schema: 'http://json-schema.org/draft-06/schema#', ...items }, [1], '07')).valid).toBe(false);
  await expect(validateTool({ $schema: 'http://json-schema.org/draft-04/schema#' }, 1, '2020-12')).rejects.toThrow('draft-04');
});

test('a generated schema accepts its own samples', async () => {
  const near = ['09:30:00', '2024-05-01 09:30:00Z', '2024-05-01T09:30Z', '2024-05-01T09:30:00+0530', 'jösé@example.com', 'a b@example.com', 'http://example.com/ä', 'http://example.com/{id}', '25:00:00Z', '1.2.3.4', 'x@y'];
  const right = ['2024-05-01T09:30:00.5+05:30', '09:30:00Z', 'a.b+c@mail.example.com', 'https://example.com/a%20b?c=d#e', '10.0.0.1', '2024-02-28'];
  for (const s of [...near, ...right]) expect((await validateTool(generate([s]), s, '2020-12')).problems, s).toEqual([]);
  for (const s of right) expect(generate([s]), s).toHaveProperty('format');
  expect(generate([{ constructor: 1 }, {}])).not.toHaveProperty('required'); // every object has one, but not as its own
});

test('a problem names a key as it is written', async () => {
  const { problems } = await validateTool({ properties: { 'größe b': { type: 'string' } } }, { 'größe b': 1 }, '2020-12');
  expect(problems[0]).toMatchObject({ path: '/größe b', schemaPaths: ['#/properties/größe b/type'] });
});

test('the validator’s own words are the library’s, for every message', async () => {
  const { FluentBundle, FluentResource } = await import('@fluent/bundle');
  const { SAY, textOf } = await import('../src/lib/json-schema-errors');
  const { default: ftl } = await import(new URL('../../../node_modules/@hyperjump/json-schema-errors/src/translations/en-US.js', import.meta.url).href) as { default: string };
  const own = new FluentBundle('en-US', { useIsolating: false });
  own.addResource(new FluentResource(ftl));
  expect([...ftl.matchAll(/^([\w-]+) = /gm)].map((m) => m[1]).sort()).toEqual([...Object.keys(SAY), 'property-name'].sort());
  const samples: Record<string, (string | number)[]> = {
    type: ['string', 'array', 'integer', 'null'], scope: ['all', 'names', 'patterns', 'both'], kind: ['exactly', 'atMost', 'between', 'atLeast'], quantifier: ['one', 'all', 'some'],
    ...Object.fromEntries(['types', 'expectedTypes', 'expected', 'format', 'keyword', 'pattern', 'patterns', 'properties', 'property', 'required'].map((k) => [k, [`<${k}>`]])),
  };
  for (const [id, [values]] of Object.entries(SAY)) {
    let cases: Record<string, string | number>[] = [{}];
    for (const v of values.split(' ').filter(Boolean)) cases = cases.flatMap((c) => (samples[v] ?? [0, 1, 2, 1234.5]).map((x) => ({ ...c, [v]: x })));
    for (const c of cases) {
      const want = own.formatPattern(own.getMessage(id)!.value!, c);
      expect(textOf(id + Object.entries(c).map(([k, x]) => `\uE000${k}\uE001${x}`).join('')), `${id} ${JSON.stringify(c)}`).toBe(want);
    }
  }
});

test('a problem shows its options, and small limits keep their digits', async ({ page }) => {
  const problems = async (schema: unknown, data: unknown) => (await validateTool(schema, data, '2020-12')).problems;
  expect((await problems({ minimum: 0.0005, multipleOf: 0.00001 }, 1e-7)).map((p) => p.message)).toEqual(['Expected a number greater than or equal to 0.0005', 'Expected a number that is a multiple of 0.00001']);
  expect((await problems({ enum: ['a', 1, null] }, 2))[0].message).toBe('Expected one of "a", 1, or null');
  expect((await problems({ not: { type: 'object', required: ['a'] } }, { a: 1 }))[0]).toMatchObject({
    message: 'Expected at least one of the following to be true', options: [[{ message: 'The value is not an object' }], [{ message: 'The value is an object without property \'a\'' }]],
  });
  // Conditions inside a "not" are counted, with only some of the values given.
  await problems({ not: { oneOf: [{ minLength: 1 }, { maxLength: 0 }, { type: 'number' }] } }, 'x');
  await problems({ not: { anyOf: [{ minLength: 1 }, { type: 'number' }] } }, 'x');
  await openTool(page, 'json-schema-validator');
  await fill(page, 'Schema', '{"oneOf": [{"type": "string"}, {"minLength": 3}]}');
  await fill(page, 'JSON data', '"abcd"');
  await expect(page.locator('.js-problems')).toContainText('Expected the value to satisfy only one of the following optionsThe value is a stringThe value is either not a string or has at least 3 characters'.replace('options', 'options (schema #/oneOf)'));
});
