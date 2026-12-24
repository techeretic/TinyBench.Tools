import { test, expect, openTool } from './helpers';

test('url-encoder round trips Unicode and reserved characters', async ({ page }) => {
  await openTool(page, 'url-encoder');
  const root = page.locator('.tool-root');
  await root.locator('textarea').first().fill('café +/?#');
  await expect(root.locator('textarea').last()).toHaveValue('caf%C3%A9%20%2B%2F%3F%23');
  await root.getByText('Decode', { exact: true }).click();
  await root.locator('textarea').first().fill('caf%C3%A9%20%2B%2F%3F%23');
  await expect(root.locator('textarea').last()).toHaveValue('café +/?#');
  await root.locator('textarea').first().fill('%ZZ');
  await expect(root.getByText('Malformed percent-encoding.')).toBeVisible();
});

test('url-encoder handles malformed escapes in a URL path', async ({ page }) => {
  await openTool(page, 'url-encoder');
  const root = page.locator('.tool-root');
  await root.locator('textarea').first().fill('https://example.com/%ZZ');
  await expect(root.locator('textarea').last()).toHaveValue('https%3A%2F%2Fexample.com%2F%25ZZ');
  await expect(root.locator('dd').filter({ hasText: /^\/%ZZ$/ })).toBeVisible();

  await root.locator('textarea').first().fill('https://example.com/caf%C3%A9');
  await expect(root.locator('dd').filter({ hasText: /^\/café$/ })).toBeVisible();
});

test('url-encoder reads + as a space only when asked', async ({ page }) => {
  await openTool(page, 'url-encoder');
  const root = page.locator('.tool-root');
  await root.getByText('Decode', { exact: true }).click();
  await root.locator('textarea').first().fill('tel:+49%20123');
  await expect(root.locator('textarea').last()).toHaveValue('tel: 49 123');
  await root.getByLabel('Read + as a space').uncheck();
  await expect(root.locator('textarea').last()).toHaveValue('tel:+49 123');
});
