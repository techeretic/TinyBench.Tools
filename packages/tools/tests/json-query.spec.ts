import { test, expect, openTool } from './helpers';
import { query, normalizedPath } from '../src/lib/jsonpath';

/* The examples in RFC 9535, run against the evaluator directly. */
const store = {
  store: {
    book: [
      { category: 'reference', author: 'Nigel Rees', title: 'Sayings of the Century', price: 8.95 },
      { category: 'fiction', author: 'Evelyn Waugh', title: 'Sword of Honour', price: 12.99 },
      { category: 'fiction', author: 'Herman Melville', title: 'Moby Dick', isbn: '0-553-21311-3', price: 8.99 },
      { category: 'fiction', author: 'J. R. R. Tolkien', title: 'The Lord of the Rings', isbn: '0-395-19395-8', price: 22.99 },
    ],
    bicycle: { color: 'red', price: 399 },
  },
};
const [rees, waugh, melville, tolkien] = store.store.book;
const filt = { a: [3, 5, 1, 2, 4, 6, { b: 'j' }, { b: 'k' }, { b: {} }, { b: 'kilo' }], o: { p: 1, q: 2, r: 3, s: 5, t: { u: 6 } }, e: 'f' };
const desc = { o: { j: 1, k: 2 }, a: [5, 3, [{ j: 4 }, { k: 6 }]] };
const letters = ['a', 'b', 'c', 'd', 'e', 'f', 'g'];
const nulls = { a: null, b: [null], c: [{}], null: 1 };
const vals = (doc: unknown, q: string) => query(doc, q).map((m) => m.value);

const CASES: [string, unknown, string, unknown[]][] = [
  // 1.5, table 3
  ['authors', store, '$.store.book[*].author', ['Nigel Rees', 'Evelyn Waugh', 'Herman Melville', 'J. R. R. Tolkien']],
  ['all authors', store, '$..author', ['Nigel Rees', 'Evelyn Waugh', 'Herman Melville', 'J. R. R. Tolkien']],
  ['store contents', store, '$.store.*', [store.store.book, store.store.bicycle]],
  ['store prices', store, '$.store..price', [8.95, 12.99, 8.99, 22.99, 399]],
  ['third book', store, '$..book[2]', [melville]],
  ['third author', store, '$..book[2].author', ['Herman Melville']],
  ['no publisher', store, '$..book[2].publisher', []],
  ['last book', store, '$..book[-1]', [tolkien]],
  ['first two (union)', store, '$..book[0,1]', [rees, waugh]],
  ['first two (slice)', store, '$..book[:2]', [rees, waugh]],
  ['with isbn', store, '$..book[?@.isbn]', [melville, tolkien]],
  ['cheaper than 10', store, '$..book[?@.price<10]', [rees, melville]],
  // 2.3.4 slices
  ['slice 1:3', letters, '$[1:3]', ['b', 'c']],
  ['slice 5:', letters, '$[5:]', ['f', 'g']],
  ['slice step 2', letters, '$[1:5:2]', ['b', 'd']],
  ['slice negative step', letters, '$[5:1:-2]', ['f', 'd']],
  ['slice reversed', letters, '$[::-1]', ['g', 'f', 'e', 'd', 'c', 'b', 'a']],
  // 2.3.5 filters
  ['member equals', filt, "$.a[?@.b == 'kilo']", [{ b: 'kilo' }]],
  ['parenthesized', filt, "$.a[?(@.b == 'kilo')]", [{ b: 'kilo' }]],
  ['greater than', filt, '$.a[?@>3.5]', [5, 4, 6]],
  ['has member', filt, '$.a[?@.b]', [{ b: 'j' }, { b: 'k' }, { b: {} }, { b: 'kilo' }]],
  ['has children', filt, '$[?@.*]', [filt.a, filt.o]],
  ['nested filter', filt, '$[?@[?@.b]]', [filt.a]],
  ['two filters', filt, '$.o[?@<3, ?@<3]', [1, 2, 1, 2]],
  ['or', filt, '$.a[?@<2 || @.b == "k"]', [1, { b: 'k' }]],
  ['match', filt, '$.a[?match(@.b, "[jk]")]', [{ b: 'j' }, { b: 'k' }]],
  ['search', filt, '$.a[?search(@.b, "[jk]")]', [{ b: 'j' }, { b: 'k' }, { b: 'kilo' }]],
  ['and', filt, '$.o[?@>1 && @<4]', [2, 3]],
  ['or exists', filt, '$.o[?@.u || @.x]', [{ u: 6 }]],
  ['nothing == nothing', filt, '$.a[?@.b == $.x]', [3, 5, 1, 2, 4, 6]],
  ['self equal', filt, '$.a[?@ == @]', filt.a],
  // 2.5.2 descendants
  ['descendant name', desc, '$..j', [1, 4]],
  ['descendant index', desc, '$..[0]', [5, { j: 4 }]],
  ['descendant union', desc, '$.o..[*, *]', [1, 2, 1, 2]],
  ['descendant indexes', desc, '$.a..[0, 1]', [5, 3, { j: 4 }, { k: 6 }]],
  // 2.6 null
  ['null value', nulls, '$.a', [null]],
  ['index into null', nulls, '$.a[0]', []],
  ['null in array', nulls, '$.b[0]', [null]],
  ['member named null', nulls, '$.null', [1]],
  ['equals null', nulls, '$.b[?@==null]', [null]],
  // 2.4 functions
  ['length', store, '$..book[?length(@.title) > 15].author', ['Nigel Rees', 'J. R. R. Tolkien']],
  ['count', store, '$.store[?count(@.*) == 2]', [store.store.bicycle]],
  ['value', store, "$.store[?value(@..color) == 'red']", [store.store.bicycle]],
];

for (const [name, doc, q, want] of CASES) {
  test(`json query (RFC 9535): ${name}: ${q}`, () => { expect(vals(doc, q)).toEqual(want); });
}

test('json query: normalized paths and invalid queries', () => {
  expect(query(store, '$..book[?@.isbn].title').map((m) => normalizedPath(m.path))).toEqual(["$['store']['book'][2]['title']", "$['store']['book'][3]['title']"]);
  expect(normalizedPath(["it's", 'a\nb', '\u0001'])).toBe("$['it\\'s']['a\\nb']['\\u0001']");
  for (const bad of ['', 'store', '$.', '$[', '$[01]', '$[-0]', '$[?@.a == @.*]', '$[?count(@.a)]', '$[?length(@.*) > 1]', '$[?!@.a == 1]', '$[?foo(@)]', ' $', '$ ', "$['a]", '$[?@.a == 1 = 2]']) {
    expect(() => query(store, bad), bad).toThrow();
  }
});

/* The page */
test('json query page: examples, paths, copy, errors (TOOL-71)', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await openTool(page, 'json-query');
  // the sample and default query are ready to use
  await expect(page.getByTestId('jq-count')).toHaveText('4 matches');
  expect(JSON.parse((await page.getByTestId('jq-out').textContent())!)).toEqual(['Nigel Rees', 'Evelyn Waugh', 'Herman Melville', 'J. R. R. Tolkien']);

  await page.getByRole('button', { name: 'Cheap titles' }).click();
  await expect(page.locator('#jq-q')).toHaveValue('$.store.book[?@.price < 10].title');
  await expect(page.getByRole('button', { name: 'Cheap titles' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('jq-count')).toHaveText('2 matches');
  expect(JSON.parse((await page.getByTestId('jq-out').textContent())!)).toEqual(['Sayings of the Century', 'Moby Dick']);
  await page.getByRole('radio', { name: 'Paths' }).click();
  expect(JSON.parse((await page.getByTestId('jq-out').textContent())!)).toEqual(["$['store']['book'][0]['title']", "$['store']['book'][2]['title']"]);

  // clicking a row copies its path
  await page.getByTestId('jq-list').getByRole('button').nth(1).click();
  await expect(page.getByTestId('jq-list')).toContainText('Path copied');
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe("$['store']['book'][2]['title']");

  // stray spaces around a typed query are fine; a bad query points at the problem
  await page.locator('#jq-q').fill('  $..bicycle.color  ');
  await expect(page.getByTestId('jq-count')).toHaveText('1 match');
  await page.locator('#jq-q').fill('$.store.book[?@.price <]');
  await expect(page.locator('.tool-root')).toContainText('Unexpected “]” in filter.');
  await expect(page.getByTestId('jq-caret')).toHaveText('$.store.book[?@.price <]\n' + ' '.repeat(23) + '^');

  // no matches, then broken JSON
  await page.locator('#jq-q').fill('$.nothing');
  await expect(page.getByTestId('jq-count')).toHaveText('No matches');
  await page.locator('#jq-json').fill('{\n  "a": 1,\n  "b": \n}');
  await expect(page.locator('.tool-root')).toContainText('This isn’t valid JSON: unexpected character at line 4, column 1.');
  await page.locator('#jq-json').fill('[{"id": 1, "tags": ["x"]}, {"id": 2, "tags": []}]');
  await page.locator('#jq-q').fill('$[?length(@.tags) > 0].id');
  expect(JSON.parse((await page.getByTestId('jq-out').textContent())!)).toEqual(["$[0]['id']"]); // still showing paths
  await page.getByRole('radio', { name: 'Values' }).click();
  expect(JSON.parse((await page.getByTestId('jq-out').textContent())!)).toEqual([1]);
});

test('json error locator: finds where JSON breaks', async () => {
  const { jsonErrorAt } = await import('../src/lib/json-error');
  const cases: [string, number, number, string][] = [
    ['{\n  "a": 1,\n  "b": \n}', 4, 1, 'Unexpected character'],
    ['{"a": 1,}', 1, 9, 'Trailing comma'],
    ['[1, 2,]', 1, 7, 'Trailing comma'],
    ["{'a': 1}", 1, 2, 'Use double quotes for names'],
    ['{"a" 1}', 1, 6, 'Expected “:”'],
    ['[1 2]', 1, 4, 'Expected “,” or “]”'],
    ['{"a": tru}', 1, 7, 'Unexpected character'],
    ['{"a": "x\ny"}', 1, 9, 'Line break inside a string'],
    ['{"a": 01}', 1, 8, 'Expected “,” or “}”'],
    ['[1]x', 1, 4, 'Unexpected text after the JSON'],
    ['{"a": [1, 2', 1, 12, 'Unexpected end of JSON'],
  ];
  for (const [text, line, col, reason] of cases) {
    expect(() => JSON.parse(text), text).toThrow();
    expect(jsonErrorAt(text), text).toEqual(expect.objectContaining({ line, col, reason }));
  }
  for (const ok of ['{}', '[]', '0', '"x"', '{"a":[1,-2.5e3,true,false,null,"\\u00e9\\n"]}']) expect(jsonErrorAt(ok), ok).toBeNull();
});

test('json query: a list of 200,000 items, and numbers with more digits than JavaScript has', async () => {
  expect(query(Array.from({ length: 200_000 }, (_, i) => i), '$[*]')).toHaveLength(200_000);
  const { parseExact } = await import('../src/lib/json-exact');
  const doc = parseExact('[{"id": 12345678901234567890, "n": 1.50}, {"id": 2, "n": 1e400}]');
  expect(JSON.stringify(vals(doc, '$[*].id'))).toBe('[12345678901234567890,2]');
  expect(JSON.stringify(vals(doc, '$..n'))).toBe('[1.5,1e400]');
  expect(vals(doc, '$[?@.id > 1000].n')).toEqual([1.5]); // compared as a number
  expect(vals(doc, '$[?@.id.x]')).toEqual([]);
  expect(vals(doc, '$[0].id.*')).toEqual([]);
});

test('json formatter and json query keep long numbers', async ({ page }) => {
  await openTool(page, 'json-formatter');
  await page.locator('textarea').first().fill('{"b": 12345678901234567890, "a": 0.12345678901234567890123}');
  await page.getByRole('checkbox', { name: 'Sort keys' }).check();
  await expect(page.locator('textarea').last()).toHaveValue('{\n  "a": 0.12345678901234567890123,\n  "b": 12345678901234567890\n}');
  await openTool(page, 'json-query');
  await page.locator('#jq-json').fill('{"id": 12345678901234567890}');
  await page.locator('#jq-q').fill('$.id');
  await expect(page.getByTestId('jq-out')).toHaveText('[\n  12345678901234567890\n]');
});
