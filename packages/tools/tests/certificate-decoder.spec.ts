import { readFileSync } from 'node:fs';
import { test, expect, openTool } from './helpers';

// Certificates made with OpenSSL 3.5; expected values are OpenSSL's own output for them.
const C = 'tests/certs/';
const pem = (f: string) => readFileSync(C + f, 'utf8');
const LEAF_SHA256 = '39:B5:34:6B:52:9F:6C:A3:ED:C3:13:61:EC:92:F2:83:A1:02:5D:70:AE:83:C8:37:6A:99:7F:F0:BB:A5:AF:F7';
const LEAF_SHA1 = 'D3:7E:54:82:15:47:DB:30:71:9B:BE:1C:3F:93:1D:63:37:B1:4D:77';
const CA_SHA256 = '33:D2:8E:A6:0E:DE:6E:E1:3B:2F:12:B8:45:C2:B4:0C:A5:87:E8:43:C1:35:5D:B8:50:E1:4A:6E:3D:DB:39:18';

test('certificate decoder: leaf fields, SANs, extensions and fingerprints (TOOL-69)', async ({ page }) => {
  await openTool(page, 'certificate-decoder');
  await page.locator('#cd-in').fill(pem('leaf.pem'));
  const card = page.getByTestId('cd-card');
  await expect(card).toHaveCount(1);
  await expect(card.locator('h3')).toHaveText('shop.example.com');
  await expect(card).toContainText('C=US, ST=California, O=Example Inc, CN=shop.example.com');
  await expect(card).toContainText('C=US, O=Example Trust, CN=Example Root CA');
  await expect(card).toContainText('2026-06-01 00:00:00 UTC');
  await expect(card).toContainText('2035-06-01 00:00:00 UTC');
  await expect(card).toContainText('01:23:45:67:89:AB:CD:EF');
  await expect(card).toContainText('EC P-256');
  await expect(card).toContainText('ECDSA with SHA-256');
  for (const san of ['DNS: shop.example.com', 'DNS: *.shop.example.com', 'IP: 192.0.2.10', 'IP: 2001:db8::1', 'Email: ops@example.com']) await expect(card).toContainText(san);
  await expect(card).toContainText('Digital signature');
  await expect(card).toContainText('TLS server');
  await expect(card).toContainText('TLS client');
  await expect(card).toContainText('OCSP: http://ocsp.example.com');
  await expect(card).toContainText('CA issuers: http://ca.example.com/root.crt');
  await expect(card).toContainText('Certificate authority: no');
  await expect(card.locator('dt', { hasText: 'Basic constraints' })).toContainText('critical');
  await expect(page.getByTestId('cd-sha256')).toHaveText(LEAF_SHA256);
  await expect(page.getByTestId('cd-sha1')).toHaveText(LEAF_SHA1);
  await expect(page.getByTestId('cd-status')).toContainText(/Valid: \d+ days left/);
});

test('certificate decoder: chain, expired RSA with UTF-8 names, CSR, DER file, junk and private keys', async ({ page }) => {
  await openTool(page, 'certificate-decoder');
  // a chain: leaf then CA, plus text around the blocks as in a server bundle
  await page.locator('#cd-in').fill(`subject=shop\n${pem('leaf.pem')}\nissuer=root\n${pem('ca.pem')}`);
  const cards = page.getByTestId('cd-card');
  await expect(cards).toHaveCount(2);
  await expect(cards.nth(0)).toContainText('Issued by certificate 2 below');
  await expect(cards.nth(1).locator('h3')).toContainText('Example Root CA');
  await expect(cards.nth(1)).toContainText('CA certificate');
  await expect(cards.nth(1)).toContainText('Self-signed');
  await expect(cards.nth(1)).toContainText('EC P-384');
  await expect(cards.nth(1)).toContainText('Path length limit: 0');
  await expect(cards.nth(1)).toContainText('Certificate signing');
  await expect(cards.nth(1)).toContainText('2051-01-01 00:00:00 UTC'); // GeneralizedTime past 2049
  await expect(cards.nth(1).getByTestId('cd-sha256')).toHaveText(CA_SHA256);

  await page.locator('#cd-in').fill(pem('old.pem'));
  await expect(cards).toHaveCount(1);
  await expect(cards.first()).toContainText('O=Bäckerei Müller');
  await expect(cards.first()).toContainText('RSA 2048-bit (exponent 65537)');
  await expect(cards.first()).toContainText('SHA-384 with RSA');
  await expect(page.getByTestId('cd-status')).toContainText(/Expired \d+ days ago/);

  await page.locator('#cd-in').fill(pem('req.csr'));
  await expect(cards.first()).toContainText('Certificate request');
  await expect(cards.first().locator('h3')).toHaveText('api.example.net');
  await expect(cards.first()).toContainText('RSA 3072-bit');
  await expect(cards.first()).toContainText('DNS: api.example.net');
  await expect(page.getByTestId('cd-status')).toHaveCount(0);

  // binary DER from a file gives the same fingerprint as the PEM
  await page.locator('#cd-in').fill('');
  await page.locator('input[type=file]').setInputFiles(C + 'leaf.der');
  await expect(page.getByTestId('cd-sha256')).toHaveText(LEAF_SHA256);

  await page.locator('#cd-in').fill('-----BEGIN CERTIFICATE-----\nAAAA\n-----END CERTIFICATE-----');
  await expect(cards.first()).toContainText('Could not decode');
  await page.locator('#cd-in').fill('-----BEGIN PRIVATE KEY-----\nMIIBVQ==\n-----END PRIVATE KEY-----');
  await expect(cards.first()).toContainText('This is a private key');
  await page.locator('#cd-in').fill('not a certificate at all!');
  await expect(cards.first()).toContainText('doesn’t look like PEM');
});

test('certificate decoder: one day is "1 day", not "1 days"', async ({ page }) => {
  // old.pem is valid 2020-01-01 to 2021-01-01, leaf.pem 2026-06-01 to 2035-06-01 (UTC).
  const status = async (now: string, file: string) => {
    await page.clock.setFixedTime(new Date(now));
    await openTool(page, 'certificate-decoder');
    await page.locator('#cd-in').fill(pem(file));
    return page.getByTestId('cd-status');
  };
  await expect(await status('2021-01-02T12:00:00Z', 'old.pem')).toHaveText('Expired 1 day ago');
  await expect(await status('2021-01-03T12:00:00Z', 'old.pem')).toHaveText('Expired 2 days ago');
  await expect(await status('2035-05-30T12:00:00Z', 'leaf.pem')).toHaveText('Valid: 1 day left');
  await expect(await status('2035-05-29T12:00:00Z', 'leaf.pem')).toHaveText('Valid: 2 days left');
  await expect(await status('2026-05-31T12:00:00Z', 'leaf.pem')).toHaveText('Not valid yet: starts in 1 day');
  await expect(await status('2026-05-30T12:00:00Z', 'leaf.pem')).toHaveText('Not valid yet: starts in 2 days');
});
