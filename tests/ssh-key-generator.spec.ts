import { execFileSync, spawnSync } from 'node:child_process';
import { chmodSync, readFileSync } from 'node:fs';
import { test, expect, openTool, download } from './helpers';

// Present if it runs at all (it has no harmless version flag, so ignore the exit code).
const hasKeygen = !spawnSync('ssh-keygen', ['-?'], { stdio: 'ignore' }).error;
const keygen = (...args: string[]) => execFileSync('ssh-keygen', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });

for (const [label, prefix, file, bits] of [['Ed25519', 'ssh-ed25519', 'id_ed25519', '256'], ['RSA 3072', 'ssh-rsa', 'id_rsa', '3072']] as const) {
  test(`ssh key generator: ${label} files are read by ssh-keygen (TOOL-70)`, async ({ page }) => {
    test.setTimeout(60_000);
    await openTool(page, 'ssh-key-generator');
    await page.getByRole('radio', { name: label }).click();
    await page.locator('#sk-comment').fill('tester@example');
    await page.getByRole('button', { name: 'Generate key pair' }).click();

    const pub = page.getByTestId('sk-public');
    await expect(pub).toHaveText(new RegExp(`^${prefix} AAAA[A-Za-z0-9+/=]+ tester@example$`), { timeout: 30_000 });
    await expect(page.getByTestId('sk-private')).toContainText('-----BEGIN OPENSSH PRIVATE KEY-----');
    const fp = (await page.getByTestId('sk-fp').textContent())!;
    expect(fp).toMatch(/^SHA256:[A-Za-z0-9+/]{43}$/);
    await expect(page.getByTestId('sk-art')).toContainText('[SHA256]');

    const priv = await download(page, () => page.locator('.panel', { hasText: 'Private key' }).getByRole('button', { name: 'Download' }).click());
    const pubFile = await download(page, () => page.locator('.panel', { hasText: 'Public key' }).getByRole('button', { name: 'Download' }).click());
    expect(priv.name).toBe(file);
    expect(pubFile.name).toBe(`${file}.pub`);
    expect(readFileSync(pubFile.path, 'utf8').trim()).toBe((await pub.textContent())!.trim());

    test.skip(!hasKeygen, 'ssh-keygen not installed');
    chmodSync(priv.path, 0o600);
    // the fingerprint ssh-keygen computes from the private key is the one the page shows
    expect(keygen('-l', '-f', priv.path)).toContain(`${bits} ${fp} tester@example`);
    // and the public key it derives from the private key is the one the page shows
    const derived = keygen('-y', '-f', priv.path).trim().split(' ').slice(0, 2).join(' ');
    expect((await pub.textContent())!.startsWith(derived)).toBe(true);
    // the randomart is the same picture ssh-keygen draws
    const art = keygen('-lv', '-f', pubFile.path).trim().split('\n').slice(1).join('\n');
    expect((await page.getByTestId('sk-art').textContent())!.trim()).toBe(art);
  });
}

test('ssh key generator: each key is new, and changing type clears the old one', async ({ page }) => {
  await openTool(page, 'ssh-key-generator');
  await page.getByRole('button', { name: 'Generate key pair' }).click();
  const pub = page.getByTestId('sk-public');
  await expect(pub).toContainText('ssh-ed25519');
  const first = await pub.textContent();
  expect(first!.trim().split(' ')).toHaveLength(2); // no comment given: none written
  await page.getByRole('button', { name: 'Generate another' }).click();
  await expect(pub).not.toHaveText(first!);
  await page.getByRole('radio', { name: 'RSA 4096' }).click();
  await expect(pub).toHaveCount(0);
});
