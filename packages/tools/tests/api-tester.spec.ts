import type { Page, Request } from '@playwright/test';
import { test, expect, openTool } from './helpers';
import { build, emptyReq, fromCurl, isSecretName, maskedUrl, stripSecrets, toCurl, toFetchCode, type ApiReq } from '../src/lib/api-request';

const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*', 'access-control-expose-headers': 'x-request-id' };

/** A mock API at https://api.test that echoes what it received. */
async function mockApi(page: Page) {
  const seen: Request[] = [];
  await page.route('https://api.test/**', async (route) => {
    const r = route.request();
    if (r.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
    seen.push(r);
    const url = new URL(r.url());
    if (url.pathname === '/image') return route.fulfill({ status: 200, headers: { ...CORS, 'content-type': 'image/svg+xml' }, body: '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><rect width="10" height="10"/></svg>' });
    if (url.pathname === '/missing') return route.fulfill({ status: 404, headers: { ...CORS, 'content-type': 'application/json' }, body: '{"error":"not found"}' });
    return route.fulfill({
      status: r.method() === 'POST' ? 201 : 200,
      headers: { ...CORS, 'content-type': 'application/json', 'x-request-id': 'abc123' },
      body: JSON.stringify({ method: r.method(), query: Object.fromEntries(url.searchParams), body: r.postData() ?? null, nested: { list: [1, 2, 3], needle: 'haystack' } }),
    });
  });
  return seen;
}

test('GET with query params and custom headers; response, search, history masks secrets', async ({ page }) => {
  const seen = await mockApi(page);
  await openTool(page, 'api-tester');
  await expect(page.getByTestId('network-note')).toBeVisible();
  await page.locator('#api-url').fill('https://api.test/items?page=2');
  await page.getByLabel('Query parameter row 2 name').fill('sort');
  await page.getByLabel('Query parameter row 2 value').fill('name desc');
  await expect(page.locator('#api-url')).toHaveValue('https://api.test/items?page=2&sort=name%20desc');

  await page.getByRole('radio', { name: /^Headers/ }).click();
  await page.getByLabel('Header row 1 name').fill('X-Trace');
  await page.getByLabel('Header row 1 value').fill('t-1');
  await page.getByLabel('Header row 2 name').fill('X-Api-Key');
  await page.getByLabel('Header row 2 value').fill('supersecret');
  await page.getByLabel('Header row 3 name').fill('User-Agent');
  await page.getByLabel('Header row 3 value').fill('mine');
  await expect(page.getByText('Browsers don’t let web pages set User-Agent')).toBeVisible();
  await page.getByLabel('Header row 4 name').fill('X-Off');
  await page.getByLabel('Header row 4 value').fill('no');
  await page.getByLabel('Header row 4 on').uncheck();

  await page.locator('#api-url').press('Control+Enter');
  await expect(page.locator('.api-code')).toHaveText('200 OK');
  await expect(page.getByRole('status')).toContainText('200 OK in');
  const h = seen[0].headers();
  expect(h['x-trace']).toBe('t-1');
  expect(h['x-api-key']).toBe('supersecret');
  expect(h['x-off']).toBeUndefined();
  expect(h['user-agent']).not.toBe('mine');
  expect(new URL(seen[0].url()).searchParams.get('sort')).toBe('name desc');

  await expect(page.locator('.json-view')).toContainText('"page": "2"');
  await page.locator('#api-search').fill('needle');
  await expect(page.locator('.json-view mark')).toHaveText('needle');
  await expect(page.locator('.json-count')).toHaveText('1 match');
  await page.getByRole('radio', { name: /^Response headers/ }).click();
  await expect(page.locator('.api-headers')).toContainText('abc123');

  const item = page.locator('.api-history li').first();
  await expect(item).toContainText('X-Api-Key: ••••');
  await expect(item).toContainText('X-Trace: t-1');
  await expect(item).not.toContainText('supersecret');
  // Not saved unless opted in.
  expect(await page.evaluate(() => localStorage.getItem('pa:api:history'))).not.toContain('supersecret');
});

test('POST JSON body arrives intact; 4xx shown; image preview', async ({ page, errors }) => {
  const seen = await mockApi(page);
  await openTool(page, 'api-tester');
  await page.locator('#api-method').selectOption('POST');
  await page.locator('#api-url').fill('{{baseUrl}}/items');
  await page.getByRole('radio', { name: /^Variables/ }).click();
  await page.getByLabel('Variable row 1 value').fill('https://api.test');
  await page.getByRole('radio', { name: /^Body/ }).click();
  await page.getByRole('radio', { name: 'JSON' }).click();
  await page.locator('#api-body').fill('{"name": "Widget", "tags": ["a"');
  await expect(page.getByRole('alert')).toContainText('The JSON body isn’t valid');
  await expect(page.getByRole('button', { name: 'Send' })).toBeDisabled();
  await page.locator('#api-body').fill('{"name": "Widget", "tags": ["a"]}');
  await expect(page.getByText('✓ Valid JSON')).toBeVisible();
  await page.getByRole('button', { name: 'Send' }).click();
  await expect(page.locator('.api-code')).toHaveText('201 Created');
  await expect(page.locator('.api-status')).toContainText(/\d+ ms/);
  const r = seen[0];
  expect(r.method()).toBe('POST');
  expect(r.headers()['content-type']).toBe('application/json');
  expect(JSON.parse(r.postData()!)).toEqual({ name: 'Widget', tags: ['a'] });
  await expect(page.locator('.json-view')).toContainText('"method": "POST"');

  await page.locator('#api-method').selectOption('GET');
  await page.locator('#api-url').fill('https://api.test/missing');
  await page.getByRole('button', { name: 'Send' }).click();
  await expect(page.locator('.api-code')).toHaveText('404 Not Found');
  // Chrome logs every 4xx/5xx response to the console; that's expected here.
  errors.splice(0, errors.length, ...errors.filter((e) => !/status of 404/.test(e)));

  await page.locator('#api-url').fill('https://api.test/image');
  await page.getByRole('button', { name: 'Send' }).click();
  await expect(page.getByAltText('Image returned by the server')).toBeVisible();
});

test('import curl, copy as curl, network failure explained, run again from history', async ({ page }) => {
  const seen = await mockApi(page);
  await page.route('https://blocked.test/**', (route) => route.abort('failed'));
  await openTool(page, 'api-tester');
  await page.getByRole('button', { name: 'Import curl' }).click();
  await page.locator('#api-curl').fill(`curl -X PUT 'https://api.test/items/7' -H 'Authorization: Bearer tok-123' -H 'Content-Type: application/json' -d '{"done":true}'`);
  await page.getByRole('button', { name: 'Import', exact: true }).click();
  await expect(page.locator('#api-method')).toHaveValue('PUT');
  await expect(page.locator('#api-url')).toHaveValue('https://api.test/items/7');
  await expect(page.locator('#api-body')).toHaveValue(/"done": true/);
  await page.getByRole('radio', { name: /^Headers/ }).click();
  await expect(page.getByLabel('Header row 1 name')).toHaveValue('Authorization');

  await page.locator('.api-code-export summary').click();
  await expect(page.locator('.api-code-export pre')).toContainText(`-X PUT 'https://api.test/items/7'`);
  await expect(page.locator('.api-code-export pre')).toContainText(`--data-raw`);

  await page.getByRole('button', { name: 'Send' }).click();
  await expect(page.locator('.api-code')).toHaveText('200 OK');
  expect(seen[0].headers()['authorization']).toBe('Bearer tok-123');
  await expect(page.locator('.api-history li').first()).toContainText('Authorization: ••••');

  await page.locator('#api-method').selectOption('GET');
  await page.locator('#api-url').fill('https://blocked.test/x');
  await page.getByRole('radio', { name: /^Body/ }).click();
  await page.getByRole('radio', { name: 'None' }).click();
  await page.getByRole('button', { name: 'Send' }).click();
  await expect(page.locator('.api-fail')).toContainText('The browser couldn’t get a response');
  await expect(page.locator('.api-fail')).toContainText('Access-Control-Allow-Origin');
  await expect(page.locator('.api-history li').first()).toContainText('failed');

  // Run the PUT again from history: same method and URL reach the server.
  await page.getByRole('button', { name: 'Run again: PUT https://api.test/items/7' }).click();
  await expect(page.locator('.api-code')).toHaveText('200 OK');
  expect(seen.at(-1)!.method()).toBe('PUT');
  // Credentials weren't kept, so the re-run sends no Authorization header, and says why.
  expect(seen.at(-1)!.headers()['authorization']).toBeUndefined();
  await expect(page.getByText(/Authorization is empty/)).toBeVisible();
});

test('fits a phone', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await openTool(page, 'api-tester');
  await expect(page.getByTestId('network-note')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
});

test('copied and imported requests are the request: variables in form fields, an @, long numbers', () => {
  const row = (k: string, v: string) => ({ on: true, k, v });
  const code = (r: Partial<ApiReq>, env = [row('who', 'Ana')]) => { const req = { ...emptyReq(), method: 'POST' as const, url: 'https://a.test', ...r }, b = build(req, env); return { curl: toCurl(b, req), fetch: toFetchCode(b, req) }; };
  const form = code({ bodyType: 'multipart', multipart: [row('name', '{{who}}'), row('to', '@ana')] });
  expect(form.curl).toBe("curl \\\n  -X POST 'https://a.test' \\\n  -F 'name=Ana' \\\n  --form-string 'to=@ana'");
  expect(form.fetch).toContain('form.append("name", "Ana");');
  // Text that looks like an option stays as it was, and so does a long number.
  expect(code({ bodyType: 'text', body: 'use -H or -X here' }).curl).toContain("--data-raw 'use -H or -X here'");
  expect(code({ bodyType: 'json', body: '{"id":12345678901234567890}' }).fetch).toContain('body: "{\\"id\\":12345678901234567890}"');
  expect(fromCurl(`curl https://a.test -H 'Content-Type: application/json' -d '{"id":12345678901234567890}'`).req.body).toContain('12345678901234567890');
  const dav = fromCurl('curl -X PROPFIND https://a.test');
  expect([dav.req.method, dav.warnings[0]]).toEqual(['GET', expect.stringContaining('PROPFIND')]);
  expect(fromCurl('curl https://a.test -F a=@b.png').warnings).toHaveLength(1);
});

test('long numbers in a response are shown and copied as the server sent them', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.route('https://api.test/**', (r) => r.fulfill({ headers: { ...CORS, 'content-type': 'application/json' }, body: '{"id":12345678901234567890,"n":[1]}' }));
  await openTool(page, 'api-tester');
  await page.locator('#api-url').fill('https://api.test/x');
  await page.getByRole('button', { name: 'Send' }).click();
  await expect(page.locator('.json-view')).toContainText('"id": 12345678901234567890');
  await page.locator('#api-search').fill('34567');
  await expect(page.locator('.json-count')).toHaveText('1 match');
  await page.getByRole('button', { name: 'Copy body' }).click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toContain('"id": 12345678901234567890');
});

const kept = (page: Page) => page.evaluate(() => JSON.stringify([localStorage.getItem('pa:api:draft'), localStorage.getItem('pa:api:history'), localStorage.getItem('pa:api:env')]));

test('what counts as a secret, and what is left of a request without them', () => {
  for (const n of ['Authorization', 'X-Auth', 'X-Api-Key', 'accessKey', 'pwd', 'Password', 'jwt', 'refresh_token', 'client_secret', 'key', 'sid', 'oauth_verifier']) expect(isSecretName(n), n).toBe(true);
  for (const n of ['author', 'authority', 'max_tokens', 'maxTokens', 'token_type', 'monkey', 'keyboard', 'passenger', 'country_code', 'X-Trace', 'Accept']) expect(isSecretName(n), n).toBe(false);

  const left = (r: Partial<ApiReq>) => stripSecrets({ ...emptyReq(), ...r });
  const url = (u: string) => left({ url: u }).url;
  expect(url('https://user:hunter2@api.test/x?page=2&pwd=hunter2#access_token=hunter2&state=1')).toBe('https://api.test/x?page=2&pwd#access_token&state=1');
  expect(url('https://api.test/cb?code=hunter2')).toBe('https://api.test/cb?code');
  for (const same of ['https://api.test/a@b?q=a+b&x=%20', '{{baseUrl}}/x?token={{token}}', 'https://{{user}}:{{pass}}@api.test/', 'https://api.test/#/route?x=1']) expect(url(same)).toBe(same);
  expect(url('https://api.test/?token={{a}}hunter2{{b}}')).not.toContain('hunter2');
  expect(maskedUrl('https://user:hunter2@api.test/?a=1&token=hunter2#id_token=hunter2')).toBe('https://••••@api.test/?a=1&token=••••#id_token=••••');
  expect(left({ headers: [{ on: true, k: 'X-Custom', v: 'Bearer hunter2' }, { on: true, k: 'Authorization', v: 'Bearer {{token}}' }] }).headers.map((h) => h.v)).toEqual(['', 'Bearer {{token}}']);

  // JSON keeps its layout and everything else; other text is kept whole or not at all.
  const body = (b: string) => left({ body: b }).body;
  expect(body('{\n  "user": "ada",\n  "password": "hunter2", "pin": 1234, "max_tokens": 500,\n  "big": 12345678901234567890,\n  "credentials": {"a": ["hunter2", {"b": "hunter2"}], "ok": true},\n  "after": "x, \\"password\\": y", "token": "{{token}}"\n}'))
    .toBe('{\n  "user": "ada",\n  "password": "", "pin": "", "max_tokens": 500,\n  "big": 12345678901234567890,\n  "credentials": {"a": ["", {"b": ""}], "ok": true},\n  "after": "x, \\"password\\": y", "token": "{{token}}"\n}');
  for (const b of ['{"password": "hunter2', 'user=ada&password=hunter2', '<login><password>hunter2</password></login>', '<wsse:Password Type="x">hunter2</wsse:Password>', 'Authorization: Bearer hunter2hunter2', '-----BEGIN RSA PRIVATE KEY-----\nhunter2']) expect(body(b), b).toBe('');
  for (const b of ['Hello, basic text about https://auth.test/ and passwords.', '<a><b>1</b></a>', '{"a": [1, 2', '']) expect(body(b), b).toBe(b);
});

test('stripping a long body stays fast', () => {
  const t = Date.now();
  for (const b of ['a'.repeat(400_000), '"'.repeat(200_000), '\\"'.repeat(200_000), '<'.repeat(200_000), JSON.stringify({ a: '\\"'.repeat(200_000) })]) stripSecrets({ ...emptyReq(), body: b });
  expect(Date.now() - t).toBeLessThan(3000);
});

test('credentials are not saved anywhere unless asked, and what an earlier version saved is removed', async ({ page }) => {
  await mockApi(page);
  await page.addInitScript(() => {
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    const req = { method: 'GET', url: 'https://api.test/old#access_token=hunter2', headers: [{ on: true, k: 'X-Auth', v: 'hunter2' }], auth: { type: 'basic', token: '', user: 'hunter2', pass: '', keyName: 'X-hunter2', keyValue: '' }, bodyType: 'form', body: '', form: [{ on: true, k: 'password', v: 'hunter2' }], multipart: [] };
    localStorage.setItem('pa:api:draft', JSON.stringify(req));
    localStorage.setItem('pa:api:history', JSON.stringify([{ id: 1, at: 1, status: 200, ms: 1, req }]));
    localStorage.setItem('pa:api:env', JSON.stringify([{ on: true, k: 'pwd', v: 'hunter2' }]));
  });
  await openTool(page, 'api-tester');
  await expect(page.locator('.api-history li')).toHaveCount(1);
  expect(await kept(page)).not.toContain('hunter2');

  await page.locator('#api-method').selectOption('POST');
  await page.locator('#api-url').fill('https://api.test/login');
  await page.getByRole('radio', { name: /^Auth/ }).click();
  await page.locator('#api-user').fill('hunter2');
  await page.locator('#api-pass').fill('hunter2');
  await page.getByRole('radio', { name: /^Body/ }).click();
  await page.getByLabel('Form field row 1 value').fill('hunter2');
  await expect(page.getByLabel('Form field row 1 value')).toHaveAttribute('type', 'password');
  await expect(page.getByText('Values that look secret, like a password or a token, aren’t saved')).toBeVisible();
  await page.getByRole('button', { name: 'Send' }).click();
  await expect(page.locator('.api-code')).toHaveText('201 Created');
  expect(await kept(page)).not.toContain('hunter2');
  await page.reload();
  await page.getByRole('radio', { name: /^Auth/ }).click();
  await expect(page.locator('#api-user')).toHaveValue('');

  // Turned on, it is all kept; turned off again, it is gone.
  const save = page.getByRole('checkbox', { name: /Save credentials/ });
  await save.check();
  await page.locator('#api-user').fill('hunter2');
  await expect.poll(() => kept(page)).toContain('hunter2');
  await save.uncheck();
  await expect.poll(() => kept(page)).not.toContain('hunter2');
});

test('a request from the history never takes other files along, and is not sent with parts missing', async ({ page }) => {
  const seen = await mockApi(page);
  await openTool(page, 'api-tester');
  const send = async () => { await page.getByRole('button', { name: 'Send' }).click(); await expect(page.locator('.api-code')).toHaveText('201 Created'); };
  const again = (path: string) => page.getByRole('button', { name: `Run again: POST https://api.test/${path}` }).click();
  const attach = (name: string) => page.locator('.api input[type=file]').setInputFiles({ name, mimeType: 'text/plain', buffer: Buffer.from('private') });
  await page.locator('#api-method').selectOption('POST');
  await page.locator('#api-url').fill('https://api.test/plain');
  await page.getByRole('radio', { name: /^Body/ }).click();
  await page.getByRole('radio', { name: 'Multipart' }).click();
  await page.getByLabel('Multipart field row 1 name').fill('a');
  await page.getByLabel('Multipart field row 1 value').fill('1');
  await send();
  await page.locator('#api-url').fill('https://api.test/other');
  await attach('private.txt');
  await again('plain');
  await expect.poll(() => seen.length).toBe(2);
  expect(new URL(seen[1].url()).pathname).toBe('/plain');
  expect(seen[1].postData() ?? '').not.toContain('private');
  await expect(page.locator('.api')).not.toContainText('private.txt');

  // It had a file: that has to be added again before it is sent.
  await page.locator('#api-url').fill('https://api.test/file');
  await attach('mine.txt');
  await send();
  await again('file');
  await expect(page.locator('.api-fail')).toContainText('This request isn’t complete.');
  // It had a password in its body: never sent as an empty one.
  await page.getByRole('radio', { name: 'JSON' }).click();
  await page.locator('#api-url').fill('https://api.test/json');
  await page.locator('#api-body').fill('{"name": "ada", "password": "hunter2"}');
  await send();
  await again('json');
  await expect(page.locator('.api-fail')).toContainText('This request isn’t complete.');
  await expect(page.locator('#api-body')).toHaveValue('{"name": "ada", "password": ""}');
  expect(seen).toHaveLength(4);
});
