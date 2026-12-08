// Alt Text (TOOL-116). The real model (about 260 MB) was checked natively against the reference
// implementation: token-for-token identical answers on the images tried (see the ticket). Here a
// 25 KB scripted stand-in (tests/assets/caption-double: the same four parts with the same inputs
// and outputs; a red image is "a red square", a blue one "a blue circle") is seeded into browser
// storage, so the whole path runs in CI: image scaling, worker, tokenizer, generation and output.
import AxeBuilder from '@axe-core/playwright';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { Page } from '@playwright/test';
import { test, expect, openTool, download } from './helpers';
import { ALT_LIMIT, altText, imgTag, objectNames, repeatsNgram, tags, toCsv } from '../src/lib/caption';
import { Bpe } from '../src/lib/tokenizers';

const asset = (p: string) => fileURLToPath(new URL(`./assets/caption-double/${p}`, import.meta.url));
const FILES: [string, string][] = [
  ['vision.onnx', 'onnx__vision_encoder_quantized.onnx'], ['embed.onnx', 'onnx__embed_tokens_quantized.onnx'],
  ['encoder.onnx', 'onnx__encoder_model_quantized.onnx'], ['decoder.onnx', 'onnx__decoder_model_merged_quantized.onnx'],
  ['tokenizer.json', 'tokenizer.json'], ['config.json', 'config.json'],
];

async function seed(page: Page) {
  const files = FILES.map(([from, to]) => [to, Array.from(readFileSync(asset(from)))] as const);
  await page.evaluate(async (files) => {
    const root = await (await navigator.storage.getDirectory()).getDirectoryHandle('ai-models', { create: true });
    const dir = await root.getDirectoryHandle('describe-image-v1', { create: true });
    const put = async (name: string, bytes: Uint8Array) => { const w = await (await dir.getFileHandle(name, { create: true })).createWritable(); await w.write(bytes as BlobPart); await w.close(); };
    for (const [name, bytes] of files) await put(name, new Uint8Array(bytes));
    await put('meta.json', new TextEncoder().encode(JSON.stringify({ id: 'describe-image-v1', name: 'x', bytes: 1, savedAt: new Date().toISOString() })));
  }, files);
}

/** A PNG of one colour, made in the page (w × h). */
async function png(page: Page, color: string, w = 640, h = 480): Promise<Buffer> {
  const b64 = await page.evaluate(async ({ color, w, h }) => {
    const c = new OffscreenCanvas(w, h);
    const g = c.getContext('2d')!;
    g.fillStyle = color; g.fillRect(0, 0, w, h);
    const blob = await c.convertToBlob({ type: 'image/png' });
    const bytes = new Uint8Array(await blob.arrayBuffer());
    let s = ''; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return btoa(s);
  }, { color, w, h });
  return Buffer.from(b64, 'base64');
}

async function ready(page: Page) {
  await expect(page.getByTestId('model-panel')).toHaveAttribute('data-status', 'ready', { timeout: 30_000 });
}

test('a batch: alt text, description and tags for each image; CSV and JSON export', async ({ page }) => {
  await openTool(page, 'alt-text');
  await seed(page);
  await page.reload();
  await ready(page);
  // A large photo too (24 MP): scaled down as it is decoded, no full-size canvas.
  const big = await png(page, '#e00010', 6000, 4000);
  await page.locator('.dropzone input[type=file]').setInputFiles([
    { name: 'red.png', mimeType: 'image/png', buffer: await png(page, '#ff0000') },
    { name: 'blue.png', mimeType: 'image/png', buffer: await png(page, '#0000ff') },
    { name: 'big-red.png', mimeType: 'image/png', buffer: big },
  ]);
  await page.getByRole('button', { name: 'Describe images' }).click();
  await expect(page.getByTestId('alt-info')).toContainText('3 images described in', { timeout: 60_000 });
  const items = page.getByTestId('alt-item');
  await expect(items).toHaveCount(3);
  await expect(items.nth(0).getByLabel(/^Alt text/)).toHaveValue('A red square on white.');
  await expect(items.nth(1).getByLabel(/^Alt text/)).toHaveValue('A blue circle on white.');
  await expect(items.nth(2).getByLabel(/^Alt text/)).toHaveValue('A red square on white.');
  await expect(items.nth(1).getByTestId('alt-description')).toHaveText('Big blue circle. Plain white backdrop.');
  await expect(items.nth(1).getByRole('button', { name: 'Copy tag circle' })).toBeVisible();
  // The thumbnail carries the alt text too.
  await expect(items.nth(0).locator('img')).toHaveAttribute('alt', 'A red square on white.');
  // Edits are kept, within the limit.
  const box = items.nth(0).getByLabel(/^Alt text/);
  await box.fill('A plain red square.');
  await expect(box).toHaveAttribute('maxlength', String(ALT_LIMIT));

  const csv = await download(page, () => page.getByRole('button', { name: 'CSV' }).click());
  expect(csv.name).toBe('alt-text.csv');
  const lines = readFileSync(csv.path, 'utf8').trim().split('\r\n');
  expect(lines[0]).toBe('file,alt,description,tags');
  expect(lines[1]).toMatch(/^red\.png,A plain red square\.,Bright red square\. Plain white backdrop\.,square; /);
  expect(lines).toHaveLength(4);
  const json = await download(page, () => page.getByRole('button', { name: 'JSON' }).click());
  const rows = JSON.parse(readFileSync(json.path, 'utf8'));
  expect(rows[1]).toMatchObject({ file: 'blue.png', alt: 'A blue circle on white.' });
  expect(rows[1].tags[0]).toBe('circle');
});

test('the download notice, and nothing to describe until the model is there', async ({ page }) => {
  await openTool(page, 'alt-text');
  await expect(page.getByTestId('model-note')).toContainText(/image description model \(2\d\d MB\)/);
  await page.locator('.dropzone input[type=file]').setInputFiles({ name: 'red.png', mimeType: 'image/png', buffer: await png(page, '#ff0000') });
  await expect(page.getByRole('button', { name: 'Describe image' })).toBeDisabled();
});

test('alt text stays within 125 characters and reads well', () => {
  expect(altText('an image of a dog on a beach')).toBe('A dog on a beach.');
  expect(altText('The image shows a red bicycle leaning on a wall.')).toBe('A red bicycle leaning on a wall.');
  const long = 'A group of people standing in front of a large building with many windows and a clock tower, on a sunny day with a blue sky and some clouds in the background';
  for (let n = 40; n <= 200; n += 7) {
    const a = altText(long.slice(0, n));
    expect(a.length).toBeLessThanOrEqual(ALT_LIMIT);
    expect(a).toMatch(/^[A-Z].*\.$/);
    expect(a).not.toMatch(/\s\.$/);
  }
  const cut = altText(long);
  expect(cut.length).toBeLessThanOrEqual(ALT_LIMIT);
  // Cut at a natural break, not mid-word.
  expect(long.toLowerCase()).toContain(cut.slice(0, -1).toLowerCase());
  expect(altText('x'.repeat(300)).length).toBeLessThanOrEqual(ALT_LIMIT);
  expect(altText('')).toBe('');
});

test('object names, tags, the <img> tag, CSV quoting and repeat blocking', () => {
  expect(objectNames('dog<loc_76><loc_63><loc_927><loc_957>cat<loc_1><loc_2><loc_3><loc_4>dog<loc_5><loc_6><loc_7><loc_8>')).toEqual(['dog', 'cat']);
  expect(tags(['dog'], 'A dog standing on a grassy field.', 'A light brown dog is standing on the grass. The dogs ears are up.')).toEqual(expect.arrayContaining(['dog', 'grass', 'field', 'ear']));
  expect(tags(['dog'], 'Dogs and dogs.')[0]).toBe('dog');
  expect(tags([], 'The legs of thedog are white. A dog standing there.')).toEqual(['dog', 'leg']);
  expect(imgTag('my "photo".jpg', 'A <b> & "c"')).toBe('<img src="my &quot;photo&quot;.jpg" alt="A &lt;b&gt; &amp; &quot;c&quot;">');
  expect(toCsv([{ file: 'a,b.jpg', alt: 'Say "hi"', description: 'x\ny', tags: ['p', 'q'] }])).toBe('file,alt,description,tags\r\n"a,b.jpg","Say ""hi""","x\ny",p; q\r\n');
  expect(repeatsNgram([1, 2, 3, 1, 2], 3)).toBe(true);
  expect(repeatsNgram([1, 2, 3, 1, 2], 4)).toBe(false);
  expect(repeatsNgram([1], 3)).toBe(false);
});

test('byte-level tokenizer with no split pattern; special tokens kept on request', () => {
  const tok = new Bpe(JSON.parse(readFileSync(asset('tokenizer.json'), 'utf8')));
  const ids = tok.encode('Hi there');
  expect(tok.decode(ids)).toBe('Hi there');
  expect(tok.decode([...tok.encode('cat'), tok.id('<loc_1>')], true)).toBe('cat<loc_1>');
  expect(tok.decode([...tok.encode('cat'), tok.id('<loc_1>')])).toBe('cat');
});

for (const scheme of ['light', 'dark'] as const) {
  test(`accessibility (${scheme})`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await openTool(page, 'alt-text');
    await seed(page);
    await page.reload();
    await page.evaluate((s) => { document.documentElement.dataset.scheme = s; }, scheme);
    await ready(page);
    await page.locator('.dropzone input[type=file]').setInputFiles({ name: 'blue.png', mimeType: 'image/png', buffer: await png(page, '#0000ff') });
    await page.getByRole('button', { name: 'Describe image' }).click();
    await expect(page.getByTestId('alt-info')).toContainText('1 image described', { timeout: 60_000 });
    await page.waitForTimeout(400);
    const v = await new AxeBuilder({ page }).include('.tool-root').withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
    expect(v.violations.map((x) => `${x.id}: ${x.nodes[0]?.target}`)).toEqual([]);
  });
}
