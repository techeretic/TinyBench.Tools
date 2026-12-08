import { readFileSync } from 'node:fs';
import { PDFDocument } from 'pdf-lib';
import { test, expect, openTool, download, pdfPages, FIXTURES as F } from './helpers';

const latin1 = (path: string) => readFileSync(path).toString('latin1');

test('protect with AES-256, then unlock with the password', async ({ page }) => {
  await openTool(page, 'protect-pdf');
  await page.setInputFiles('input[type=file]', F + 'alpha.pdf');
  await page.locator('#pp-pw').fill('correct horse');
  await page.locator('#pp-pw2').fill('correct hor');
  await expect(page.getByRole('alert')).toContainText('don’t match');
  await expect(page.getByRole('button', { name: 'Protect PDF' })).toBeDisabled();
  await page.locator('#pp-pw2').fill('correct horse');
  await page.getByLabel('Print').uncheck();
  await page.getByRole('button', { name: 'Protect PDF' }).click();
  const { path, name } = await download(page, () => page.locator('.result-card').getByRole('button', { name: 'Download' }).click());
  expect(name).toBe('alpha-protected.pdf');
  const raw = latin1(path);
  expect(raw).toMatch(/\/Encrypt\s/);
  expect(raw).toMatch(/\/AESV3/); // AES-256
  expect(raw).toMatch(/\/R 6/);
  await expect(PDFDocument.load(readFileSync(path))).rejects.toThrow(/encrypt/i);

  await openTool(page, 'unlock-pdf');
  await page.setInputFiles('input[type=file]', path);
  await page.locator('#up-pw').fill('wrong');
  await page.getByRole('button', { name: 'Unlock PDF' }).click();
  await expect(page.getByRole('alert')).toContainText('not correct');
  await page.locator('#up-pw').fill('correct horse');
  await page.locator('#up-pw').press('Enter');
  const unlocked = await download(page, () => page.locator('.result-card').getByRole('button', { name: 'Download' }).click());
  expect(unlocked.name).toBe('alpha-protected-unlocked.pdf');
  expect(latin1(unlocked.path)).not.toMatch(/\/Encrypt\s/);
  expect(await pdfPages(unlocked.path)).toHaveLength(5);
});

test('unlock a fixture locked by qpdf', async ({ page }) => {
  await openTool(page, 'unlock-pdf');
  await page.setInputFiles('input[type=file]', F + 'locked.pdf');
  await page.locator('#up-pw').fill('open sesame');
  await page.getByRole('button', { name: 'Unlock PDF' }).click();
  const { path } = await download(page, () => page.locator('.result-card').getByRole('button', { name: 'Download' }).click());
  expect(await pdfPages(path)).toHaveLength(5);
});

test('restrictions-only PDF unlocks without a password', async ({ page }) => {
  await openTool(page, 'unlock-pdf');
  await page.setInputFiles('input[type=file]', F + 'restricted.pdf');
  await expect(page.locator('#up-pw')).toHaveCount(0);
  await page.getByRole('button', { name: 'Remove restrictions' }).click();
  const { path } = await download(page, () => page.locator('.result-card').getByRole('button', { name: 'Download' }).click());
  expect(latin1(path)).not.toMatch(/\/Encrypt\s/);
});

test('unlock says when there is nothing to unlock', async ({ page }) => {
  await openTool(page, 'unlock-pdf');
  await page.setInputFiles('input[type=file]', F + 'alpha.pdf');
  await expect(page.locator('.ok')).toContainText('isn’t password-protected');
});

test('protect refuses an already-protected PDF and points to Unlock', async ({ page }) => {
  await openTool(page, 'protect-pdf');
  await page.setInputFiles('input[type=file]', F + 'locked.pdf');
  await expect(page.getByRole('alert')).toContainText('already password-protected');
  await expect(page.getByRole('alert').getByRole('link', { name: 'Unlock PDF' })).toHaveAttribute('href', '/tools/unlock-pdf/');
});
