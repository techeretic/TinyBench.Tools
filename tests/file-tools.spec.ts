// The home page's "Drop a file here" knows every tool that opens files (src/lib/file-tools.ts).
import { readdirSync, readFileSync } from 'node:fs';
import { tools } from '@pshetye/tools/registry';
import { FIRST, NOT_OFFERED, ROUTES, routeFor } from '../src/lib/file-tools';
import { test, expect } from './helpers';

const IMPL = 'packages/tools/src/tools/impl';
const offered = (name: string, type = '') => routeFor({ name, type }).slugs;

test('every tool with a drop area is offered for some kind of file, or left out on purpose', () => {
  const listed = new Set(ROUTES.flatMap((r) => r.slugs));
  const open = readdirSync(IMPL).filter((f) => readFileSync(`${IMPL}/${f}`, 'utf8').includes('<Dropzone')).map((f) => f.replace(/\.tsx$/, '')).filter((s) => tools.some((t) => t.slug === s));
  expect(open.length).toBeGreaterThan(40);
  expect(open.filter((s) => !listed.has(s) && !NOT_OFFERED[s]), 'add these to src/lib/file-tools.ts').toEqual([]);
  expect([...listed].filter((s) => !tools.some((t) => t.slug === s)), 'not a tool').toEqual([]);
});

test('the everyday tools come first', () => {
  expect(offered('clip.MP4').slice(0, 4)).toEqual(['compress-video', 'trim-video', 'convert-video', 'extract-audio']);
  expect(offered('photo.png', 'image/png').slice(0, FIRST)).toEqual(expect.arrayContaining(['image-compressor', 'background-remover', 'photo-editor']));
  expect(offered('a.pdf', 'application/pdf').slice(0, FIRST)).toEqual(expect.arrayContaining(['compress-pdf', 'redact-pdf']));
  expect(offered('IMG_1.HEIC')[0]).toBe('heic-raw-converter');
  expect(offered('letter.docx')).toEqual(['hash-generator', 'encrypt-decrypt']);
});

test('a video and a photo open in the tools that were missing', async ({ page }) => {
  for (const [file, kind, tool, path] of [['clip.mp4', 'video/mp4', 'Compress Video', 'compress-video'], ['photo.png', 'image/png', 'Background Remover', 'background-remover']] as const) {
    await page.goto('/', { waitUntil: 'networkidle' });
    const again = page.getByRole('button', { name: 'Try another file' });
    if (await again.isVisible()) await again.click();
    await page.locator('.tb-drop input[type=file]').setInputFiles({ name: file, mimeType: kind, buffer: Buffer.from('not really one') });
    await expect(page.locator('.tb-drop-hit')).toContainText(file);
    if (file === 'photo.png') {
      await expect(page.locator('.tb-drop .tb-drop-tool')).toHaveCount(FIRST);
      await page.getByRole('button', { name: /^Show \d+ more tools$/ }).click();
      await expect(page.locator('.tb-drop .tb-drop-tool')).toHaveCount(offered(file).length);
    }
    await page.locator('.tb-drop .tb-drop-tool', { hasText: tool }).click();
    await page.waitForURL(`**/tools/${path}/`);
    await expect.poll(() => page.evaluate(() => new Promise((ok) => { const r = indexedDB.open('tools-handoff'); r.onsuccess = () => { const g = r.result.transaction('files').objectStore('files').get('kept'); g.onsuccess = () => { r.result.close(); ok(g.result?.target ?? null); }; }; }))).toBeNull(); // the tool took it
  }
});
