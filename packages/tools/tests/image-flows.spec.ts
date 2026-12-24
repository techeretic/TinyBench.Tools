import { readFileSync } from 'node:fs';
import { test, expect, openFlow, FIXTURES, download, imageSize, jpegMarkers, unzip } from './helpers';
import { imageExif } from '../src/lib/photo-denoise';
import { hasGps, readTiff, writeTiff } from '../src/lib/photo-exif';
import { decodeShare, encodeShare, openRecipe, outputName, parseRecipe, starters } from '../src/lib/flow';

const hasExif = (b: Uint8Array) => Buffer.from(b).includes('Exif\0\0', 0, 'latin1');
const gpsIn = (b: Uint8Array) => { const t = imageExif(b); return hasGps(t ? readTiff(t) : null); };

test('recipes: checking, share links and names', () => {
  const r = parseRecipe({
    v: 1, name: '  ', output: { pattern: '{name}-{n}' },
    steps: [{ kind: 'resize', options: { w: '99999', h: -4 } }, { kind: 'future-step' }, { kind: 'compress', options: { quality: 3 } }],
  });
  expect(r.name).toBe('Untitled flow');
  expect(r.steps.map((s) => s.kind)).toEqual(['resize', 'compress']);
  expect(r.steps[0].options).toEqual({ w: 20000, h: 0 });
  expect(r.steps[1].options).toEqual({ quality: 10 });
  expect(() => parseRecipe({ v: 2, steps: [] })).toThrow(/newer version/);
  expect(() => parseRecipe('nope')).toThrow(/not an Image Flows recipe/);

  const back = decodeShare('#' + encodeShare(starters()[0]))!;
  expect(back.name).toBe('Web-ready photos');
  expect(back.steps.map((s) => s.kind)).toEqual(starters()[0].steps.map((s) => s.kind));
  expect(decodeShare('#other=1')).toBeNull();
  expect(() => decodeShare('#r=%%%')).not.toThrow(); // not base64url: no recipe in it
  expect(() => decodeShare('#r=bm90IGpzb24')).toThrow(/damaged/);

  expect(outputName('{name}-{n}', 'IMG 1.JPG', 3, 'image/webp')).toBe('IMG 1-3.webp');
  expect(outputName('a/b:{name}', 'x.png', 1, 'image/jpeg')).toBe('a-b-x.jpg');
  expect(outputName('{name}-{n}', 'cost $& {n}.png', 2, 'image/png')).toBe('cost $& {n}-2.png'); // a name is only text
});

test('runs the web-ready starter on a batch and downloads a ZIP', async ({ page }) => {
  await openFlow(page, 'image-flows');
  await expect(page.getByLabel('Flow name')).toHaveValue('Web-ready photos');
  await page.locator('input[type=file][accept="image/*"]').setInputFiles([FIXTURES + 'gps.jpg', FIXTURES + 'landscape.jpg', FIXTURES + 'blocks.png']);
  // Make the resize step small enough to check.
  await page.getByLabel('Max width (px, 0 = any)').fill('800');
  await page.getByRole('button', { name: 'Run on 3 photos' }).click();
  await expect(page.getByText('3 of 3 finished')).toBeVisible();
  await expect(page.getByRole('status')).toHaveText('Done: 3 of 3 photos.');
  const zip = await download(page, () => page.getByRole('button', { name: 'Download all (ZIP)' }).click());
  expect(zip.name).toBe('web-ready-photos.zip');
  const files = unzip(zip.path);
  expect(Object.keys(files).sort()).toEqual(['blocks-web.webp', 'gps-web.webp', 'landscape-web.webp']);
  for (const bytes of Object.values(files)) {
    const size = imageSize(bytes);
    expect(size.type).toBe('webp');
    expect(size.w).toBeLessThanOrEqual(800);
    expect(hasExif(bytes)).toBe(false);
  }
  expect(imageSize(files['gps-web.webp']).w).toBe(800);
});

test('keeps camera details unless a step removes them, and only the location when asked', async ({ page }) => {
  const keep = { v: 1, name: 'Keep', output: { pattern: '{name}-out' }, steps: [{ kind: 'resize', options: { w: 400, h: 0 } }] };
  const loc = { ...keep, name: 'No location', steps: [...keep.steps, { kind: 'strip', options: { what: 'location' } }] };
  for (const [recipe, gps] of [[keep, true], [loc, false]] as const) {
    await page.goto('/flows/image-flows/#' + encodeShare(parseRecipe(recipe)), { waitUntil: 'networkidle' });
    await page.waitForFunction(() => !document.querySelector('.tool-loading'));
    await expect(page.getByLabel('Flow name')).toHaveValue(recipe.name);
    await page.locator('input[type=file][accept="image/*"]').setInputFiles(FIXTURES + 'gps.jpg');
    await page.getByRole('button', { name: 'Run on 1 photo' }).click();
    const out = await download(page, () => page.getByRole('button', { name: 'Download', exact: true }).click());
    expect(out.name).toBe('gps-out.jpg');
    const bytes = new Uint8Array(readFileSync(out.path));
    expect(imageSize(bytes).w).toBe(400);
    expect(jpegMarkers(bytes)).toContain(0xe1);
    expect(gpsIn(bytes)).toBe(gps);
    await page.getByRole('button', { name: 'Clear photos' }).click();
  }
});

test('builds a flow by keyboard, saves it, and exports it', async ({ page }) => {
  await openFlow(page, 'image-flows');
  await page.getByLabel('Add a step').selectOption({ label: 'Add watermark' });
  await page.getByRole('button', { name: 'Add step' }).click();
  await expect(page.getByRole('status')).toHaveText('Add watermark added as step 5.');
  await page.getByRole('button', { name: 'Move Add watermark up' }).click();
  await expect(page.getByRole('status')).toHaveText('Add watermark moved to step 4 of 5.');
  await page.getByRole('button', { name: 'Remove Remove photo details' }).click();
  await page.getByLabel('Flow name').fill('My flow');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('status')).toHaveText('Saved “My flow” on this device.');

  await page.reload({ waitUntil: 'networkidle' });
  await page.getByLabel('Load a flow').selectOption({ label: 'My flow' });
  await expect(page.getByLabel('Flow name')).toHaveValue('My flow');
  const json = await download(page, () => page.getByRole('button', { name: 'Export JSON' }).click());
  const saved = JSON.parse(readFileSync(json.path, 'utf8'));
  expect(saved.steps.map((s: { kind: string }) => s.kind)).toEqual(['resize', 'convert', 'watermark', 'compress']);

  await page.getByLabel('Import a flow (JSON)').setInputFiles({ name: 'bad.json', mimeType: 'application/json', buffer: Buffer.from('{"oops":1}') });
  await expect(page.getByText('This is not an Image Flows recipe.')).toBeVisible();
});

test('keeps going past a broken file', async ({ page }) => {
  await openFlow(page, 'image-flows');
  await page.locator('input[type=file][accept="image/*"]').setInputFiles([
    { name: 'broken.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('not an image') },
    { name: 'landscape.jpg', mimeType: 'image/jpeg', buffer: readFileSync(FIXTURES + 'landscape.jpg') },
  ]);
  await page.getByRole('button', { name: 'Run on 2 photos' }).click();
  await expect(page.getByRole('status')).toHaveText('Done: 1 of 2 photos, 1 failed.');
  await expect(page.getByText('can’t open this file as an image')).toBeVisible();
});

test('while a flow runs, nothing changes under it, and photos that are added wait', async ({ page }) => {
  await openFlow(page, 'image-flows');
  const photo = { mimeType: 'image/jpeg', buffer: readFileSync(FIXTURES + 'landscape.jpg') };
  const input = page.locator('input[type=file][accept="image/*"]');
  await input.setInputFiles(Array.from({ length: 24 }, (_, i) => ({ name: `p${i}.jpg`, ...photo })));
  await page.getByRole('button', { name: 'Run on 24 photos' }).click();
  await expect(page.getByRole('button', { name: 'Remove Resize' })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Move Resize up' })).toBeDisabled();
  await expect(page.getByLabel('Flow name')).toBeDisabled();
  await expect(page.getByLabel('Output file names')).toBeDisabled();
  await expect.poll(() => page.locator('#flow-progress').evaluate((p: HTMLProgressElement) => p.value)).toBeGreaterThan(1);
  await input.setInputFiles({ name: 'late.jpg', ...photo });
  await expect(page.getByRole('status')).toHaveText('Done: 24 of 24 photos.', { timeout: 30_000 });
  await expect(page.getByText('24 of 25 finished')).toBeVisible();
  await expect(page.getByRole('row', { name: /late\.jpg/ })).toContainText('Waiting');
  const zip = await download(page, () => page.getByRole('button', { name: 'Download all (ZIP)' }).click());
  expect(Object.keys(unzip(zip.path))).toHaveLength(24);
});

test('sizes are read as they are typed, and a watermark without a text says so', async ({ page }) => {
  await openFlow(page, 'image-flows');
  const width = page.getByLabel('Max width (px, 0 = any)');
  for (const bad of ['12.5', '-3', '20001']) {
    await width.fill(bad);
    await expect(width).toHaveAttribute('aria-invalid', 'true');
  }
  await width.blur();
  await expect(width).toHaveValue('2048');
  await page.getByLabel('Load a flow').selectOption({ label: 'Share without location' });
  await expect(page.getByText('this step does nothing')).toHaveCount(0);
  await page.getByLabel('Watermark text').fill(' ');
  await expect(page.getByText('Without a text, this step does nothing.')).toBeVisible();
});

test('a browser that refuses to save says so, and an empty name gets one', async ({ page }) => {
  await openFlow(page, 'image-flows');
  await page.getByLabel('Flow name').fill('');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('status')).toHaveText('Saved “Untitled flow” on this device.');
  await expect(page.getByRole('button', { name: 'Delete saved' })).toBeVisible();
  await page.evaluate(() => { Storage.prototype.setItem = () => { throw new DOMException('full', 'QuotaExceededError'); }; });
  await page.getByLabel('Flow name').fill('Other');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.locator('.error')).toContainText('can’t be saved here');
});

const RESIZE = { v: 1, name: 'Only resize', output: { pattern: '{name}-out' }, steps: [{ kind: 'resize', options: { w: 400, h: 0 } }] };
const STRIP = { ...RESIZE, name: 'Remove details', steps: [...RESIZE.steps, { kind: 'strip', options: { what: 'all' } }] };

for (const how of ['link', 'file'] as const) {
  test(`a flow loaded from a ${how} doesn’t offer the results of the one before it`, async ({ page }) => {
    await openFlow(page, 'image-flows', '#' + encodeShare(parseRecipe(RESIZE)));
    await page.locator('input[type=file][accept="image/*"]').setInputFiles(FIXTURES + 'gps.jpg');
    await page.getByRole('button', { name: 'Run on 1 photo' }).click();
    await expect(page.getByRole('button', { name: 'Download', exact: true })).toBeVisible();
    if (how === 'link') await page.evaluate((h) => { location.hash = h; }, encodeShare(parseRecipe(STRIP)));
    else await page.getByLabel('Import a flow (JSON)').setInputFiles({ name: 'f.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(STRIP)) });
    await expect(page.getByLabel('Flow name')).toHaveValue('Remove details');
    await expect(page.getByText('Photo details (camera, date, location) are removed.')).toBeVisible();
    await expect(page.getByRole('button', { name: /^Download/ })).toHaveCount(0);
    await page.getByRole('button', { name: 'Run on 1 photo' }).click();
    const out = await download(page, () => page.getByRole('button', { name: 'Download', exact: true }).click());
    expect(hasExif(new Uint8Array(readFileSync(out.path)))).toBe(false);
  });
}

test('a link opened during a run stops it, and nothing it made is offered', async ({ page }) => {
  await openFlow(page, 'image-flows', '#' + encodeShare(parseRecipe(RESIZE)));
  // Hold the photo open until the other flow is there.
  await page.evaluate(() => {
    const real = window.createImageBitmap.bind(window) as (...a: unknown[]) => Promise<ImageBitmap>;
    const w = window as unknown as { go: () => void; createImageBitmap: unknown };
    const gate = new Promise<void>((r) => { w.go = r; });
    w.createImageBitmap = async (...a: unknown[]) => { await gate; return real(...a); };
  });
  await page.locator('input[type=file][accept="image/*"]').setInputFiles(FIXTURES + 'gps.jpg');
  await page.getByRole('button', { name: 'Run on 1 photo' }).click();
  await expect(page.getByText('Working…')).toBeVisible();
  await page.evaluate((h) => { location.hash = h; }, encodeShare(parseRecipe(STRIP)));
  await expect(page.getByLabel('Flow name')).toHaveValue('Remove details');
  await page.evaluate(() => (window as unknown as { go: () => void }).go());
  await expect(page.getByRole('button', { name: 'Run on 1 photo' })).toBeEnabled();
  await page.waitForTimeout(1000); // time for the old run to finish, if it were still going
  await expect(page.getByRole('button', { name: /^Download/ })).toHaveCount(0);
  await expect(page.getByText('Waiting')).toBeVisible();
});

test('a link or file with a step that would be left out is refused', async ({ page }) => {
  const odd = { ...RESIZE, name: 'Odd', steps: [...RESIZE.steps, { kind: 'strip-everything' }] };
  expect(() => openRecipe(odd)).toThrow(/doesn’t know/);
  expect(() => openRecipe({ ...RESIZE, steps: Array(21).fill(RESIZE.steps[0]) })).toThrow(/more than 20 steps/);
  await openFlow(page, 'image-flows', '#r=' + Buffer.from(JSON.stringify(odd)).toString('base64url'));
  await expect(page.getByText(/has a step that this page doesn’t know, so it wasn’t loaded/)).toBeVisible();
  await expect(page.getByLabel('Flow name')).toHaveValue('Web-ready photos');
});

test('removing only the location also removes the blocks inside EXIF that can name a place', () => {
  const text = (tag: number, s: string) => ({ tag, type: 1, count: s.length, bytes: new TextEncoder().encode(s) });
  const exif = { le: true, ifd0: [text(0x010f, 'Maker'), text(0x02bc, '<exif:GPSLatitude>48,51N'), text(0x83bb, 'City: Paris'), text(0x8649, 'Paris too')], exif: [text(0x02bc, 'also Paris')], gps: [] };
  const latin = (b: Uint8Array) => Buffer.from(b).toString('latin1');
  const without = writeTiff(exif, { dropGps: true });
  expect(latin(without)).not.toMatch(/GPS|Paris/);
  expect(readTiff(without)!.ifd0.map((e) => e.tag)).toEqual([0x010f]);
  expect(latin(writeTiff(exif, { dropGps: false }))).toMatch(/GPSLatitude[\s\S]*Paris/);
});
