// Translate (TOOL-114). The real models (about 115 MB a pair) were checked natively against the
// reference implementation: identical output on the sentences tried (see the ticket). Here a
// 10 KB scripted stand-in (tests/assets/mt-double: same inputs and outputs, "translates" by
// upper-casing ASCII letters token by token) is seeded into browser storage, so the whole path
// runs in CI: worker, tokenizer, generation loop, splitting, subtitles and Markdown.
import AxeBuilder from '@axe-core/playwright';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { Page } from '@playwright/test';
import { test, expect, openTool, download } from './helpers';
import { Unigram } from '../src/lib/tokenizers';
import { buildSubtitles, detect, markdownPieces, parseSubtitles, plainPieces, relines, route, sentences } from '../src/lib/translate';

const asset = (p: string) => fileURLToPath(new URL(`./assets/mt-double/${p}`, import.meta.url));

/** Puts the stand-in into this browser's model storage as the given pair's model. */
async function seed(page: Page, ...pairs: string[]) {
  const files: Record<string, number[]> = {};
  for (const f of ['encoder.onnx', 'decoder.onnx', 'config.json', 'tokenizer.json']) files[f] = Array.from(readFileSync(asset(f)));
  await page.evaluate(async ({ files, pairs }) => {
    const root = await (await navigator.storage.getDirectory()).getDirectoryHandle('ai-models', { create: true });
    for (const pair of pairs) {
      const id = `mt-${pair}-v1`;
      const dir = await root.getDirectoryHandle(id, { create: true });
      const put = async (name: string, bytes: Uint8Array) => { const w = await (await dir.getFileHandle(name, { create: true })).createWritable(); await w.write(bytes as BlobPart); await w.close(); };
      await put('onnx__encoder_model_quantized.onnx', new Uint8Array(files['encoder.onnx']));
      await put('onnx__decoder_model_merged_quantized.onnx', new Uint8Array(files['decoder.onnx']));
      await put('tokenizer.json', new Uint8Array(files['tokenizer.json']));
      await put('config.json', new Uint8Array(files['config.json']));
      await put('meta.json', new TextEncoder().encode(JSON.stringify({ id, name: 'translation model', bytes: 1, savedAt: new Date().toISOString() })));
    }
  }, { files, pairs });
}

async function ready(page: Page, n = 1) {
  const panels = page.getByTestId('model-panel');
  await expect(panels).toHaveCount(n);
  for (let i = 0; i < n; i++) await expect(panels.nth(i)).toHaveAttribute('data-status', 'ready', { timeout: 30_000 });
}

test('text: the language is detected, each sentence translated on the device, line breaks kept', async ({ page }) => {
  await openTool(page, 'translate');
  await seed(page, 'en-es');
  await page.reload();
  const text = 'The movers are booked for Friday. Please pack your desks!\n\n  Parking is not included.\nThanks.';
  await page.getByLabel(/^Text/).fill(text);
  await expect(page.getByLabel('From')).toContainText('Detect (English)');
  await expect(page.getByLabel('To')).toHaveValue('es');
  await ready(page);
  await page.getByRole('button', { name: 'Translate', exact: true }).click();
  await expect(page.getByTestId('tr-info')).toContainText('4 pieces in');
  await expect(page.getByTestId('tr-output')).toHaveValue(text.toUpperCase());

  // Swap: the translation becomes the text, the languages change places.
  await page.getByRole('button', { name: 'Swap the languages' }).click();
  await expect(page.getByLabel('From')).toHaveValue('es');
  await expect(page.getByLabel('To')).toHaveValue('en');
  await expect(page.getByLabel(/^Text/)).toHaveValue(text.toUpperCase());
});

test('a model that isn’t downloaded yet: the notice, and no translating until it is', async ({ page }) => {
  await openTool(page, 'translate');
  await page.getByLabel(/^Text/).fill('Das ist ein Test und es ist nicht schwer.');
  await expect(page.getByLabel('From')).toContainText('Detect (German)');
  await page.getByLabel('To').selectOption('en');
  await expect(page.getByTestId('model-note')).toContainText(/German to English translation model \(10\d MB\)/);
  await expect(page.getByTestId('model-panel')).toHaveAttribute('data-status', 'needed');
  await expect(page.getByRole('button', { name: 'Translate', exact: true })).toBeDisabled();
  // Same language, and a pair that has no model.
  await page.getByLabel('To').selectOption('de');
  await expect(page.getByText('The text is already in German.')).toBeVisible();
  await page.getByLabel('From').selectOption('ja');
  await page.getByLabel('To').selectOption('fr');
  await expect(page.getByTestId('model-panel')).toHaveCount(2);
  await expect(page.getByText('goes through English')).toBeVisible();
});

test('Stop ends a long translation, and keeps what was done', async ({ page }) => {
  await openTool(page, 'translate');
  await seed(page, 'en-es');
  await page.reload();
  await page.getByLabel(/^Text/).fill('The movers are here. '.repeat(4000));
  await ready(page);
  await page.getByRole('button', { name: 'Translate', exact: true }).click();
  await expect(page.getByTestId('tr-output')).toHaveValue(/HERE/);
  await page.getByRole('button', { name: 'Stop' }).click();
  await expect(page.getByTestId('tr-info')).toHaveText('Stopped.');
  const out = await page.getByTestId('tr-output').inputValue();
  expect(out.length).toBeLessThan(4000 * 21);
  expect(out).toMatch(/^(THE MOVERS ARE HERE\. )+\s*$/); // whole sentences only
});

test('Portuguese text: says there is no model for it', async ({ page }) => {
  await openTool(page, 'translate');
  await page.getByLabel(/^Text/).fill('A reunião é amanhã, e não na sexta. Traga os documentos com você.');
  await expect(page.getByLabel('From')).toContainText('Detect (Portuguese)');
  await expect(page.getByText('Portuguese to Spanish isn’t available yet.')).toBeVisible();
  await expect(page.getByTestId('model-panel')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Swap the languages' })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Translate', exact: true })).toBeDisabled();
});

test('through English: Spanish to French uses two models', async ({ page }) => {
  await openTool(page, 'translate');
  await seed(page, 'es-en', 'en-fr');
  await page.reload();
  await page.getByLabel('From').selectOption('es');
  await page.getByLabel('To').selectOption('fr');
  await ready(page, 2);
  await page.getByLabel(/^Text/).fill('Hola, ¿qué tal?');
  await page.getByRole('button', { name: 'Translate', exact: true }).click();
  await expect(page.getByTestId('tr-output')).toHaveValue('HOLA, ¿QUé TAL?');
});

test('subtitles keep their numbers and timings exactly (.srt with CRLF, .vtt with a header)', async ({ page }) => {
  await openTool(page, 'translate');
  await seed(page, 'en-es');
  await page.reload();
  await page.getByRole('radio', { name: 'A file' }).click();
  const srt = ['1', '00:00:01,000 --> 00:00:03,500', 'Hello there.', '', '2', '00:00:03,600 --> 00:00:07,250', 'This line is split', 'over two lines, see?', '', '3', '00:01:02,003 --> 00:01:04,000', '<i>Goodbye!</i>', ''].join('\r\n');
  await page.locator('.dropzone input[type=file]').setInputFiles({ name: 'movie.srt', mimeType: 'application/x-subrip', buffer: Buffer.from(srt) });
  await ready(page);
  await page.getByRole('button', { name: 'Translate', exact: true }).click();
  const d = await download(page, () => page.getByRole('button', { name: 'Download movie.es.srt' }).click());
  const out = readFileSync(d.path, 'utf8');
  const lines = out.split('\r\n'), src = srt.split('\r\n');
  expect(lines).toHaveLength(src.length);
  src.forEach((l, i) => { if (/^\d+$|-->|^$/.test(l)) expect(lines[i]).toBe(l); });
  expect(lines[2]).toBe('HELLO THERE.');
  expect(`${lines[6]} ${lines[7]}`).toBe('THIS LINE IS SPLIT OVER TWO LINES, SEE?');
  expect(lines[11]).toBe('GOODBYE!');

  const vtt = 'WEBVTT\nKind: captions\n\nNOTE made by hand\n\nintro\n00:00.000 --> 00:02.000 align:start position:10%\nWelcome back.\n\n00:02.500 --> 00:04.000\nLet us begin.\n';
  await page.locator('.dropzone input[type=file]').setInputFiles({ name: 'talk.vtt', mimeType: 'text/vtt', buffer: Buffer.from(vtt) });
  await page.getByRole('button', { name: 'Translate', exact: true }).click();
  const v = readFileSync((await download(page, () => page.getByRole('button', { name: 'Download talk.es.vtt' }).click())).path, 'utf8');
  expect(v).toBe(vtt.replace('Welcome back.', 'WELCOME BACK.').replace('Let us begin.', 'LET US BEGIN.'));
});

test('Markdown keeps code, links and formatting; only the words change', async ({ page }) => {
  await openTool(page, 'translate');
  await seed(page, 'en-es');
  await page.reload();
  await page.getByRole('radio', { name: 'A file' }).click();
  const md = '# Getting started\n\nRun `npm install` first. See [the guide](https://example.com/guide) for more.\n\n- Fast\n- **Private**\n\n```js\nconst hello = "world";\n```\n\n| Name | Value |\n|---|---|\n| one | two |\n';
  await page.locator('.dropzone input[type=file]').setInputFiles({ name: 'readme.md', mimeType: 'text/markdown', buffer: Buffer.from(md) });
  await ready(page);
  await page.getByRole('button', { name: 'Translate', exact: true }).click();
  const out = readFileSync((await download(page, () => page.getByRole('button', { name: 'Download readme.es.md' }).click())).path, 'utf8');
  expect(out).toBe('# GETTING STARTED\n\nRUN `npm install` FIRST. SEE [THE GUIDE](https://example.com/guide) FOR MORE.\n\n- FAST\n- **PRIVATE**\n\n```js\nconst hello = "world";\n```\n\n| NAME | VALUE |\n|---|---|\n| ONE | TWO |\n');
});

test('language detection, routes, sentences and documents', () => {
  expect(detect('The quick brown fox jumps over the lazy dog and it is fine.')).toBe('en');
  expect(detect('El perro come la comida que está en la mesa y no tiene hambre.')).toBe('es');
  expect(detect('Le chat est sur la table et il ne veut pas descendre avec nous.')).toBe('fr');
  expect(detect('Der Hund ist nicht im Haus, und die Katze schläft auf dem Sofa.')).toBe('de');
  // Portuguese isn't taken for Spanish, though there is no model for it; Spanish and English stay what they are.
  expect(detect('O cachorro come a comida que está na mesa e não tem fome.')).toBe('pt');
  expect(detect('As caixas chegam amanhã de manhã.')).toBe('pt');
  expect(detect('El precio de la casa no es alto para un piso en Madrid.')).toBe('es');
  expect(detect('Do as you like, and do it as soon as we go.')).toBe('en');
  expect(detect('मुझे हिंदी में बात करना पसंद है।')).toBe('hi');
  expect(detect('今日はとても良い天気ですね。')).toBe('ja');
  expect(detect('12345 !!!')).toBeNull();

  expect(route('en', 'es')).toEqual(['en-es']);
  expect(route('es', 'fr')).toEqual(['es-en', 'en-fr']);
  expect(route('ja', 'de')).toEqual(['ja-en', 'en-de']);
  expect(route('en', 'ja')).toBeNull(); // no English-to-Japanese model yet
  expect(route('fr', 'fr')).toEqual([]);

  expect(sentences('One. Two! Three? Four')).toEqual(['One. ', 'Two! ', 'Three? ', 'Four']);
  expect(sentences('日本語です。次の文。')).toEqual(['日本語です。', '次の文。']);
  const long = sentences('word, '.repeat(200), 400);
  expect(long.every((s) => s.length <= 400)).toBe(true);
  expect(long.join('')).toBe('word, '.repeat(200));

  const md = '# T\n\n```\ncode\n```\n\n- a [b](c) `d`\n';
  expect(markdownPieces(md).map((p) => p.text).join('')).toBe(md);
  expect(markdownPieces(md).filter((p) => !p.keep).map((p) => p.text.trim())).toEqual(['T', 'a', 'b']);
  const txt = '  Indented.\n\nNext line \n';
  expect(plainPieces(txt).map((p) => p.text).join('')).toBe(txt);

  const srt = '1\n00:00:01,000 --> 00:00:02,000\nHi.\n\n2\n00:00:03,000 --> 00:00:04,000\nA\nB\n';
  const { cues, tail, eol } = parseSubtitles(srt);
  expect(cues.map((c) => c.text)).toEqual(['Hi.', 'A\nB']);
  expect(buildSubtitles(cues, tail, eol, srt)).toBe(srt);
  expect(relines('one two three four five six', 2)).toBe('one two three\nfour five six');
  expect(relines('single', 2)).toBe('single');
});

test('the tokenizer handles a large vocabulary and unknown characters', () => {
  // The real models have 65,000 pieces; spreading that many into Math.min overflowed the stack.
  const vocab: [string, number][] = [['</s>', 0], ['<unk>', 0], [',', -3]];
  for (let i = 0; i < 200_000; i++) vocab.push([`▁w${i}`, -10 - (i % 7)]);
  vocab.push(['▁hi', -2], ['▁h', -4], ['i', -4]);
  const u = new Unigram({ model: { type: 'Unigram', unk_id: 2, vocab }, added_tokens: [{ id: 0, content: '</s>', special: true }, { id: 1, content: '<unk>', special: true }] });
  const hi = vocab.findIndex((v) => v[0] === '▁hi');
  expect(u.encode('hi')).toEqual([hi, 0]);
  // The <unk> piece (1), not the file's wrong unk_id (the comma, 2).
  expect(u.encode('hi 🙂')).toEqual([hi, 1, 0]);
  expect(u.decode(u.encode('hi w5 hi'))).toBe('hi w5 hi');
});

for (const scheme of ['light', 'dark'] as const) {
  test(`accessibility (${scheme})`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await openTool(page, 'translate');
    await seed(page, 'en-es');
    await page.reload();
    await page.evaluate((s) => { document.documentElement.dataset.scheme = s; }, scheme);
    await page.getByLabel(/^Text/).fill('Hello there. How are you?');
    await ready(page);
    await page.getByRole('button', { name: 'Translate', exact: true }).click();
    await expect(page.getByTestId('tr-output')).toHaveValue('HELLO THERE. HOW ARE YOU?');
    await page.waitForTimeout(400);
    const v = await new AxeBuilder({ page }).include('.tool-root').withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
    expect(v.violations.map((x) => `${x.id}: ${x.nodes[0]?.target}`)).toEqual([]);
  });
}
