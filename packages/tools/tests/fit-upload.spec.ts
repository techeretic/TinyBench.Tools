import { readFileSync } from 'node:fs';
import { test, expect, openTool, FIXTURES, download, imageSize, jpegMarkers } from './helpers';

test('fits a GPS-tagged photo to form limits and verifies the download', async ({ page }) => {
  await openTool(page, 'fit-upload');
  await page.locator('input[type=file]').setInputFiles(FIXTURES + 'gps.jpg');
  await page.getByRole('button', { name: 'Prepare JPEG' }).click();
  const save = page.getByRole('button', { name: 'Download JPEG' });
  const out = await download(page, () => save.click());
  const bytes = readFileSync(out.path);
  expect(bytes.length).toBeLessThan(500000);
  const size = imageSize(bytes);
  expect(size.type).toBe('jpeg');
  expect(size.w).toBeLessThanOrEqual(1200);
  expect(jpegMarkers(bytes)).not.toContain(0xe1);
  await expect(page.getByRole('status')).toContainText(`${size.w} × ${size.h} px · ${bytes.length} bytes · GPS absent`);
  await page.getByLabel('Keep original JPEG EXIF').check();
  await expect(save).toHaveCount(0);
  await page.getByRole('button', { name: 'Prepare JPEG' }).click();
  await expect(page.getByRole('status')).toContainText('GPS present');
  await page.getByLabel('File size under').fill('0.001');
  await page.getByRole('button', { name: 'Prepare JPEG' }).click();
  await expect(page.getByRole('alert')).toContainText('Increase the file size');
  await expect(save).toHaveCount(0);
});
