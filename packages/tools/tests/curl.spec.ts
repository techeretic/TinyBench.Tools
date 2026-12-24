// curl commands as people paste them (lib/curl.ts), for the cURL Converter and the API Tester.
import { test, expect, openTool } from './helpers';
import { parseCurl, shellWords } from '../src/lib/curl';

test('options that stand together, and options with a value that isn’t the URL', () => {
  const a = parseCurl(`curl -sSX POST https://a.test/x -HAccept:text/plain -kd 'x=1'`);
  expect([a.method, a.url, a.body, a.warnings]).toEqual(['POST', 'https://a.test/x', 'x=1', []]);
  expect(a.headers[0]).toEqual(['Accept', 'text/plain']);
  const b = parseCurl('curl -x http://proxy.test:8080 --cacert ca.pem -o out.json -w %{http_code} https://a.test/y');
  expect(b.url).toBe('https://a.test/y');
  expect(b.warnings).toEqual(['Ignored option -x', 'Ignored option --cacert', 'Ignored option -w']);
  expect(parseCurl('curl -IL https://a.test').method).toBe('HEAD');
  expect(parseCurl('curl -sG https://a.test -d q=1').url).toBe('https://a.test?q=1');
});

test('a request copied from a browser keeps its characters', () => {
  expect(shellWords(String.raw`curl $'Hello\u0021 it\'s \xe9\n'`)[1]).toBe('Hello! it\'s é\n');
});

test('a body or a form field from a file is said to be one', () => {
  const r = parseCurl('curl https://a.test -d @body.json');
  expect(r.warnings.join()).toContain('body.json');
  expect(parseCurl('curl https://a.test --data-raw @me').warnings).toEqual([]);
  expect(parseCurl('curl https://a.test --form-string to=@me').warnings).toEqual([]);
  expect(parseCurl('curl https://a.test -F to=@me').warnings).toHaveLength(1);
});

test('the code has the body as it was: long numbers, other letters, file types', async ({ page }) => {
  await openTool(page, 'curl-converter');
  const code = page.getByLabel('Generated code'), cmd = page.locator('#curl-in');
  const json = `-H 'Content-Type: application/json'`;
  await cmd.fill(`curl https://a.test ${json} -d '{"id":12345678901234567890}'`);
  await expect(code).toHaveValue(/body: "\{\\"id\\":12345678901234567890\}"/);
  await cmd.fill(`curl https://a.test ${json} -d '{"id":12,"n":"1.0"}'`);
  await expect(code).toHaveValue(/JSON\.stringify\(\{\s*"id": 12/);
  await cmd.fill('curl https://a.test -u josé:ñ');
  await expect(code).toHaveValue(new RegExp(Buffer.from('josé:ñ').toString('base64')));
  await cmd.fill(`curl https://a.test -F 'pic=@a.png;type=image/png' --form-string to=@me`);
  await expect(code).toHaveValue(/form\.append\("to", "@me"\);/);
  await page.getByRole('radio', { name: 'Python requests' }).click();
  await expect(code).toHaveValue(/open\("a\.png", "rb"\)/);
});
