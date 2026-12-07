import { readFileSync } from 'node:fs';
import { test, expect, openTool, download, makeWebm } from './helpers';

/** Frame count, size and loop flag of a GIF, read from its blocks. */
function gifInfo(b: Buffer) {
  expect(b.toString('latin1', 0, 6)).toBe('GIF89a');
  const w = b.readUInt16LE(6), h = b.readUInt16LE(8);
  return { w, h, frames: b.toString('latin1').split('\x21\xf9\x04').length - 1, loops: b.includes(Buffer.from('NETSCAPE2.0')) };
}

/** The palette each frame uses: its local color table, else the global one. */
function framePalettes(b: Buffer): [number, number, number][][] {
  const out: [number, number, number][][] = [];
  const read = (at: number, n: number) => Array.from({ length: n }, (_, k) => [b[at + 3 * k], b[at + 3 * k + 1], b[at + 3 * k + 2]] as [number, number, number]);
  const gN = (b[10] & 0x80) ? 1 << ((b[10] & 7) + 1) : 0;
  const global = read(13, gN);
  let i = 13 + 3 * gN;
  while (i < b.length) {
    const tag = b[i];
    if (tag === 0x3b) break;
    if (tag === 0x21) { i += 2; while (b[i]) i += b[i] + 1; i++; continue; }
    if (tag !== 0x2c) throw new Error('bad gif block ' + tag);
    const packed = b[i + 9];
    i += 10;
    if (packed & 0x80) { const n = 1 << ((packed & 7) + 1); out.push(read(i, n)); i += 3 * n; } else out.push(global);
    i++; // LZW min code size
    while (b[i]) i += b[i] + 1;
    i++;
  }
  return out;
}

test('records a clip, picks a range and makes a looping GIF', async ({ page }) => {
  await openTool(page, 'video-to-gif');
  const webm = await makeWebm(page, 2);
  await page.setInputFiles('input[type=file]', { name: 'screen.webm', mimeType: 'video/webm', buffer: webm });
  await expect(page.locator('.dropzone')).toContainText('320×180');
  await expect(page.locator('.dropzone')).toContainText(/0:0[12]\./); // duration found despite the missing header

  await page.locator('#vg-start').fill('0.5');
  await page.locator('#vg-end').fill('1.5');
  await page.locator('#vg-fps').fill('8');
  await page.locator('#vg-w').fill('160');
  await expect(page.getByText('8 frames at 160×90')).toBeVisible();
  await page.getByRole('button', { name: 'Make GIF' }).click();
  const img = page.getByAltText(/GIF preview, 8 frames/);
  await expect(img).toBeVisible({ timeout: 30_000 });
  expect(await img.evaluate((i: HTMLImageElement) => i.naturalWidth)).toBe(160);

  const { path, name } = await download(page, () => page.getByRole('button', { name: 'Download GIF' }).click());
  expect(name).toBe('screen.gif');
  const info = gifInfo(readFileSync(path));
  expect(info).toEqual({ w: 160, h: 90, frames: 8, loops: true });
  // The clip is red, then blue from 1 s: early frames must have red, late frames blue (seeking works).
  const pals = framePalettes(readFileSync(path));
  const has = (p: [number, number, number][], test: (c: [number, number, number]) => boolean) => p.some(test);
  expect(has(pals[0], ([r, g, b]) => r > 200 && g < 60 && b < 60)).toBe(true);
  expect(has(pals[0], ([r, g, b]) => b > 200 && r < 60 && g < 60)).toBe(false);
  expect(has(pals[7], ([r, g, b]) => b > 200 && r < 60 && g < 60)).toBe(true);

  // Play once: no looping extension.
  await page.getByRole('radio', { name: 'Play once' }).click();
  await page.getByRole('button', { name: 'Make GIF' }).click();
  await expect(page.getByAltText(/GIF preview/)).toBeVisible({ timeout: 30_000 });
  const again = await download(page, () => page.getByRole('button', { name: 'Download GIF' }).click());
  expect(gifInfo(readFileSync(again.path)).loops).toBe(false);
});

test('rejects bad ranges and non-video files', async ({ page }) => {
  await openTool(page, 'video-to-gif');
  await page.setInputFiles('input[type=file]', { name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('hi') });
  await expect(page.getByRole('alert')).toContainText('Choose a video file');
  const webm = await makeWebm(page, 1);
  await page.setInputFiles('input[type=file]', { name: 'clip.webm', mimeType: 'video/webm', buffer: webm });
  await page.locator('#vg-start').fill('0.8');
  await page.locator('#vg-end').fill('0.2');
  await expect(page.getByText('The end must be after the start.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Make GIF' })).toBeDisabled();
  await page.locator('#vg-end').fill('9');
  await expect(page.getByText(/The video is 0:01/)).toBeVisible();
});
