// XML Formatter & XPath Tester (TOOL-133).
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { test, expect, openTool } from './helpers';

const out = (page: Page) => page.getByTestId('xf-out');
const setXml = (page: Page, xml: string) => page.getByLabel('XML', { exact: true }).fill(xml);

/** lib/xml.ts as a browser module, together with the one file it imports, so tests can time it on big inputs. */
const LIB = ts.transpileModule(['json-exact', 'xml'].map((f) => readFileSync(fileURLToPath(new URL(`../src/lib/${f}.ts`, import.meta.url)), 'utf8').replace(/^import .*$/gm, '')).join('\n').replace(/^/, 'const en = {}; const messages = () => (key) => key;\n'), {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
}).outputText;

test('formats the sample: indents, keeps the declaration, comments and mixed content', async ({ page }) => {
  await openTool(page, 'xml-formatter');
  await expect(page.getByTestId('xf-status')).toHaveText('Well-formed XML.');
  const text = await out(page).inputValue();
  expect(text.startsWith('<?xml version="1.0" encoding="UTF-8"?>\n<catalog xmlns:dc="http://purl.org/dc/elements/1.1/">\n  <book id="bk101" lang="en">\n    <dc:title>XML Developer\'s Guide</dc:title>')).toBe(true);
  expect(text).toContain('\n  <!-- a second book -->\n');
  expect(text).toContain('<note>A <em>dark</em> fantasy.</note>'); // mixed content untouched
  expect(text).toContain('<tags>\n      <tag>xml</tag>\n      <tag>reference</tag>\n    </tags>');

  await page.getByRole('radio', { name: 'Minify' }).click();
  const min = await out(page).inputValue();
  expect(min).not.toContain('\n');
  expect(min).toContain('<book id="bk101" lang="en"><dc:title>');

  await page.getByRole('radio', { name: '2 spaces' }).click();
  await page.getByLabel('Keep comments').uncheck();
  expect(await out(page).inputValue()).not.toContain('<!--');

  // Escaping survives a round trip.
  await setXml(page, '<a x="1 &lt; 2 &amp; &quot;q&quot;"><b>&lt;tag&gt; &amp; text</b><c><![CDATA[<raw> & ]]></c></a>');
  expect(await out(page).inputValue()).toBe('<a x="1 &lt; 2 &amp; &quot;q&quot;">\n  <b>&lt;tag&gt; &amp; text</b>\n  <c><![CDATA[<raw> & ]]></c>\n</a>\n');
});

test('opens a dropped XML or JSON file and names the download after it', async ({ page }) => {
  await openTool(page, 'xml-formatter');
  const input = page.locator('.dropzone input[type=file]');
  await input.setInputFiles({ name: 'feed.rss', mimeType: 'application/rss+xml', buffer: Buffer.from('<rss><channel><title>T</title></channel></rss>') });
  await expect(out(page)).toHaveValue('<rss>\n  <channel>\n    <title>T</title>\n  </channel>\n</rss>\n');
  const [d] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download .xml' }).click()]);
  expect(d.suggestedFilename()).toBe('feed.xml');
  await input.setInputFiles({ name: 'data.json', mimeType: 'application/json', buffer: Buffer.from('{"a": {"@n": 1, "b": "x"}}') });
  await expect(page.getByRole('radio', { name: 'JSON → XML' })).toBeChecked();
  await expect(out(page)).toHaveValue('<?xml version="1.0" encoding="UTF-8"?>\n<a n="1">\n  <b>x</b>\n</a>\n');
});

test('a well-formedness error shows its line and column, and Show it selects it', async ({ page }) => {
  await openTool(page, 'xml-formatter');
  await setXml(page, '<root>\n  <item>one</item>\n  <item>two</itm>\n</root>');
  const status = page.getByTestId('xf-status');
  await expect(status).toContainText('Not well-formed (line 3, column');
  await expect(page.getByLabel('XML', { exact: true })).toHaveAttribute('aria-invalid', 'true');
  await expect(out(page)).toHaveCount(0);
  await page.getByRole('button', { name: 'Show it' }).click();
  const caret = await page.getByLabel('XML', { exact: true }).evaluate((el: HTMLTextAreaElement) => el.value.slice(0, el.selectionStart).split('\n').length);
  expect(caret).toBe(3);
});

test('XPath results match the browser’s own evaluation', async ({ page }) => {
  await openTool(page, 'xml-formatter');
  await page.getByRole('radio', { name: 'XPath' }).click();
  const xml = '<lib xmlns="urn:x" xmlns:m="urn:m"><item id="1" m:kind="a">Alpha<sub>s</sub></item><item id="2">Beta</item><!--c--><other n="3"/><item id="3" m:kind="b">Gamma</item></lib>';
  await setXml(page, xml);
  const exprs: [string, string][] = [
    ['//d:item', '//*[local-name()="item"]'],
    ['//d:item[@id > 1]/@id', '//*[local-name()="item"][@id > 1]/@id'],
    ['//@m:kind', '//@*[local-name()="kind"]'],
    ['//d:item[contains(., "a")]/text()', '//*[local-name()="item"][contains(., "a")]/text()'],
    ['//comment()', '//comment()'],
    ['/d:lib/*[last()]', '/*/*[last()]'],
  ];
  const expr = page.getByLabel('XPath expression');
  for (const [ours, plain] of exprs) {
    await expr.fill(ours);
    const want = await page.evaluate(([x, p]) => {
      const doc = new DOMParser().parseFromString(x, 'application/xml');
      const r = doc.evaluate(p, doc, null, XPathResult.ORDERED_NODE_SNAPSHOT_TYPE, null);
      return Array.from({ length: r.snapshotLength }, (_, i) => { const n = r.snapshotItem(i)!; return (n.nodeType === 2 ? (n as Attr).value : n.nodeType === 1 ? new XMLSerializer().serializeToString(n) : n.textContent ?? '').slice(0, 150); });
    }, [xml, plain] as const);
    await expect(page.getByTestId('xf-xpath')).toContainText(want.length === 1 ? '1 match' : `${want.length} matches`);
    const items = page.getByTestId('xf-matches').locator('li');
    await expect(items).toHaveCount(want.length);
    for (let i = 0; i < want.length; i++) await expect(items.nth(i)).toContainText(want[i]!);
  }
  // Paths and highlights.
  await expr.fill('//d:item[2]');
  await expect(page.getByTestId('xf-matches').locator('li').first()).toContainText('/lib/item[2]');
  await expect(page.getByTestId('xf-highlight').locator('mark')).toHaveText('<item id="2">Beta</item>');
  // Values and errors.
  await expr.fill('count(//d:item)');
  await expect(page.getByTestId('xf-xpath')).toHaveText('Result (number): 3');
  await expr.fill('//x:item');
  await expect(page.getByTestId('xf-xpath')).toContainText('Unknown namespace prefix');
  await expr.fill('//d:item[');
  await expect(page.getByTestId('xf-xpath')).toContainText('isn’t a valid XPath expression');
});

test('XML → JSON and JSON → XML', async ({ page }) => {
  await openTool(page, 'xml-formatter');
  await page.getByRole('radio', { name: 'XML → JSON' }).click();
  await setXml(page, '<order id="A-17" xmlns:x="urn:x"><customer>Ada</customer><item sku="X1">Pencil</item><item sku="X2">Notebook</item><x:paid>true</x:paid><qty>3</qty></order>');
  expect(JSON.parse(await out(page).inputValue())).toEqual({
    order: { '@id': 'A-17', '@xmlns:x': 'urn:x', customer: 'Ada', item: [{ '@sku': 'X1', '#text': 'Pencil' }, { '@sku': 'X2', '#text': 'Notebook' }], 'x:paid': 'true', qty: '3' },
  });
  await page.getByLabel('Keep namespace prefixes').uncheck();
  await page.getByLabel('Numbers and true/false as JSON values').check();
  await page.getByLabel('Attribute prefix').fill('_');
  expect(JSON.parse(await out(page).inputValue())).toEqual({
    order: { _id: 'A-17', customer: 'Ada', item: [{ _sku: 'X1', '#text': 'Pencil' }, { _sku: 'X2', '#text': 'Notebook' }], paid: true, qty: 3 },
  });

  await page.getByRole('radio', { name: 'JSON → XML' }).click();
  await page.getByLabel('Attribute prefix').fill('@');
  const xml = await out(page).inputValue();
  expect(xml).toBe('<?xml version="1.0" encoding="UTF-8"?>\n<order id="A-17">\n  <customer>Ada</customer>\n  <item sku="X1">Pencil</item>\n  <item sku="X2">Notebook</item>\n  <paid>true</paid>\n</order>\n');
  await page.getByLabel('JSON', { exact: true }).fill('[1, {"a b": "<x>"}]');
  expect(await out(page).inputValue()).toBe('<?xml version="1.0" encoding="UTF-8"?>\n<root>\n  <item>1</item>\n  <item>\n    <a_b>&lt;x&gt;</a_b>\n  </item>\n</root>\n');
  await page.getByLabel('JSON', { exact: true }).fill('{oops');
  await expect(page.getByText('That isn’t valid JSON')).toBeVisible();
});

test('a 10 MB file formats in under 2 seconds', async ({ page }) => {
  await openTool(page, 'xml-formatter');
  const r = await page.evaluate(async (src) => {
    const X = await import(URL.createObjectURL(new Blob([src], { type: 'text/javascript' })));
    const rows: string[] = [];
    for (let i = 0; i < 75_000; i++) rows.push(`<row id="${i}" kind="${i % 7 ? 'a' : 'b'}"><name>Item number ${i}</name><price currency="EUR">${(i * 1.37).toFixed(2)}</price><note>Some <b>mixed</b> text &amp; more</note></row>`);
    const text = `<?xml version="1.0"?><data>${rows.join('')}</data>`;
    const t0 = performance.now();
    const p = X.parseXml(text);
    const s = X.formatXml(p.doc);
    const secs = (performance.now() - t0) / 1000;
    const t1 = performance.now();
    const n = X.xpath(p.doc, 'count(//row[@kind="b"])').value;
    return { mb: text.length / 2 ** 20, secs, out: s.length, n, xpathSecs: (performance.now() - t1) / 1000 };
  }, LIB);
  console.log(`XML ${r.mb.toFixed(1)} MB: parsed + formatted in ${r.secs.toFixed(2)} s; XPath count in ${r.xpathSecs.toFixed(2)} s`);
  expect(r.mb).toBeGreaterThan(10);
  expect(r.n).toBe(Math.ceil(75_000 / 7));
  expect(r.secs).toBeLessThan(process.env.CI ? 6 : 2);
});

for (const scheme of ['light', 'dark'] as const) {
  test(`accessibility, ${scheme}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await openTool(page, 'xml-formatter');
    await page.evaluate((s) => { document.documentElement.dataset.scheme = s; }, scheme);
    await page.getByRole('radio', { name: 'XPath' }).click();
    await expect(page.getByTestId('xf-highlight')).toBeVisible();
    // The chosen button's background fades in while its text is already in the new colour: checked once it has settled.
    await page.evaluate(() => Promise.all(document.getAnimations().filter((x) => x instanceof CSSTransition).map((x) => x.finished.catch(() => {}))));
    const a = await new AxeBuilder({ page }).include('.tool-root').analyze();
    expect(a.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(' ')}`)).toEqual([]);
    await setXml(page, '<a><b></a>');
    await expect(page.getByTestId('xf-status')).toContainText('Not well-formed');
    const b = await new AxeBuilder({ page }).include('.tool-root').analyze();
    expect(b.violations.map((v) => v.id)).toEqual([]);
  });
}

test('formatting changes no text: no-break spaces, spaces alone, comments, xml:space and line ends', async ({ page }) => {
  await openTool(page, 'xml-formatter');
  const same = [
    '<a>\n  <b>\u00a0</b>\n</a>\n', '<a>\n  <sep> </sep>\n</a>\n', '<a>one <!--c-->two</a>\n', '<a>x&#13;</a>\n',
    '<a xml:space="preserve"> <b>x</b> </a>\n', '<a>\n  <?go?>\n</a>\n',
  ];
  for (const xml of same) { await setXml(page, xml); await expect(out(page), xml).toHaveValue(xml); }
  await setXml(page, '<a>\n</a>');
  await expect(out(page)).toHaveValue('<a/>\n');
});

test('keeps the entities of a document type', async ({ page }) => {
  await openTool(page, 'xml-formatter');
  const type = '<!DOCTYPE note [<!ELEMENT note (#PCDATA)> <!-- it\'s ] here --> <!ENTITY me "Ada > Bob">]>';
  await setXml(page, `<!-- first -->${type}<note a="1">x</note>`);
  await expect(out(page)).toHaveValue(`<!-- first -->\n${type}\n<note a="1">x</note>\n`);
});

test('many comments and instructions before the first element don\'t freeze the page', async ({ page }) => {
  await openTool(page, 'xml-formatter');
  const start = '<!-- a -->\n<?go now?>\n'.repeat(200);
  const type = '<!DOCTYPE note SYSTEM "a>b.dtd" [<?go it\'s fine?> <!ENTITY me "Ada">]>';
  for (const xml of [`${start}<note>x</note>\n`, `${start}${type}\n<note>x</note>\n`]) {
    await setXml(page, xml);
    await expect(out(page)).toHaveValue(xml, { timeout: 5000 });
  }
});

test('a file in Latin-1 is read as such, and its declaration says what the result is', async ({ page }) => {
  await openTool(page, 'xml-formatter');
  const xml = '<?xml version="1.0" encoding="ISO-8859-1"?><a>Señor Müller</a>';
  await page.locator('.dropzone input[type=file]').setInputFiles({ name: 'a.xml', mimeType: 'text/xml', buffer: Buffer.from(xml, 'latin1') });
  await expect(out(page)).toHaveValue('<?xml version="1.0" encoding="UTF-8"?>\n<a>Señor Müller</a>\n');
});

test('names and numbers survive between XML and JSON', async ({ page }) => {
  await openTool(page, 'xml-formatter');
  await page.getByRole('radio', { name: 'JSON → XML' }).click();
  await page.getByLabel('JSON', { exact: true }).fill('{"dirección": {"@número": 12345678901234567890, "größe": 1e400, "1a": []}}');
  await expect(out(page)).toHaveValue('<?xml version="1.0" encoding="UTF-8"?>\n<dirección número="12345678901234567890">\n  <größe>1e400</größe>\n</dirección>\n');
  await page.getByRole('radio', { name: 'XML → JSON' }).click();
  await setXml(page, '<a><constructor>1</constructor></a>');
  await expect(out(page)).toHaveValue('{\n  "a": {\n    "constructor": "1"\n  }\n}\n');
});

test('a name with an accent written as a separate mark keeps it', async ({ page }) => {
  await openTool(page, 'xml-formatter');
  await page.getByRole('radio', { name: 'JSON → XML' }).click();
  await page.getByLabel('JSON', { exact: true }).fill(JSON.stringify({ 'direccio\u0301n': 'x' }));
  await expect(out(page)).toHaveValue('<?xml version="1.0" encoding="UTF-8"?>\n<direccio\u0301n>x</direccio\u0301n>\n');
});
