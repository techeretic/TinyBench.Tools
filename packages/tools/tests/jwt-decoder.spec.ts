// JWT Decoder (#96): decoding is not verifying, and the page says so for every kind of token.
import { createHmac } from 'node:crypto';
import AxeBuilder from '@axe-core/playwright';
import { expect, openTool, test } from './helpers';

const b64 = (x: object) => Buffer.from(JSON.stringify(x)).toString('base64url');
const unsigned = (alg: string) => `${b64({ alg, typ: 'JWT' })}.${b64({ sub: 'admin', exp: 4102444800 })}`;
const sign = (body: string, secret: string) => `${body}.${createHmac('sha256', secret).update(body).digest('base64url')}`;

test('every token is "not verified" until its signature matches', async ({ page }) => {
  await openTool(page, 'jwt-decoder');
  const status = page.getByTestId('jwt-status'), token = page.getByLabel('Token'), secret = page.getByLabel(/^Verify signature/);
  const expiry = page.locator('.kv dd').last();
  await expect(status).toContainText('Decoded, not verified.');

  // The example can be verified with the secret shown under the field.
  await secret.fill(await page.locator('.tool-root code').innerText());
  await expect(status).toContainText('The signature matches this secret.');
  await expect(expiry).toHaveClass(/ok/);

  // A made-up signature: not verified, then wrong. Its expiry date is never green.
  await secret.fill('');
  await token.fill(`${unsigned('HS256')}.bWFkZS11cA`);
  await expect(status).toContainText('Decoded, not verified.');
  await expect(expiry).not.toHaveClass(/ok/);
  await secret.fill('right');
  await expect(status).toContainText('Don’t trust this token.');
  await expect(expiry).not.toHaveClass(/ok/);
  await token.fill(sign(unsigned('HS256'), 'right'));
  await expect(status).toContainText('The signature matches this secret.');

  // Nothing to check, or nothing this tool can check, even with a secret left in the field.
  for (const t of [`${unsigned('none')}.`, `${unsigned('none')}.eA`, `${unsigned('HS256')}.`]) {
    await token.fill(t);
    await expect(status).toContainText('It has no signature');
    await expect(secret).toBeDisabled();
  }
  await token.fill(`${unsigned('RS256')}.eA`);
  await expect(status).toContainText('can’t check RS256 signatures');
});

test('long numbers, times that are 0 or no time, and parts that are no object', async ({ page }) => {
  await openTool(page, 'jwt-decoder');
  const raw = (payload: string) => page.getByLabel('Token').fill(`${b64({ alg: 'HS256' })}.${Buffer.from(payload).toString('base64url')}.eA`);
  const root = page.locator('.tool-root');
  await raw('{"sub":12345678901234567890,"exp":0}');
  await expect(root).toContainText('"sub": 12345678901234567890');
  await expect(page.locator('.kv dd').last()).toContainText('expired');
  await raw('{"exp":"tomorrow","iat":1e30}');
  await expect(root).toContainText('"exp": "tomorrow"');
  await expect(page.locator('.kv')).toHaveCount(0);
  for (const bad of ['null', '[1]', '5']) {
    await raw(bad);
    await expect(root).toContainText('Could not decode');
  }
});

test('a token with extra parts is not one that can match', async ({ page }) => {
  await openTool(page, 'jwt-decoder');
  await page.getByLabel(/^Verify signature/).fill('right');
  await page.getByLabel('Token').fill(`${sign(unsigned('HS256'), 'right')}.extra`);
  await expect(page.locator('.tool-root .error')).toContainText('three parts');
  await expect(page.getByTestId('jwt-status')).toHaveCount(0);
});

test('without a secure page, a signature is called unchecked, not wrong', async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(Crypto.prototype, 'subtle', { get: () => undefined }));
  await openTool(page, 'jwt-decoder');
  await page.getByLabel('Token').fill(sign(unsigned('HS256'), 'right'));
  await expect(page.getByTestId('jwt-status')).toContainText('Decoded, not verified.');
  await expect(page.getByTestId('jwt-status')).toContainText('can’t be checked here');
  await expect(page.getByLabel(/^Verify signature/)).toBeDisabled();
});

for (const scheme of ['light', 'dark'] as const) {
  test(`accessibility (${scheme})`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await openTool(page, 'jwt-decoder');
    await page.evaluate((s) => { document.documentElement.dataset.scheme = s; }, scheme);
    await page.getByLabel(/^Verify signature/).fill('wrong');
    await expect(page.getByTestId('jwt-status')).toContainText('Don’t trust');
    await page.waitForTimeout(300);
    const v = await new AxeBuilder({ page }).include('.tool-root').withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
    expect(v.violations.map((x) => `${x.id}: ${x.nodes[0]?.target}`)).toEqual([]);
  });
}
