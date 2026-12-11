// Photo Editor (TOOL-122). Rendering runs on WebGL 2 (software in CI), so these check real output
// pixels: brighter after exposure, grey after the black-and-white look, inverted by a LUT.
import AxeBuilder from '@axe-core/playwright';
import { readFileSync } from 'node:fs';
import type { Page } from '@playwright/test';
import { test, expect, openTool, settleToolTransitions, download, unzip, imageSize, FIXTURES } from './helpers';
import { LOOKS, NEUTRAL, changed, parseCube, withLook } from '../src/lib/photo-edit';
import { copyExif, inspect } from '../src/lib/metadata';

const INVERT = 'TITLE "invert"\nLUT_3D_SIZE 2\n' + [0, 1].flatMap((b) => [0, 1].flatMap((g) => [0, 1].map((r) => `${1 - r} ${1 - g} ${1 - b}`))).join('\n') + '\n';

/** Mean red, green and blue of an image file, decoded by the browser. */
async function stats(page: Page, path: string) {
  const bytes = [...readFileSync(path)];
  return page.evaluate(async (b) => {
    const bmp = await createImageBitmap(new Blob([new Uint8Array(b)]));
    const c = document.createElement('canvas');
    c.width = 200; c.height = Math.max(1, Math.round((200 * bmp.height) / bmp.width));
    const g = c.getContext('2d')!; g.drawImage(bmp, 0, 0, c.width, c.height);
    const d = g.getImageData(0, 0, c.width, c.height).data;
    let r = 0, gr = 0, bl = 0, spread = 0;
    for (let i = 0; i < d.length; i += 4) { r += d[i]; gr += d[i + 1]; bl += d[i + 2]; spread += Math.max(d[i], d[i + 1], d[i + 2]) - Math.min(d[i], d[i + 1], d[i + 2]); }
    const n = d.length / 4;
    return { r: r / n, g: gr / n, b: bl / n, mean: (r + gr + bl) / 3 / n, spread: spread / n, w: bmp.width, h: bmp.height };
  }, bytes);
}

async function open(page: Page, files: string[] | { name: string; mimeType: string; buffer: Buffer }[]) {
  await openTool(page, 'photo-editor');
  await page.locator('.dropzone input[type=file]').first().setInputFiles(files as string[]);
  await expect(page.getByTestId('pe-view')).toBeVisible();
  await expect(page.getByTestId('pe-speed')).toBeVisible({ timeout: 20_000 });
}
const save = (page: Page) => download(page, () => page.getByRole('button', { name: 'Download photo' }).click());

test('sliders and looks change the saved photo; compare shows the original', async ({ page }) => {
  await open(page, [FIXTURES + 'landscape.jpg']);
  const before = await stats(page, (await save(page)).path);
  const orig = await stats(page, FIXTURES + 'landscape.jpg');
  expect(Math.abs(before.mean - orig.mean)).toBeLessThan(3); // no edits: same picture

  await page.getByLabel('Exposure').fill('60');
  await expect(page.locator('output[for=pe-exposure]')).toHaveText('+60');
  const brighter = await stats(page, (await save(page)).path);
  expect(brighter.mean).toBeGreaterThan(before.mean + 20);

  await page.getByRole('button', { name: 'Black & white' }).click();
  await expect(page.getByRole('button', { name: 'Black & white' })).toHaveAttribute('aria-pressed', 'true');
  expect((await stats(page, (await save(page)).path)).spread).toBeLessThan(3);

  await page.getByRole('button', { name: 'Warm' }).click();
  const warm = await stats(page, (await save(page)).path);
  expect(warm.r - warm.b).toBeGreaterThan(before.r - before.b + 10);

  // Hold to compare, by keyboard.
  const hold = page.getByRole('button', { name: 'Hold to compare' });
  await hold.focus();
  await page.keyboard.down('Space');
  await expect(page.getByTestId('pe-view')).toHaveAttribute('aria-label', 'The original photo');
  await page.keyboard.up('Space');
  await expect(page.getByTestId('pe-view')).toHaveAttribute('aria-label', 'The edited photo');
  await expect(page.getByRole('img', { name: 'Histogram of the edited photo' })).toBeVisible();
});

test('saved looks persist, and a .cube LUT grades the colors', async ({ page }) => {
  await open(page, [FIXTURES + 'landscape.jpg']);
  await page.getByLabel('Contrast').fill('40');
  await page.getByLabel('Save these settings as a look').fill('Punchy');
  await page.getByRole('button', { name: 'Save look' }).click();
  await page.reload();
  await page.locator('.dropzone input[type=file]').first().setInputFiles(FIXTURES + 'landscape.jpg');
  await page.getByRole('button', { name: 'Punchy' }).click();
  await expect(page.locator('output[for=pe-contrast]')).toHaveText('+40');
  await page.getByRole('button', { name: 'Delete “Punchy”' }).click();
  await expect(page.getByRole('button', { name: 'Punchy' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Original', exact: true }).click();

  const plain = await stats(page, (await save(page)).path);
  await page.locator('.pe-file input').setInputFiles({ name: 'invert.cube', mimeType: 'text/plain', buffer: Buffer.from(INVERT) });
  await expect(page.getByText('Color grading: invert (2³)')).toBeVisible();
  const inv = await stats(page, (await save(page)).path);
  expect(inv.mean).toBeCloseTo(255 - plain.mean, -1);
  await page.getByLabel(/LUT strength/).fill('50');
  const half = await stats(page, (await save(page)).path);
  expect(Math.abs(half.mean - 127.5)).toBeLessThan(12);

  await page.locator('.pe-file input').setInputFiles({ name: 'bad.cube', mimeType: 'text/plain', buffer: Buffer.from('LUT_1D_SIZE 4\n0 0 0\n') });
  await expect(page.getByText('This is a 1D LUT. Choose a 3D .cube file.')).toBeVisible();
});

test('formats, quality and camera info', async ({ page }) => {
  await open(page, [FIXTURES + 'gps.jpg']);
  // Removed by default.
  let d = await save(page);
  let meta = inspect(readFileSync(d.path).buffer as ArrayBuffer);
  expect(meta.gps).toBeUndefined();
  expect(meta.fields.find(([k]) => k === 'Camera make')).toBeUndefined();
  // Kept on request, upright, with no stale thumbnail.
  await page.getByLabel('Keep camera info (EXIF) in JPEG files').check();
  d = await save(page);
  meta = inspect(readFileSync(d.path).buffer as ArrayBuffer);
  expect(meta.fields.find(([k]) => k === 'Camera make')?.[1]).toBe('TestCam');
  expect(meta.gps).toBeTruthy();
  expect(meta.orientation).toBe(1);
  const s = await stats(page, d.path);
  const src = await stats(page, FIXTURES + 'gps.jpg');
  expect([s.w, s.h]).toEqual([src.w, src.h]); // drawn upright, saved upright

  for (const [label, type] of [['PNG', 'png'], ['WebP', 'webp']] as const) {
    await page.getByRole('radio', { name: label, exact: true }).click();
    d = await save(page);
    expect(d.name).toMatch(new RegExp(`edited\\.${type}$`));
    expect(imageSize(new Uint8Array(readFileSync(d.path))).type.toLowerCase()).toContain(type);
  }
  await page.getByRole('radio', { name: 'AVIF' }).click();
  d = await download(page, () => page.getByRole('button', { name: 'Download photo' }).click());
  const avif = readFileSync(d.path);
  expect(d.name).toMatch(/edited\.avif$/);
  expect(avif.subarray(4, 12).toString('latin1')).toMatch(/^ftypavi[fs]/);
  expect((await stats(page, d.path)).w).toBe(src.w);
});

test('crop & rotate mode, shared with Crop & Rotate', async ({ page }) => {
  await open(page, [FIXTURES + 'landscape.jpg']);
  const src = await stats(page, FIXTURES + 'landscape.jpg');
  await page.getByRole('radio', { name: 'Crop & rotate' }).click();
  await page.getByRole('radio', { name: '1:1' }).click();
  await page.getByRole('button', { name: 'Rotate right' }).click();
  await page.getByRole('button', { name: 'Done' }).click();
  await expect(page.getByTestId('pe-speed')).toBeVisible();
  const out = await stats(page, (await save(page)).path);
  const side = Math.min(src.w, src.h);
  expect([out.w, out.h]).toEqual([side, side]);
});

test('apply the same edits to 20 photos as a ZIP', async ({ page }) => {
  test.setTimeout(120_000);
  const jpg = readFileSync(FIXTURES + 'landscape.jpg');
  const files = Array.from({ length: 20 }, (_, i) => ({ name: `photo-${i + 1}.jpg`, mimeType: 'image/jpeg', buffer: jpg }));
  await open(page, files);
  await expect(page.getByRole('group', { name: 'Photos' }).getByRole('button')).toHaveCount(20);
  await page.getByRole('button', { name: 'Noir' }).click();
  const d = await download(page, () => page.getByRole('button', { name: 'Apply to all 20 photos (ZIP)' }).click());
  const entries = unzip(d.path);
  expect(Object.keys(entries)).toHaveLength(20);
  expect(Object.keys(entries)).toContain('photo-20.edited.jpg');
  await expect(page.getByTestId('pe-saved')).toContainText('Saved 20 photos');
});

test('a 24 MP photo saves within the canvas limit', async ({ page }) => {
  test.setTimeout(120_000);
  await openTool(page, 'photo-editor');
  const big = await page.evaluate(async () => {
    const c = document.createElement('canvas'); c.width = 6000; c.height = 4000;
    const g = c.getContext('2d')!;
    const grad = g.createLinearGradient(0, 0, 6000, 4000); grad.addColorStop(0, '#234'); grad.addColorStop(1, '#fc8');
    g.fillStyle = grad; g.fillRect(0, 0, 6000, 4000);
    const b = await new Promise<Blob>((r) => c.toBlob((x) => r(x!), 'image/jpeg', 0.8));
    return [...new Uint8Array(await b.arrayBuffer())];
  });
  await page.locator('.dropzone input[type=file]').first().setInputFiles({ name: 'big.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(big) });
  await expect(page.getByTestId('pe-speed')).toBeVisible({ timeout: 30_000 });
  await page.getByLabel('Clarity').fill('50');
  const d = await save(page);
  const s = await stats(page, d.path);
  expect(s.w * s.h).toBeLessThanOrEqual(16_000_000);
  expect(s.w / s.h).toBeCloseTo(1.5, 2);
  await expect(page.getByTestId('pe-saved')).toContainText('Scaled to about 16 megapixels');
});

test('looks, presets and .cube parsing', () => {
  expect(LOOKS).toHaveLength(12);
  expect(new Set(LOOKS.map((l) => l.name)).size).toBe(12);
  for (const l of LOOKS) for (const v of Object.values(withLook(l))) expect(Math.abs(v)).toBeLessThanOrEqual(100);
  expect(changed({ ...NEUTRAL, contrast: 10 })).toEqual({ contrast: 10 });
  const lut = parseCube('# comment\nTITLE "x"\nLUT_3D_SIZE 2\nDOMAIN_MIN 0 0 0\nDOMAIN_MAX 2 2 2\n' + INVERT.split('\n').slice(2).map((l) => l.replace(/1/g, '2')).join('\n'));
  expect(lut.size).toBe(2);
  expect([...lut.data.slice(0, 4)]).toEqual([1, 1, 1, 1]);
  expect(() => parseCube('LUT_3D_SIZE 3\n0 0 0\n')).toThrow(/27 entries but has 1/);
  expect(() => parseCube('hello')).toThrow(/LUT_3D_SIZE/);
});

test('copyExif leaves non-JPEG output alone', () => {
  const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10]);
  expect(copyExif(readFileSync(FIXTURES + 'gps.jpg').buffer as ArrayBuffer, png)).toBe(png);
});

for (const scheme of ['light', 'dark'] as const) {
  test(`accessibility (${scheme})`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await open(page, [FIXTURES + 'landscape.jpg', FIXTURES + 'portrait.webp']);
    await page.evaluate((s) => { document.documentElement.dataset.scheme = s; }, scheme);
    await settleToolTransitions(page);
    const v = await new AxeBuilder({ page }).include('.tool-root').withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
    expect(v.violations.map((x) => `${x.id}: ${x.nodes[0]?.target}`)).toEqual([]);
    await page.getByRole('radio', { name: 'Crop & rotate' }).click();
    await settleToolTransitions(page);
    const v2 = await new AxeBuilder({ page }).include('.tool-root').withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
    expect(v2.violations.map((x) => `${x.id}: ${x.nodes[0]?.target}`)).toEqual([]);
  });
}
