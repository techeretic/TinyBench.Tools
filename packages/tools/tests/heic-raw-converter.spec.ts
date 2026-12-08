// HEIC & RAW Converter (TOOL-129).
import AxeBuilder from '@axe-core/playwright';
import { readFile } from 'node:fs/promises';
import type { Page } from '@playwright/test';
import { unzipSync } from 'fflate';
import { test, expect, openTool } from './helpers';
import { fromCamera, readTiff, toRational, writeTiff, type Exif } from '../src/lib/photo-exif';
import { kindOf } from '../src/lib/photo-kind';

const HEIC = new URL('./assets/phone-rotated.heic', import.meta.url).pathname;
const drop = (page: Page, files: Parameters<ReturnType<Page['locator']>['setInputFiles']>[0]) => page.locator('.dropzone input[type=file]').setInputFiles(files);

/**
 * A tiny camera RAW: a 64 × 48 DNG with a Bayer (RGGB) sensor, uncompressed 16-bit, left half
 * lit only through the red filters and right half only through the blue ones. Made here so the
 * test needs no multi-megabyte camera file.
 */
function dng(): Buffer {
  const W = 64, H = 48;
  const entries: [number, number, number[] | string][] = [];
  const pix = Buffer.alloc(W * H * 2);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const red = y % 2 === 0 && x % 2 === 0, blue = y % 2 === 1 && x % 2 === 1;
    const v = x < W / 2 ? (red ? 50_000 : 3_000) : (blue ? 50_000 : 3_000);
    pix.writeUInt16LE(v, (y * W + x) * 2);
  }
  // [tag, type, values]: type 1 BYTE, 2 ASCII, 3 SHORT, 4 LONG, 5 RATIONAL, 10 SRATIONAL
  entries.push([254, 4, [0]], [256, 4, [W]], [257, 4, [H]], [258, 3, [16]], [259, 3, [1]], [262, 3, [32803]],
    [271, 2, 'TestCam'], [272, 2, 'Model 1'], [273, 4, [0]], [274, 3, [1]], [277, 3, [1]], [278, 4, [H]], [279, 4, [pix.length]],
    [284, 3, [1]], [306, 2, '2025:03:04 05:06:07'], [33421, 3, [2, 2]], [33422, 1, [0, 1, 1, 2]], [50706, 1, [1, 4, 0, 0]],
    [50708, 2, 'TestCam Model 1'], [50714, 4, [0]], [50717, 4, [65535]],
    [50721, 10, [1, 1, 0, 1, 0, 1, 0, 1, 1, 1, 0, 1, 0, 1, 0, 1, 1, 1]], [50728, 5, [1, 1, 1, 1, 1, 1]], [50778, 3, [21]]);
  entries.sort((a, b) => a[0] - b[0]);
  const SIZE: Record<number, number> = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 4, 10: 4 };
  const ifdLen = 2 + entries.length * 12 + 4;
  let extra = 8 + ifdLen;
  const blobs: Buffer[] = [];
  const ifd = Buffer.alloc(ifdLen);
  ifd.writeUInt16LE(entries.length, 0);
  const pixAt = () => extra;
  entries.forEach(([tag, type, vals], i) => {
    const data = typeof vals === 'string' ? Buffer.from(vals + '\0', 'latin1') : Buffer.alloc(vals.length * SIZE[type]);
    if (typeof vals !== 'string') vals.forEach((v, k) => { if (type === 1) data.writeUInt8(v, k); else if (type === 3) data.writeUInt16LE(v, k * 2); else if (type === 10) data.writeInt32LE(v, k * 4); else data.writeUInt32LE(v, k * 4); });
    const count = typeof vals === 'string' ? data.length : type === 5 || type === 10 ? vals.length / 2 : vals.length;
    const o = 2 + i * 12;
    ifd.writeUInt16LE(tag, o); ifd.writeUInt16LE(type, o + 2); ifd.writeUInt32LE(count, o + 4);
    if (data.length <= 4) data.copy(ifd, o + 8);
    else { ifd.writeUInt32LE(extra, o + 8); blobs.push(data); extra += data.length + (data.length & 1); if (data.length & 1) blobs.push(Buffer.alloc(1)); }
  });
  const stripAt = pixAt();
  const stripEntry = entries.findIndex((e) => e[0] === 273);
  ifd.writeUInt32LE(stripAt, 2 + stripEntry * 12 + 8);
  const head = Buffer.from([0x49, 0x49, 42, 0, 8, 0, 0, 0]);
  return Buffer.concat([head, ifd, ...blobs, pix]);
}

/** The EXIF block of a JPEG file, read with the tool's own reader. */
function jpegExif(b: Uint8Array): Exif | null {
  for (let o = 2; o + 4 < b.length && b[o] === 0xff;) {
    const len = (b[o + 2] << 8) | b[o + 3];
    if (b[o + 1] === 0xe1 && String.fromCharCode(...b.subarray(o + 4, o + 8)) === 'Exif') return readTiff(b.slice(o + 10, o + 2 + len));
    o += 2 + len;
  }
  return null;
}
const text = (x: Exif | null, tag: number) => {
  const e = x && [...x.ifd0, ...x.exif].find((v) => v.tag === tag);
  return e ? Buffer.from(e.bytes).toString('latin1').replace(/\0+$/, '') : undefined;
};

/** Size and the colour at two points (fractions of width and height) of an encoded picture. */
async function look(page: Page, bytes: Uint8Array, type: string, points: [number, number][]) {
  return page.evaluate(async ([b64, type, points]) => {
    const bmp = await createImageBitmap(new Blob([Uint8Array.from(atob(b64 as string), (c) => c.charCodeAt(0))], { type: type as string }));
    const c = new OffscreenCanvas(bmp.width, bmp.height), x = c.getContext('2d')!;
    x.drawImage(bmp, 0, 0);
    return { w: bmp.width, h: bmp.height, at: (points as [number, number][]).map(([fx, fy]) => Array.from(x.getImageData(Math.floor(fx * bmp.width), Math.floor(fy * bmp.height), 1, 1).data.slice(0, 3))) };
  }, [Buffer.from(bytes).toString('base64'), type, points] as const);
}

test('which files go to the converter', () => {
  expect(kindOf({ name: 'IMG_0001.HEIC', type: '' })).toBe('heic');
  expect(kindOf({ name: 'x.heif', type: '' })).toBe('heic');
  expect(kindOf({ name: 'a', type: 'image/heic' })).toBe('heic');
  for (const ext of ['CR3', 'cr2', 'NEF', 'arw', 'raf', 'rw2', 'orf', 'pef', 'dng']) expect(kindOf({ name: `p.${ext}`, type: '' })).toBe('raw');
  expect(kindOf({ name: 'p.jpg', type: 'image/jpeg' })).toBe('other');
});

test('EXIF written from camera data reads back, and the location can be left out', () => {
  expect(toRational(1 / 250)).toEqual([1, 250]);
  expect(toRational(5.6, 10)).toEqual([28, 5]);
  const x = fromCamera({ make: 'Cam', model: 'One', iso: 400, exposure: 1 / 60, fNumber: 2.8, taken: { y: 2024, mo: 1, d: 2, h: 3, mi: 4, s: 5 }, gps: { lat: [1, 2, 3], latRef: 'N', lon: [4, 5, 6], lonRef: 'E' } });
  const back = readTiff(writeTiff(x, { dropGps: false }))!;
  expect(text(back, 0x010f)).toBe('Cam');
  expect(text(back, 0x9003)).toBe('2024:01:02 03:04:05');
  expect(back.gps.length).toBeGreaterThan(3);
  expect(readTiff(writeTiff(x, { dropGps: true }))!.gps).toHaveLength(0);
});

test('HEIC to JPEG: upright, right colours, EXIF kept; "Remove location" drops only the GPS', async ({ page }) => {
  await openTool(page, 'heic-raw-converter');
  await drop(page, HEIC);
  let [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Convert and download' }).click()]);
  expect(dl.suggestedFilename()).toBe('phone-rotated.jpg');
  let b = new Uint8Array(await readFile((await dl.path())!));
  // Stored turned on its side (orientation 6): red left becomes red on top.
  const l = await look(page, b, 'image/jpeg', [[0.5, 0.2], [0.5, 0.8]]);
  expect([l.w, l.h]).toEqual([300, 400]);
  expect(l.at[0][0]).toBeGreaterThan(180); expect(l.at[0][2]).toBeLessThan(90);
  expect(l.at[1][2]).toBeGreaterThan(180); expect(l.at[1][0]).toBeLessThan(90);
  let x = jpegExif(b);
  expect(text(x, 0x010f)).toBe('TestMaker');
  expect(text(x, 0x0110)).toBe('Phone 12');
  expect(x!.gps.some((e) => e.tag === 2)).toBe(true);
  await expect(page.getByTestId('hr-list')).toContainText('EXIF kept (with location)');

  await page.getByRole('checkbox', { name: 'Remove location' }).check();
  [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Convert and download' }).click()]);
  b = new Uint8Array(await readFile((await dl.path())!));
  x = jpegExif(b);
  expect(text(x, 0x010f)).toBe('TestMaker');
  expect(x!.gps).toHaveLength(0);
  await expect(page.getByTestId('hr-list')).toContainText('EXIF kept, location removed');
});

test('HEIC to PNG and WebP keep the EXIF in the format’s own place; AVIF says it can’t', async ({ page }) => {
  await openTool(page, 'heic-raw-converter');
  await drop(page, HEIC);
  for (const [label, type, mark] of [['PNG', 'image/png', 'eXIf'], ['WebP', 'image/webp', 'EXIF']] as const) {
    await page.getByRole('radio', { name: label, exact: true }).click();
    const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Convert and download' }).click()]);
    const b = Buffer.from(await readFile((await dl.path())!));
    expect(b.includes(Buffer.from(mark, 'latin1'))).toBe(true);
    expect(b.includes(Buffer.from('TestMaker', 'latin1'))).toBe(true);
    const l = await look(page, b, type, [[0.5, 0.2]]);
    expect([l.w, l.h]).toEqual([300, 400]);
  }
  await page.getByRole('radio', { name: 'AVIF', exact: true }).click();
  await expect(page.getByText('AVIF files are saved without EXIF.')).toBeVisible();
});

test('a camera RAW (DNG) is developed with the right colours, and its camera data becomes EXIF', async ({ page }) => {
  await openTool(page, 'heic-raw-converter');
  await drop(page, { name: 'sensor.dng', mimeType: 'image/x-adobe-dng', buffer: dng() });
  await expect(page.getByRole('group', { name: 'RAW development' })).toBeVisible();
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Convert and download' }).click()]);
  expect(dl.suggestedFilename()).toBe('sensor.jpg');
  const b = new Uint8Array(await readFile((await dl.path())!));
  const l = await look(page, b, 'image/jpeg', [[0.25, 0.5], [0.75, 0.5]]);
  expect(l.w).toBeGreaterThanOrEqual(60);
  expect(l.at[0][0]).toBeGreaterThan(l.at[0][2] + 40); // left: red
  expect(l.at[1][2]).toBeGreaterThan(l.at[1][0] + 40); // right: blue
  const x = jpegExif(b);
  expect(text(x, 0x010f)).toBe('TestCam');
  expect(text(x, 0x0110)).toBe('Model 1');
  await expect(page.getByTestId('hr-list')).toContainText('TestCam Model 1');
});

test('a batch downloads as one ZIP, with clashing names kept apart; other files are turned away', async ({ page }) => {
  await openTool(page, 'heic-raw-converter');
  const heic = await readFile(HEIC);
  await drop(page, [
    { name: 'a.heic', mimeType: 'image/heic', buffer: heic },
    { name: 'a.HEIF', mimeType: 'image/heif', buffer: heic },
    { name: 'b.dng', mimeType: 'image/x-adobe-dng', buffer: dng() },
    { name: 'note.jpg', mimeType: 'image/jpeg', buffer: Buffer.from([0xff, 0xd8, 0xff, 0xd9]) },
  ]);
  await expect(page.getByText('note.jpg isn’t a HEIC or RAW file. For JPEG, PNG and WebP, use Image Converter.')).toBeVisible();
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Convert all 3 (ZIP)' }).click()]);
  expect(dl.suggestedFilename()).toBe('converted-photos.zip');
  const files = unzipSync(new Uint8Array(await readFile((await dl.path())!)));
  expect(Object.keys(files).sort()).toEqual(['a (2).jpg', 'a.jpg', 'b.jpg']);
  await expect(page.getByTestId('hr-summary')).toContainText('Converted 3 of 3 photos');
});

test('Image Converter hands HEIC files it can’t read to this tool', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'Chromium can’t decode HEIC itself');
  await openTool(page, 'image-converter');
  await drop(page, HEIC);
  await expect(page.getByTestId('ic-elsewhere')).toContainText('phone-rotated.heic is a phone HEIC or camera RAW photo');
  await page.getByRole('button', { name: 'Open in HEIC & RAW Converter' }).click();
  await expect(page.getByTestId('hr-list')).toContainText('phone-rotated.heic');
});

for (const scheme of ['light', 'dark'] as const) {
  test(`accessibility (${scheme})`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await openTool(page, 'heic-raw-converter');
    await drop(page, [{ name: 'p.heic', mimeType: 'image/heic', buffer: await readFile(HEIC) }, { name: 's.dng', mimeType: 'image/x-adobe-dng', buffer: dng() }]);
    await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Convert all 2 (ZIP)' }).click()]);
    await expect(page.getByTestId('hr-summary')).toBeVisible();
    await page.waitForTimeout(400);
    const r = await new AxeBuilder({ page }).include('.tool-root').withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
    expect(r.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(', ')}`)).toEqual([]);
  });
}
