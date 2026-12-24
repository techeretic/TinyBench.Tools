// Interaction tests for individual tools (ported from the batch 2 and batch 3 scripts).
// PDF tools live in pdf.spec.ts.
import { readFileSync } from 'node:fs';
import { createHmac } from 'node:crypto';
import { test, expect, openTool, toolText, download, unzip, imageSize, jpegMarkers, FIXTURES as F } from './helpers';

const out = (page: import('@playwright/test').Page, i = 1) => page.locator('textarea').nth(i);

test('qr code: text that is too long leaves no earlier code to download', async ({ page }) => {
  await openTool(page, 'qr-code-generator');
  const root = page.locator('.tool-root');
  await expect(root.locator('img')).toBeVisible();
  await root.locator('textarea').fill('x'.repeat(5000));
  await expect(root.locator('.error')).toBeVisible();
  await expect(root.locator('img')).toHaveCount(0);
  for (const name of [/PNG/, /SVG/]) await expect(root.getByRole('button', { name })).toBeDisabled();
  await root.locator('textarea').fill('short again');
  await expect(root.locator('img')).toBeVisible();
  await expect(root.locator('.error')).toHaveCount(0);
});

test('timestamp converter', async ({ page }) => {
  await openTool(page, 'timestamp-converter');
  const input = page.locator('input[type=text]').first();
  await input.fill('1700000000');
  await expect(page.locator('.tool-root')).toContainText('2023-11-14T22:13:20.000Z');
  await expect(page.locator('.tool-root')).toContainText('read as seconds');
  await input.fill('1700000000123');
  await expect(page.locator('.tool-root')).toContainText('2023-11-14T22:13:20.123Z');
  await input.fill('2024-02-29T12:00:00Z');
  await expect(page.locator('.tool-root')).toContainText('1709208000');
});

test('YAML ⇄ JSON', async ({ page }) => {
  await openTool(page, 'yaml-json');
  expect(JSON.parse(await out(page).inputValue()).env[1].value).toBe('8080');
  await out(page, 0).fill('a: [1, 2\nb: ok');
  await expect(page.locator('.error')).toBeVisible();
  await out(page, 0).fill('x: &a {k: 1}\ny: *a\n---\nz: 2');
  await expect(out(page)).toHaveValue(/"y":\s*\{\s*"k":\s*1/);
  await page.getByRole('radio', { name: 'JSON → YAML' }).click();
  await expect(out(page)).toHaveValue(/\S/);
});

test('SQL formatter: format and minify', async ({ page }) => {
  await openTool(page, 'sql-formatter');
  expect((await out(page).inputValue()).split('\n').length).toBeGreaterThan(3);
  await page.getByRole('radio', { name: 'Minify' }).click();
  await out(page, 0).fill("SELECT a, -- comment\n  'x  y' AS s\nFROM t /* c */ WHERE b = 1;");
  const min = await out(page).inputValue();
  expect(min).not.toContain('\n');
  expect(min).toContain("'x  y'"); // string literals keep their spaces
  expect(min).not.toContain('comment');
});

test('YAML ⇄ JSON keeps long numbers, merges <<, and quotes what older YAML reads as true or false', async ({ page }) => {
  await openTool(page, 'yaml-json');
  await out(page, 0).fill('base: &b {k: 1}\nx:\n  <<: *b\n  id: 12345678901234567890');
  expect(await out(page).inputValue()).toBe('{\n  "base": {\n    "k": 1\n  },\n  "x": {\n    "k": 1,\n    "id": 12345678901234567890\n  }\n}');
  await out(page, 0).fill('# nothing yet');
  await expect(out(page)).toHaveValue('null');
  await page.getByRole('radio', { name: 'JSON → YAML' }).click();
  await out(page, 0).fill('{"country": "no", "on": "ok", "id": 12345678901234567890}');
  await expect(out(page)).toHaveValue('country: "no"\n"on": ok\nid: 12345678901234567890\n');
});

test('SQL minify knows the dialect’s comments and quotes', async () => {
  const { minifySql } = await import('../src/lib/sql-minify');
  expect(minifySql("select 1 # one\nfrom t", 'mysql')).toBe('select 1 from t');
  expect(minifySql("select a #> '{b}'\nfrom t", 'postgresql')).toBe("select a #> '{b}' from t");
  expect(minifySql("select 'it\\'s -- fine' , 2", 'mysql')).toBe("select 'it\\'s -- fine',2");
  expect(minifySql("select 'C:\\' -- a path\n, 2", 'sql')).toBe("select 'C:\\',2");
  expect(minifySql("select E'it\\'s  -- fine'", 'postgresql')).toBe("select E'it\\'s  -- fine'");
  expect(minifySql('do $$ begin\n  -- keep\nend $$ ;', 'postgresql')).toBe('do $$ begin\n  -- keep\nend $$;');
  expect(minifySql('select $1 , $2', 'postgresql')).toBe('select $1,$2');
  expect(minifySql('select [a  b]\nfrom t', 'transactsql')).toBe('select [a  b] from t');
  expect(minifySql('select /*+ FULL(t) */ a /* no */ from t', 'plsql')).toBe('select /*+ FULL(t) */ a from t');
  // MySQL needs white space after "--", so 5--3 is 5 + 3; Snowflake has // comments; elsewhere // is two slashes.
  expect(minifySql('select 5--3 from t -- why\n, 2', 'mysql')).toBe('select 5--3 from t,2');
  expect(minifySql('select 5--3 from t', 'postgresql')).toBe('select 5');
  expect(minifySql('select 1 // one\nfrom t', 'snowflake')).toBe('select 1 from t');
  expect(minifySql('select 4 // 2 from t', 'postgresql')).toBe('select 4 // 2 from t');
});

test('HTML entities: line breaks and spaces written as entities are kept', async ({ page }) => {
  await openTool(page, 'html-entities');
  await page.getByRole('radio', { name: 'Decode' }).click();
  await page.locator('#he-in').fill('a&#10;b&Tab;c&#32;d&NewLine;');
  await expect(page.locator('#he-out')).toHaveValue('a\nb\tc d\n');
});

test('JSON to TypeScript: the root keeps its name, and letters of every language stay', async ({ page }) => {
  await openTool(page, 'json-to-typescript');
  await page.locator('#j2t-in').fill('{"user": {"id": 1}, "dirección": {"calle": "x"}}');
  await expect(page.locator('#j2t-out')).toHaveValue(/export interface User \{\n {2}user: User2;\n {2}"dirección": Dirección;/);
  await page.locator('.tool-root input[type=text]').fill('usuário');
  await expect(page.locator('#j2t-out')).toHaveValue(/interface Usuário \{/);
});

test('diff checker says when texts are too long, and regex tester when there is more', async ({ page }) => {
  await openTool(page, 'diff-checker');
  // Not fill(): it takes half a minute for a text this long, the page a moment.
  for (const i of [0, 1]) await out(page, i).evaluate((t, line) => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(t, line.repeat(5100));
    t.dispatchEvent(new Event('input', { bubbles: true }));
  }, 'ab'[i] + '\n');
  await expect(page.locator('.error')).toContainText('too long to compare');
  await openTool(page, 'regex-tester');
  const text = page.locator('textarea');
  await page.locator('input.mono').first().fill('a');
  await text.fill('a'.repeat(1000));
  await expect(page.locator('.tool-root')).toContainText('1,000 matches');
  await expect(page.locator('.tool-root')).toContainText('The table has the first 100 matches.');
  await text.fill('a'.repeat(1001));
  await expect(page.locator('.tool-root')).toContainText('More than 1,000 matches');
  await expect(page.locator('.tool-root mark')).toHaveCount(1000);
});

test('cron explainer', async ({ page }) => {
  await openTool(page, 'cron-explainer');
  const input = page.locator('input[type=text]');
  await input.fill('*/15 9-17 * * MON-FRI');
  await expect(page.locator('.result-card div').first()).toContainText(/15 minutes/);
  expect(await page.locator('table.list td').count()).toBeGreaterThan(0);
  await input.fill('0 0 30 2 *');
  await expect(page.locator('.tool-root')).toContainText('never runs');
  await input.fill('61 * * * *');
  await expect(page.locator('.error')).toBeVisible();
});

test('text cleaner', async ({ page }) => {
  await openTool(page, 'text-cleaner');
  await page.locator('input[type=text]').first().fill('(\\w+) pie');
  await page.locator('input[type=text]').nth(1).fill('$1 tart');
  await page.getByLabel('Regex').check();
  await expect(out(page)).toHaveValue(/cherry tart/);
});

test('markdown editor: preview, sanitizing, draft, export', async ({ page, errors }) => {
  await openTool(page, 'markdown-editor');
  await expect(page.locator('.md-preview table')).toHaveCount(1);
  await page.locator('textarea').fill('# XSS\n<img src=x onerror="window.__x=1"><script>window.__y=1</script>');
  await page.waitForTimeout(400);
  expect(await page.evaluate(() => !(window as any).__x && !(window as any).__y && !document.querySelector('.md-preview script'))).toBe(true);
  await page.reload({ waitUntil: 'networkidle' });
  await expect(page.locator('textarea')).toHaveValue(/^# XSS/);
  await page.evaluate(() => localStorage.removeItem('pa:markdown-draft'));
  await page.reload({ waitUntil: 'networkidle' });
  const { path } = await download(page, () => page.getByRole('button', { name: '.html' }).click());
  expect(readFileSync(path, 'utf8')).toContain('<h1');
});

test('markdown editor: the preview contacts no other site until asked', async ({ page }) => {
  const asked: string[] = [];
  await page.route(/\.example\//, (r) => { asked.push(new URL(r.request().url()).hostname); return r.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="9" height="9"/>' }); });
  await openTool(page, 'markdown-editor');
  await page.locator('textarea').fill([
    '![A chart](https://img.example/a.png)', '[![Badge](https://badge.example/b.svg)](https://example.com)',
    '<img srcset="https://set.example/c.png 2x" alt="set">', '<div style="background:url(https://css.example/d.png)">css</div>', '<div style="background:u\\72l(https://esc.example/d.png)">css</div>',
    '<p>x</p><style>.md-preview{background:url(https://sheet.example/e.png)}</style>', '<video poster="https://poster.example/f.png" src="https://video.example/f.mp4"></video>', '<audio src="https://audio.example/f.mp3"></audio>',
    '<svg><image href="https://svg.example/g.png"/><rect width="9" height="9" fill="url(https://fill.example/g.svg#a)"/></svg>', '<table background="https://table.example/h.png"><tr><td background="https://cell.example/h.png">t</td></tr></table>',
    '![in the text](data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==)', '[link](https://example.com)',
  ].join('\n\n'));
  const preview = page.locator('.md-preview');
  await expect(preview.getByRole('link', { name: 'A chart' })).toHaveAttribute('href', 'https://img.example/a.png');
  await expect(preview.getByRole('link', { name: 'Badge' })).toHaveAttribute('href', 'https://example.com');
  await expect(preview.locator('img[src^="data:"]')).toHaveCount(1);
  await page.waitForTimeout(500);
  expect(asked).toEqual([]);

  // Exports keep the images, and the preview loads them when asked.
  const { path } = await download(page, () => page.getByRole('button', { name: '.html' }).click());
  expect(readFileSync(path, 'utf8')).toContain('<img src="https://img.example/a.png"');
  await page.getByRole('button', { name: 'Load images' }).click();
  await expect(preview.getByRole('img', { name: 'A chart' })).toBeVisible();
  await expect.poll(() => asked).toContain('img.example');
  await expect(page.getByTestId('md-blocked')).toHaveCount(0);
  // A new address is asked about again.
  await page.locator('textarea').fill('![New](https://new.example/n.png)');
  await expect(page.getByTestId('md-blocked')).toBeVisible();
  expect(asked).not.toContain('new.example');
});

test('markdown editor: the preview shows no forms and stays in its box', async ({ page }) => {
  await openTool(page, 'markdown-editor');
  await page.locator('textarea').fill('<form action="https://evil.example/"><p>Sign in again</p><input name="key"><button>Continue</button></form>\n\n<style>textarea{display:none}</style>\n\n<div id="cover" style="position:fixed;inset:0;background:red">cover</div>\n\n- [x] done');
  const preview = page.locator('.md-preview');
  await expect(preview).toContainText('Sign in again');
  await expect(preview.locator('form, style, button, input:not([type="checkbox"])')).toHaveCount(0);
  await expect(preview.getByRole('checkbox')).toBeDisabled();
  await expect(page.locator('textarea')).toBeVisible();
  const [box, cover] = [await preview.boundingBox(), await preview.getByText('cover', { exact: true }).boundingBox()];
  expect(cover!.width).toBeLessThanOrEqual(box!.width);
  expect(cover!.height).toBeLessThanOrEqual(box!.height);
});

test('image resizer: percent, zip', async ({ page }) => {
  await openTool(page, 'image-resizer');
  await page.setInputFiles('input[type=file]', [F + 'landscape.jpg', F + 'portrait.webp']);
  await page.locator('table.list tr').first().waitFor();
  await page.getByRole('radio', { name: 'Percent' }).click();
  await page.getByRole('button', { name: /Resize 2 images/ }).click();
  const { path } = await download(page, () => page.getByRole('button', { name: /Download all/ }).click());
  const files = unzip(path);
  expect(Object.keys(files)).toHaveLength(2);
  for (const bytes of Object.values(files)) expect(imageSize(bytes).w).toBeLessThan(1600);
});

test('image cropper: 1:1, drag, rotate, crop', async ({ page }) => {
  await openTool(page, 'image-cropper');
  await page.setInputFiles('input[type=file]', F + 'landscape.jpg');
  await page.locator('.crop-box').waitFor();
  await page.getByRole('radio', { name: '1:1' }).click();
  const box = (await page.locator('.crop-box').boundingBox())!;
  await page.mouse.move(box.x + box.width - 1, box.y + box.height - 1);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width - 100, box.y + box.height - 60, { steps: 5 });
  await page.mouse.up();
  await page.getByRole('button', { name: 'Rotate right' }).click();
  await page.getByRole('button', { name: 'Crop', exact: true }).click();
  const { path } = await download(page, () => page.locator('.result-card').getByRole('button', { name: 'Download' }).click());
  const { w, h } = imageSize(readFileSync(path));
  expect(Math.abs(w - h)).toBeLessThanOrEqual(1);
  expect(w).toBeLessThanOrEqual(1000);
});

test('remove image metadata: shows GPS, strips EXIF', async ({ page }) => {
  await openTool(page, 'remove-image-metadata');
  await page.setInputFiles('input[type=file]', [F + 'gps.jpg', F + 'noise.png']);
  await page.locator('.kv').first().waitFor();
  const t = await toolText(page);
  for (const s of ['37.7749', '-122.4194', 'TestCam', 'GPS location']) expect(t).toContain(s);
  const { path } = await download(page, () => page.getByRole('button', { name: 'Clean copy' }).first().click());
  const clean = readFileSync(path);
  expect(jpegMarkers(clean)).not.toContain(0xfe); // comment gone
  // Only a minimal orientation-only EXIF block survives, so the photo doesn't turn sideways.
  for (const s of ['TestCam', 'Model X', '2026:07:04', 'secret']) expect(clean.includes(s)).toBe(false);
  const app1 = clean.indexOf(Buffer.from([0xff, 0xe1]));
  expect(clean.readUInt16BE(app1 + 2)).toBeLessThan(64);
  expect(imageSize(clean)).toMatchObject({ w: 1600, h: 1000 });
});

test('unit converter', async ({ page }) => {
  await openTool(page, 'unit-converter');
  await page.locator('input[type=text]').fill('10');
  await expect(page.locator('.result-card')).toContainText('6.21');
  await page.getByRole('button', { name: 'Temperature' }).click();
  await page.locator('input[type=text]').fill('100');
  await expect(page.locator('.result-card')).toContainText('212');
  await page.getByRole('button', { name: 'Data' }).click();
  await page.locator('input[type=text]').fill('1');
  await expect(page.locator('.result-card')).toContainText(/953\.67\d* Mebibyte/);
});

test('unit converter: a decimal comma is not thousands', async ({ page }) => {
  await openTool(page, 'unit-converter');
  await page.getByRole('button', { name: 'Temperature' }).click();
  for (const typed of ['1,5', '1.5']) {
    await page.locator('input[type=text]').fill(typed);
    await expect(page.locator('.result-card')).toContainText('34.7 ');
  }
});

test('encrypt/decrypt: text and file round-trip', async ({ page }) => {
  await openTool(page, 'encrypt-decrypt');
  await page.locator('textarea').fill('top secret ✓ 日本');
  await page.locator('input[type=password]').nth(0).fill('hunter22');
  await page.locator('input[type=password]').nth(1).fill('hunter22');
  await page.getByRole('button', { name: 'Encrypt', exact: true }).click();
  const ct = await page.locator('.result-card textarea').inputValue();
  await page.getByRole('radio', { name: 'Decrypt' }).click();
  await page.locator('textarea').first().fill(ct);
  await page.locator('input[type=password]').fill('wrong');
  await page.getByRole('button', { name: 'Decrypt', exact: true }).click();
  await expect(page.locator('.error')).toBeVisible();
  await page.locator('input[type=password]').fill('hunter22');
  await page.getByRole('button', { name: 'Decrypt', exact: true }).click();
  await expect(page.locator('.result-card textarea')).toHaveValue('top secret ✓ 日本');

  await page.getByRole('radio', { name: 'File' }).click();
  await page.getByRole('radio', { name: 'Encrypt' }).click();
  await page.setInputFiles('input[type=file]', F + 'alpha.pdf');
  await page.locator('input[type=password]').nth(0).fill('pw');
  await page.locator('input[type=password]').nth(1).fill('pw');
  await page.getByRole('button', { name: 'Encrypt', exact: true }).click();
  const enc = await download(page, () => page.locator('.result-card').getByRole('button', { name: 'Download' }).click());
  await page.setInputFiles('input[type=file]', enc.path);
  await expect(page.getByRole('radio', { name: 'Decrypt' })).toHaveAttribute('aria-checked', 'true');
  await page.locator('input[type=password]').first().fill('pw');
  await page.getByRole('button', { name: 'Decrypt', exact: true }).click();
  const dec = await download(page, () => page.locator('.result-card').getByRole('button', { name: 'Download' }).click());
  expect(readFileSync(dec.path).equals(readFileSync(F + 'alpha.pdf'))).toBe(true);
});

test('cURL converter', async ({ page }) => {
  await openTool(page, 'curl-converter');
  await expect(out(page)).toHaveValue(/fetch\(/);
  await page.getByRole('radio', { name: 'Python requests' }).click();
  await expect(out(page)).toHaveValue(/import requests/);
  await page.locator('#curl-in').fill(`curl -u admin:pw -F 'file=@a.png' -F name=x https://x.io/up`);
  await page.getByRole('radio', { name: 'axios' }).click();
  await expect(out(page)).toHaveValue(/FormData/);
});

test('HTML entities round-trip', async ({ page }) => {
  await openTool(page, 'html-entities');
  const encoded = await page.locator('#he-out').inputValue();
  expect(encoded).toMatch(/&(lt|amp|quot);/);
  await page.getByRole('radio', { name: 'Decode' }).click();
  await expect(page.locator('#he-out')).not.toHaveValue(/&lt;/);
  // Named, numeric and hex entities decode; tags and broken entities are left as typed.
  await page.locator('#he-in').fill('\n<b>&amp;lt;</b> &copy; &#169; &#xA9; &bogus; &notit; & done');
  await expect(page.locator('#he-out')).toHaveValue('\n<b>&lt;</b> © © © &bogus; ¬it; & done');
});

test('JSON to TypeScript', async ({ page }) => {
  await openTool(page, 'json-to-typescript');
  await expect(page.locator('#j2t-out')).toHaveValue(/interface \w+ \{/);
});

test('subnet calculator', async ({ page }) => {
  await openTool(page, 'subnet-calculator');
  const t = await toolText(page);
  for (const s of ['192.168.8.0/22', '255.255.252.0', '192.168.11.255', '1,022 usable', 'Private']) expect(t).toContain(s);
  await page.locator('#sn-in').fill('10.0.0.1 255.255.0.255');
  await expect(page.locator('.error')).toBeVisible();
});

test('chmod calculator', async ({ page }) => {
  await openTool(page, 'chmod-calculator');
  await page.locator('#ch-in').fill('-rw-r-----');
  await expect(page.locator('.tool-root')).toContainText('640');
  await page.locator('#ch-in').fill('4755');
  await expect(page.locator('.tool-root')).toContainText('rwsr-xr-x');
});

test('lorem ipsum and slug generator', async ({ page }) => {
  await openTool(page, 'lorem-ipsum');
  await expect(page.locator('textarea')).toHaveValue(/^Lorem ipsum/);
  await openTool(page, 'slug-generator');
  for (const s of await page.locator('td.mono').allInnerTexts()) expect(s).toMatch(/^[a-z0-9_.-]*$/i);
  // "Drop small words" never drops what % and + stand for.
  await page.getByLabel('Titles, one per line').fill('Save 50% & more + the extra');
  await expect(page.locator('td.mono')).toHaveText('save-50-percent-and-more-plus-the-extra');
  await page.locator('.check input').nth(1).check();
  await expect(page.locator('td.mono')).toHaveText('save-50-percent-more-plus-extra');
});

test('favicon generator: zip with ico and apple icon', async ({ page }) => {
  await openTool(page, 'favicon-generator');
  await page.waitForTimeout(300);
  const { path } = await download(page, () => page.getByRole('button', { name: /Download favicon set/ }).click());
  const files = unzip(path);
  expect(Object.keys(files)).toEqual(expect.arrayContaining(['favicon.ico', 'apple-touch-icon.png']));
  const ico = Buffer.from(files['favicon.ico']);
  expect(ico.readUInt16LE(2)).toBe(1); // type: icon
  expect(ico.readUInt16LE(4)).toBeGreaterThanOrEqual(2); // several sizes
  expect(imageSize(files['apple-touch-icon.png'])).toMatchObject({ w: 180, h: 180 });
});

test('gradient, palette, box-shadow generators', async ({ page }) => {
  await openTool(page, 'gradient-generator');
  await page.getByRole('button', { name: '+ Add stop' }).click();
  await expect(page.locator('code.output')).toContainText('gradient(');
  await openTool(page, 'palette-generator');
  expect(await page.locator('.result-card b.mono').count()).toBeGreaterThan(2);
  await openTool(page, 'box-shadow-generator');
  await page.getByRole('button', { name: 'Card' }).click();
  await expect(page.locator('pre.output')).toContainText('box-shadow');
});

test('date calculator', async ({ page }) => {
  await openTool(page, 'date-calculator');
  await page.locator('#dc-a').fill('2024-01-31');
  await page.locator('#dc-b').fill('2024-03-01');
  await expect(page.locator('.tool-root')).toContainText('30 days');
  await expect(page.locator('.tool-root')).toContainText('1 month, 1 day');
  await page.getByRole('radio', { name: 'Add or subtract' }).click();
  await page.locator('#dc-base').fill('2024-01-31');
  await page.locator('#dc-months').fill('1');
  await page.locator('#dc-days').fill('0');
  await expect(page.locator('.result-card p')).toContainText('2024-02-29');
  await page.getByLabel('Working days only').check();
  await page.locator('#dc-base').fill('2026-12-04'); // a Friday
  await page.locator('#dc-days').fill('1');
  await expect(page.locator('.result-card p')).toContainText('2026-12-07');
});

test('time zone converter handles DST', async ({ page }) => {
  await openTool(page, 'time-zone-converter');
  await page.locator('#tz-d').fill('2026-03-08');
  await page.locator('#tz-t').fill('03:30');
  await page.locator('#tz-f').selectOption('America/New_York');
  await expect(page.locator('.tool-root')).toContainText('UTC−04:00');
});

test('barcode generator: EAN-13 check digit, PNG', async ({ page }) => {
  await openTool(page, 'barcode-generator');
  await page.locator('#bc-f').selectOption('EAN13');
  await page.locator('#bc-v').fill('5901234123458');
  await expect(page.locator('.error')).toBeVisible();
  await page.locator('#bc-v').fill('590123412345');
  await expect(page.locator('.error')).toHaveCount(0);
  const { path } = await download(page, () => page.getByRole('button', { name: 'PNG' }).click());
  expect(imageSize(readFileSync(path)).w).toBeGreaterThan(100);
});

test('barcode generator: Code 128 refuses letters it would encode as something else', async ({ page }) => {
  await openTool(page, 'barcode-generator');
  for (const value of ['CAFÉ', 'NIÑO', 'Müller', '日本']) {
    await page.locator('#bc-v').fill(value);
    await expect(page.locator('.error')).toContainText('accented letters');
    await expect(page.getByRole('button', { name: 'PNG' })).toBeDisabled();
  }
  await page.locator('#bc-v').fill('CAFE');
  await expect(page.locator('.error')).toHaveCount(0);
});

test('barcode generator: Code 128 still encodes all of ASCII', async ({ page }) => {
  await openTool(page, 'barcode-generator');
  const all = Array.from({ length: 95 }, (_, i) => String.fromCharCode(32 + i)).join('');
  for (const value of [all, 'abc 123', '\t\x01\x7f', '~', ' ']) {
    await page.locator('#bc-v').fill(value);
    await expect(page.locator('.error')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'PNG' })).toBeEnabled();
  }
  // Latin-1 letters and the characters above them are refused, in the same way.
  for (const value of ['ß', 'ç', '\u00c9', 'abc\u00ff', '\u20ac']) {
    await page.locator('#bc-v').fill(value);
    await expect(page.locator('.error'), JSON.stringify(value)).toHaveCount(1);
  }
});

test('TOTP matches an RFC 6238 reference', async ({ page }) => {
  await openTool(page, 'totp-generator');
  await page.locator('#tp-s').fill('JBSWY3DPEHPK3PXP');
  const ref = () => {
    const key = Buffer.from([0x48, 0x65, 0x6c, 0x6c, 0x6f, 0x21, 0xde, 0xad, 0xbe, 0xef]);
    const ctr = Buffer.alloc(8);
    ctr.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30000)));
    const h = createHmac('sha1', key).update(ctr).digest();
    const o = h[19] & 15;
    return String((h.readUInt32BE(o) & 0x7fffffff) % 1e6).padStart(6, '0');
  };
  // Retry across a 30 s boundary.
  await expect(async () => {
    const shown = (await page.locator('.result-card .mono').first().innerText()).replace(/\s/g, '');
    expect(shown).toBe(ref());
  }).toPass({ timeout: 5000 });
  await page.locator('#tp-c').fill(ref());
  await expect(page.locator('.ok')).toBeVisible();
  await expect(page.locator('img[alt^="QR"]')).toHaveCount(1);
});

/** The RFC 6238 code (SHA-1, 30 s) for the secret "JBSWY3DPEHPK3PXP" at `at`, with `digits` digits. */
function totpRef(at: number, digits: number) {
  const key = Buffer.from([0x48, 0x65, 0x6c, 0x6c, 0x6f, 0x21, 0xde, 0xad, 0xbe, 0xef]);
  const ctr = Buffer.alloc(8);
  ctr.writeBigUInt64BE(BigInt(Math.floor(at / 30000)));
  const h = createHmac('sha1', key).update(ctr).digest();
  const o = h[19] & 15;
  return String((h.readUInt32BE(o) & 0x7fffffff) % 10 ** digits).padStart(digits, '0');
}

test('TOTP shows a code in two equal halves: 720 949, and 8 digits as 4 + 4', async ({ page }) => {
  const at = Date.parse('2026-12-23T10:00:05Z');
  await page.clock.setFixedTime(new Date(at));
  await openTool(page, 'totp-generator');
  await page.locator('#tp-s').fill('JBSWY3DPEHPK3PXP');
  const shown = page.locator('.result-card .mono').first();
  const six = totpRef(at, 6), eight = totpRef(at, 8);
  await expect(shown).toHaveText(`${six.slice(0, 3)} ${six.slice(3)}`);
  await page.getByRole('radio', { name: '8', exact: true }).click();
  await expect(shown).toHaveText(`${eight.slice(0, 4)} ${eight.slice(4)}`);
});

test('TOTP gives a verdict only when the whole code has been typed (6 or 8 digits as chosen)', async ({ page }) => {
  const at = Date.parse('2026-12-23T10:00:05Z');
  await page.clock.setFixedTime(new Date(at));
  await openTool(page, 'totp-generator');
  await page.locator('#tp-s').fill('JBSWY3DPEHPK3PXP');
  const verdict = page.locator('.result-card p.small');
  const six = totpRef(at, 6), eight = totpRef(at, 8);
  // 6 digits chosen: 5 are not enough, 6 give a verdict.
  await page.locator('#tp-c').fill(six.slice(0, 5));
  await expect(verdict).toHaveCount(0);
  await page.locator('#tp-c').fill(six);
  await expect(page.locator('.ok')).toBeVisible();
  // 8 digits chosen: six digits are no verdict, right or wrong.
  await page.getByRole('radio', { name: '8', exact: true }).click();
  await page.locator('#tp-c').fill(eight.slice(0, 6));
  await expect(verdict).toHaveCount(0);
  await page.locator('#tp-c').fill('123456');
  await expect(verdict).toHaveCount(0);
  await page.locator('#tp-c').fill(eight);
  await expect(page.locator('.ok')).toBeVisible();
  await page.locator('#tp-c').fill(String((+eight + 7) % 1e8).padStart(8, '0'));
  await expect(page.locator('.result-card .error')).toBeVisible();
});

test('number base converter (TOOL-65)', async ({ page }) => {
  await openTool(page, 'number-base-converter');
  await expect(page.locator('#nb-hex')).toHaveValue('ff');
  await expect(page.locator('#nb-bin')).toHaveValue('11111111');
  await page.locator('#nb-hex').fill('0xDEAD_BEEF');
  await expect(page.locator('#nb-dec')).toHaveValue('3735928559');
  await expect(page.locator('#nb-oct')).toHaveValue('33653337357');
  await page.locator('#nb-base').fill('36');
  await expect(page.locator('#nb-custom')).toHaveValue('1ps9wxb');
  await page.locator('#nb-hex').fill('0b101'); // in hex these are digits, not a prefix
  await expect(page.locator('#nb-dec')).toHaveValue('45313');
  await page.locator('#nb-bin').fill('0x1');
  await expect(page.locator('.error')).toContainText('0x prefix is for base 16');
  await page.locator('#nb-hex').fill('fg');
  await expect(page.locator('.error')).toContainText('isn’t a base-16 digit');

  // two's complement
  await page.locator('#nb-width').selectOption('8');
  await page.locator('#nb-dec').fill('-1');
  await expect(page.locator('#nb-hex')).toHaveValue('ff');
  await expect(page.locator('#nb-bin')).toHaveValue('11111111');
  await page.locator('#nb-bin').fill('10000000');
  await expect(page.locator('#nb-dec')).toHaveValue('-128');
  await page.locator('#nb-dec').fill('128');
  await expect(page.locator('.error')).toContainText('doesn’t fit in 8 bits signed');
  await page.getByLabel('Signed (two’s complement)').uncheck();
  await expect(page.locator('.error')).toHaveCount(0);
  await expect(page.locator('#nb-bin')).toHaveValue('10000000');
  await page.locator('#nb-width').selectOption('16');
  await page.locator('#nb-dec').fill('-2');
  await expect(page.locator('.error')).toContainText('doesn’t fit in 16 bits unsigned');

  // any size: a 100-digit number converts exactly
  await page.locator('#nb-width').selectOption('0');
  const big = 10n ** 99n + 12345n;
  await page.locator('#nb-dec').fill(big.toString());
  await expect(page.locator('#nb-hex')).toHaveValue(big.toString(16));
  await expect(page.locator('#nb-bin')).toHaveValue(big.toString(2));
  await page.getByLabel('Group digits').check();
  const b = big.toString(2);
  const head = b.length % 4 || 4;
  const grouped = [b.slice(0, head), ...(b.slice(head).match(/.{4}/g) ?? [])].join(' ');
  await expect(page.locator('#nb-bin')).toHaveValue(grouped);
  await expect(page.locator('#nb-dec')).toHaveValue(big.toString()); // the box being typed in keeps the text as typed
  await page.locator('#nb-hex').fill('ffffff');
  await expect(page.locator('#nb-dec')).toHaveValue('16,777,215');
});

test('find and replace (TOOL-66)', async ({ page }) => {
  await openTool(page, 'find-replace');
  // the sample rule reformats dates with capture groups
  await expect(page.getByTestId('fr-count-0')).toHaveText('3 matches');
  await expect(page.getByTestId('fr-output')).toContainText('shipped on 01/12/2026 and should arrive by 05/12/2026');
  await expect(page.getByTestId('fr-matches').locator('mark')).toHaveCount(3);

  // plain text: special characters are literal, replacement $1 is literal too
  await page.locator('#fr-text').fill('Price: $5.00 (approx.) a.b axb');
  await page.getByLabel('Regular expression').uncheck();
  await page.locator('#fr-find-0').fill('a.b');
  await page.locator('#fr-repl-0').fill('$1');
  await expect(page.getByTestId('fr-output')).toHaveText('Price: $5.00 (approx.) $1 axb');
  await page.locator('#fr-find-0').fill('(approx.)');
  await page.locator('#fr-repl-0').fill('~');
  await expect(page.getByTestId('fr-output')).toHaveText('Price: $5.00 ~ a.b axb');

  // case and whole word
  await page.locator('#fr-text').fill('Cat cat concatenate CAT café caféine');
  await page.locator('#fr-find-0').fill('cat');
  await page.locator('#fr-repl-0').fill('dog');
  await expect(page.getByTestId('fr-output')).toHaveText('dog dog condogenate dog café caféine');
  await page.getByLabel('Whole word').check();
  await expect(page.getByTestId('fr-output')).toHaveText('dog dog concatenate dog café caféine');
  await page.getByLabel('Match case').check();
  await expect(page.getByTestId('fr-output')).toHaveText('Cat dog concatenate CAT café caféine');
  await page.locator('#fr-find-0').fill('café');
  await page.locator('#fr-repl-0').fill('tea');
  await expect(page.getByTestId('fr-output')).toHaveText('Cat cat concatenate CAT tea caféine');

  // chained rules, named groups, escapes
  await page.locator('#fr-text').fill('alice=1\nbob=2');
  await page.getByLabel('Whole word').uncheck();
  await page.getByLabel('Regular expression').check();
  await page.locator('#fr-find-0').fill('(?<k>\\w+)=(?<v>\\d)');
  await page.locator('#fr-repl-0').fill('$<v>:$<k>');
  await page.getByRole('button', { name: 'Add rule' }).click();
  await page.locator('#fr-find-1').fill('\\n');
  await page.locator('#fr-repl-1').fill(', ');
  await page.getByLabel('Regular expression').nth(1).check();
  await expect(page.getByTestId('fr-output')).toHaveText('1:alice, 2:bob');
  await expect(page.getByTestId('fr-count-1')).toHaveText('1 match');
  await page.getByLabel('Regular expression').nth(1).uncheck(); // plain "\n" is two characters until escapes are on
  await expect(page.getByTestId('fr-count-1')).toHaveText('0 matches');
  await page.getByLabel(/as new line and tab/).check();
  await expect(page.getByTestId('fr-output')).toHaveText('1:alice, 2:bob');

  // a bad pattern is reported, not thrown
  await page.locator('#fr-find-0').fill('(unclosed');
  await expect(page.getByTestId('fr-count-0')).toHaveText('Invalid');
  await expect(page.locator('.error').first()).toContainText(/Invalid regular expression/i);
  await page.getByRole('button', { name: 'Remove rule 1' }).click();
  await expect(page.locator('#fr-find-1')).toHaveCount(0);
  await expect(page.locator('#fr-find-0')).toHaveValue('\\n');
  await page.getByRole('button', { name: 'Use as input' }).click();
  await expect(page.locator('#fr-text')).toHaveValue('alice=1, bob=2');
});

test('image color picker (TOOL-67)', async ({ page }) => {
  await openTool(page, 'image-color-picker');
  await page.locator('input[type=file]').setInputFiles(F + 'blocks.png');
  const cv = page.locator('canvas.icp-canvas');
  await expect(cv).toBeVisible();
  // main colors: three flat blocks, exact values and shares, even when asking for more
  const pal = page.getByTestId('icp-palette');
  await expect(pal.locator('.icp-swatch')).toHaveCount(3);
  await expect(pal.locator('.icp-swatch').nth(0)).toContainText('#e63946');
  await expect(pal.locator('.icp-swatch').nth(0)).toContainText('50%');
  await expect(pal).toContainText('#457b9d');
  await expect(pal).toContainText('#2a9d8f');
  await expect(page.getByTestId('icp-export')).toContainText('--color-1: #e63946;');

  // click picks the exact pixel
  const box = (await cv.boundingBox())!;
  await page.mouse.click(box.x + box.width * 0.75, box.y + box.height * 0.25);
  await expect(page.getByTestId('icp-current')).toContainText('#457b9d');
  await expect(page.getByTestId('icp-current')).toContainText('rgb(69, 123, 157)');
  await page.mouse.click(box.x + box.width * 0.75, box.y + box.height * 0.9);
  await expect(page.getByRole('list', { name: 'Picked colors' }).locator('li')).toHaveCount(2);

  // keyboard: move left across the boundary at x=100 and pick with Enter
  await page.mouse.click(box.x + box.width * 0.505, box.y + box.height * 0.1); // around x=101
  await cv.focus();
  for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowLeft');
  await expect(page.getByTestId('icp-current')).toContainText('#e63946');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('list', { name: 'Picked colors' }).locator('li')).toHaveCount(3);

  // JSON export
  await page.getByRole('radio', { name: 'JSON' }).click();
  const json = JSON.parse(await page.getByTestId('icp-export').innerText());
  expect(json[0].hex).toBe('#e63946');
  expect(json.slice(1).map((c: { hex: string }) => c.hex).sort()).toEqual(['#2a9d8f', '#457b9d']);
  expect(json[0].share).toBe(0.5);
});

test('timestamp converter: dates in the page’s order, decimals, and UTC among the zones', async ({ browser, page }) => {
  await openTool(page, 'timestamp-converter');
  const root = page.locator('.tool-root'), input = root.locator('#ts-in');
  await input.fill('1700000000,5');
  await expect(root).toContainText('2023-11-14T22:13:20.500Z');
  await input.fill('3/12/2026 14:30');
  await expect(root).toContainText('2026-03-12 14:30:00');
  const uk = await browser.newPage({ locale: 'en-GB', timezoneId: 'Asia/Kolkata' });
  await openTool(uk, 'timestamp-converter');
  await expect(uk.locator('#ts-zone option:checked')).toHaveText('UTC');
  await uk.locator('#ts-in').fill('3/12/2026 14:30');
  await expect(uk.locator('.tool-root')).toContainText('2026-12-03 14:30:00');
  await uk.locator('#ts-in').fill('31.2.2026');
  await expect(uk.locator('.error')).toBeVisible();
  await uk.close();
});

test('cron explainer: a day field with a step has to match too, and midnight is 00:00', async ({ page }) => {
  await openTool(page, 'cron-explainer');
  await page.locator('#cron-in').fill('0 0 */2 * 1');
  await expect(page.locator('.result-card div').first()).toHaveText('At 00:00, every 2 days in a month, only on Monday');
  const runs = await page.locator('table.list td').allInnerTexts();
  expect(runs).toHaveLength(8);
  for (const r of runs) {
    expect(r).toMatch(/^Mon, .*\b00:00$/);
    expect(Number(/(\d+), \d{4}/.exec(r)![1]) % 2).toBe(1);
  }
  await page.locator('#cron-in').fill('0 0 1 * 1'); // without a star, either day will do
  await expect(page.locator('.result-card div').first()).toHaveText('At 00:00, on day 1 of the month, and on Monday');
  await page.locator('#cron-in').fill('*/5/2 * * * *');
  await expect(page.locator('.error')).toContainText('bad step');
});

test('subnet calculator: addresses for documentation aren’t public', async ({ page }) => {
  await openTool(page, 'subnet-calculator');
  await page.getByRole('button', { name: '203.0.113.9/29' }).click();
  await expect(page.locator('.tool-root')).toContainText('Documentation (RFC 5737)');
  await page.locator('#sn-in').fill('198.19.0.1/16');
  await expect(page.locator('.tool-root')).toContainText('Benchmarking (RFC 2544)');
  await page.locator('#sn-in').fill('8.8.8.8/30');
  await expect(page.locator('.tool-root')).toContainText('Public');
  await page.locator('.tool-root select').selectOption('32');
  await expect(page.locator('.tool-root')).toContainText('4 subnets of 1 address');
});

test('chmod calculator: the command works for names with spaces, quotes and dashes', async ({ page }) => {
  await openTool(page, 'chmod-calculator');
  for (const [name, cmd] of [['my file.sh', "chmod 755 'my file.sh'"], ["it's", "chmod 755 'it'\\''s'"], ['-x', 'chmod 755 ./-x'], ['~/a b', "chmod 755 ~/'a b'"], ['*.sh', 'chmod 755 *.sh'], ['$HOME', "chmod 755 '$HOME'"], ['', 'chmod 755 file']]) {
    await page.locator('#ch-path').fill(name);
    await expect(page.locator('code.output')).toHaveText(cmd);
  }
});

test('number base converter: a decimal comma isn’t dropped, and the base can be typed', async ({ page }) => {
  await openTool(page, 'number-base-converter');
  const dec = page.locator('#nb-dec'), hex = page.locator('#nb-hex'), error = page.locator('.tool-root .error');
  for (const bad of ['12,5', '1,23', '1.5', '1.234']) {
    await dec.fill(bad);
    await expect(error).toContainText(`“${bad}” isn’t one`);
    await expect(hex).toHaveValue('');
  }
  // Another base has no thousands separator: a comma there is a decimal comma, not something to drop (0x1,5 is not 0x15).
  for (const [box, bad] of [[hex, '1,5'], [page.locator('#nb-bin'), '1,1']] as const) {
    await box.fill(bad);
    await expect(error).toContainText(`“${bad}” isn’t one`);
    await expect(dec).toHaveValue('');
  }
  for (const [ok, is] of [['1,234', '4d2'], ['1,234,567', '12d687'], ['1.234.567', '12d687'], ['12,34,567', '12d687'], ['1 234_567', '12d687']]) {
    await dec.fill(ok);
    await expect(hex).toHaveValue(is);
  }
  await page.locator('#nb-base').fill('16');
  await expect(page.locator('#nb-base')).toHaveValue('16');
  await expect(page.locator('#nb-custom')).toHaveValue('12d687');
});

test('UUID generator: without HTTPS too, and a count outside the limits is marked, not changed', async ({ page }) => {
  await page.addInitScript(() => { (crypto as { randomUUID?: unknown }).randomUUID = undefined; });
  await openTool(page, 'uuid-generator');
  const ids = async () => (await page.locator('textarea').inputValue()).split('\n');
  expect(await ids()).toHaveLength(5);
  for (const id of await ids()) expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  await page.getByRole('radio').nth(1).click();
  await expect(page.locator('textarea')).toHaveValue(/^.{14}7/);
  const now = Date.now();
  for (const id of await ids()) {
    expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(Math.abs(parseInt(id.replace('-', '').slice(0, 12), 16) - now)).toBeLessThan(60_000);
  }
  await page.locator('#uuid-count').fill('5000');
  await expect(page.locator('#uuid-count')).toHaveAttribute('aria-invalid', 'true');
  await page.locator('#uuid-count').fill('1000');
  await expect.poll(async () => (await ids()).length).toBe(1000);
});
