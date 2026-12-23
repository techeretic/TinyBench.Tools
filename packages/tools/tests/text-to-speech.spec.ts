// Text to Speech (TOOL-115). The real speech model (88 MB) and dictionaries were checked natively:
// 1,000-word-class text made at about 3.6× real time on 8 processor threads, and a speech
// recognizer transcribed the result back word for word (see the ticket). Here a 5 KB scripted
// stand-in (tests/assets/tts-double: the same inputs and output, a short tone per phoneme) and a
// tiny dictionary are seeded into browser storage, so the whole path runs in CI: worker, text to
// phonemes, playback with highlighting, and the WAV and MP3 downloads.
import AxeBuilder from '@axe-core/playwright';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { Page } from '@playwright/test';
import { test, expect, openTool, download } from './helpers';
import { Lexicon, applyStress, cardinal, chunkPhonemes, normalize, ordinal, phonemize, sentences, spell, tokenIds, wav, year } from '../src/lib/tts';

const asset = (p: string) => fileURLToPath(new URL(`./assets/${p}`, import.meta.url));
const VOICES = ['af_heart', 'af_bella', 'am_michael', 'am_fenrir', 'bf_emma', 'bm_george'];

/** Puts the stand-in speech model and a tiny dictionary into this browser's model storage. */
async function seed(page: Page) {
  const b = (p: string) => Array.from(readFileSync(asset(p)));
  const files = { model: b('tts-double/model.onnx'), tok: b('tts-double/tokenizer.json'), gold: b('tts-double/gold.json'), silver: b('tts-double/silver.json') };
  await page.evaluate(async ({ files, voices }) => {
    const root = await (await navigator.storage.getDirectory()).getDirectoryHandle('ai-models', { create: true });
    const dirOf = (id: string) => root.getDirectoryHandle(id, { create: true });
    const put = async (dir: FileSystemDirectoryHandle, name: string, bytes: Uint8Array) => { const w = await (await dir.getFileHandle(name, { create: true })).createWritable(); await w.write(bytes as BlobPart); await w.close(); };
    const meta = (id: string) => new TextEncoder().encode(JSON.stringify({ id, name: 'x', bytes: 1, savedAt: new Date().toISOString() }));
    const m = await dirOf('tts-voice-v1');
    await put(m, 'onnx__model_quantized.onnx', new Uint8Array(files.model));
    await put(m, 'tokenizer.json', new Uint8Array(files.tok));
    for (const v of voices) await put(m, `voices__${v}.bin`, new Uint8Array(510 * 256 * 4));
    await put(m, 'meta.json', meta('tts-voice-v1'));
    for (const c of ['us', 'gb']) {
      const d = await dirOf(`tts-lexicon-${c}-v1`);
      await put(d, `misaki__data__${c}_gold.json`, new Uint8Array(files.gold));
      await put(d, `misaki__data__${c}_silver.json`, new Uint8Array(files.silver));
      await put(d, 'meta.json', meta(`tts-lexicon-${c}-v1`));
    }
  }, { files, voices: VOICES });
}

async function ready(page: Page) {
  await expect(page.getByTestId('model-panel').first()).toHaveAttribute('data-status', 'ready', { timeout: 30_000 });
}

const TEXT = 'Hello world. This is a test! Hello to the world, again.';

test('Stop ends the making of speech, not only the sound', async ({ page }) => {
  await openTool(page, 'text-to-speech');
  await seed(page);
  await page.reload();
  await ready(page);
  await page.getByLabel('Text', { exact: true }).fill('Hello world. '.repeat(3000));
  // The stand-in makes a thousand sentences a second, so Stop is pressed by the page itself, as soon as the first is there.
  await page.evaluate(() => {
    const watch = new MutationObserver(() => {
      if (!document.querySelector('.tts-sentence:enabled')) return;
      watch.disconnect();
      [...document.querySelectorAll('button')].find((b) => b.textContent === 'Stop')!.click();
    });
    watch.observe(document.body, { childList: true, subtree: true, attributes: true });
  });
  await page.getByRole('button', { name: 'Read aloud' }).click();
  await expect(page.getByTestId('tts-info')).toHaveText('Stopped.');
  await expect(page.getByTestId('tts-reading').getByRole('button').last()).toBeDisabled(); // never made
  // Reading it again makes the rest too, instead of playing the part that was made.
  await page.getByRole('button', { name: 'Read aloud' }).click();
  await expect(page.getByTestId('tts-info')).toContainText('of speech made in', { timeout: 30_000 });
  await expect(page.getByTestId('tts-reading').getByRole('button').last()).toBeEnabled();
});

test('a length just under a minute is 1:00, not 0:60', async ({ page }) => {
  await openTool(page, 'text-to-speech');
  await page.getByLabel('Text', { exact: true }).fill('word '.repeat(159)); // 59.6 seconds
  await expect(page.getByText('159 words, about 1:00 to read')).toBeVisible();
});

test('reads sentence by sentence with the sentence highlighted, then downloads WAV and MP3', async ({ page }) => {
  await openTool(page, 'text-to-speech');
  await seed(page);
  await page.reload();
  await ready(page);
  await page.getByLabel('Text', { exact: true }).fill(TEXT);
  await page.getByRole('button', { name: 'Read aloud' }).click();
  const reading = page.getByTestId('tts-reading');
  await expect(reading.getByRole('button')).toHaveText(['Hello world.', 'This is a test!', 'Hello to the world, again.']);
  // One sentence is marked as being read while it plays.
  await expect(reading.locator('[aria-current="true"]')).toHaveCount(1, { timeout: 10_000 });
  await expect(page.getByTestId('tts-info')).toContainText(/of speech made in .* real time/);

  const d = await download(page, () => page.getByRole('button', { name: 'Download WAV' }).click());
  expect(d.name).toBe('speech.wav');
  const w = readFileSync(d.path);
  expect(w.subarray(0, 4).toString()).toBe('RIFF');
  expect(w.readUInt32LE(24)).toBe(24000);
  // Three sentences of tones plus the pauses: well over a second, and non-silent.
  const samples = (w.length - 44) / 2;
  expect(samples / 24000).toBeGreaterThan(1);
  expect(Math.max(...Array.from({ length: 2000 }, (_, i) => Math.abs(w.readInt16LE(44 + i * 2))))).toBeGreaterThan(5000);

  const m = await download(page, () => page.getByRole('button', { name: 'Download MP3' }).click());
  expect(m.name).toBe('speech.mp3');
  const mp3 = readFileSync(m.path);
  // An ID3 tag or an MPEG frame header.
  expect(mp3.subarray(0, 3).toString() === 'ID3' || (mp3[0] === 0xff && (mp3[1] & 0xe0) === 0xe0)).toBe(true);
  expect(mp3.length).toBeLessThan(w.length);

  // Stop, then start from the third sentence.
  await page.getByRole('button', { name: 'Hello to the world, again.' }).click();
  await expect(page.getByRole('button', { name: 'Hello to the world, again.' })).toHaveAttribute('aria-current', 'true', { timeout: 10_000 });
});

test('a model that isn’t downloaded yet: the notice, and nothing to read until it is', async ({ page }) => {
  await openTool(page, 'text-to-speech');
  await expect(page.getByTestId('model-note')).toContainText(/speech model and voices \(9\d\.\d MB\)/);
  await expect(page.getByText('pronunciation dictionary (6 MB) from this site')).toBeVisible();
  await page.getByLabel('Text', { exact: true }).fill(TEXT);
  await expect(page.getByRole('button', { name: 'Read aloud' })).toBeDisabled();
  // Text that isn't English: a pointer to the browser voices.
  await page.getByLabel('Text', { exact: true }).fill('Bonjour à tous, voici une petite mise à jour sur le déménagement du bureau.');
  await expect(page.getByText('Natural voices read English only')).toBeVisible();
  await page.getByRole('radio', { name: 'Browser voices' }).click();
  await expect(page.getByText('can’t be downloaded as a file')).toBeVisible();
});

test('Listen in Translate opens Text to Speech with the translation', async ({ page, context }) => {
  // The translation stand-in "translates" by upper-casing (see translate.spec.ts).
  await openTool(page, 'translate');
  const mt = (p: string) => Array.from(readFileSync(asset(`mt-double/${p}`)));
  const files = { enc: mt('encoder.onnx'), dec: mt('decoder.onnx'), cfg: mt('config.json'), tok: mt('tokenizer.json') };
  await page.evaluate(async (files) => {
    const root = await (await navigator.storage.getDirectory()).getDirectoryHandle('ai-models', { create: true });
    const dir = await root.getDirectoryHandle('mt-en-es-v1', { create: true });
    const put = async (name: string, bytes: number[] | Uint8Array) => { const w = await (await dir.getFileHandle(name, { create: true })).createWritable(); await w.write(new Uint8Array(bytes) as BlobPart); await w.close(); };
    await put('onnx__encoder_model_quantized.onnx', files.enc);
    await put('onnx__decoder_model_merged_quantized.onnx', files.dec);
    await put('tokenizer.json', files.tok);
    await put('config.json', files.cfg);
    await put('meta.json', new TextEncoder().encode(JSON.stringify({ id: 'mt-en-es-v1', name: 'x', bytes: 1, savedAt: new Date().toISOString() })));
  }, files);
  await page.reload();
  await page.getByLabel(/^Text/).fill('Hello there, friend.');
  await expect(page.getByTestId('model-panel')).toHaveAttribute('data-status', 'ready', { timeout: 30_000 });
  await page.getByRole('button', { name: 'Translate', exact: true }).click();
  await expect(page.getByTestId('tr-output')).toHaveValue('HELLO THERE, FRIEND.');
  const [tab] = await Promise.all([context.waitForEvent('page'), page.getByRole('button', { name: 'Listen' }).click()]);
  await expect(tab.getByLabel('Text', { exact: true })).toHaveValue('HELLO THERE, FRIEND.', { timeout: 10_000 });
});

test('text to phonemes: dictionary, word endings, context, numbers and unknown words', () => {
  const lex = new Lexicon({ cat: 'kˈæt', walk: 'wˈɔk', want: 'wˈɑnt', bake: 'bˈAk', to: 'tˈu', apple: 'ˈæpəl', A: 'ˈA', B: 'bˈi', C: 'sˈi', note: 'nˈOt', book: 'bˈʊk', used: { DEFAULT: 'jˈuzd', VBD: 'jˈust' } }, { dog: 'dˈɔɡ' });
  const ctx = { futureVowel: null, futureTo: false };
  expect(lex.word('cat', ctx)).toBe('kˈæt');
  expect(lex.word('Cat', ctx)).toBe('kˈæt');
  expect(lex.word('dog', ctx)).toBe('dˈɔɡ');
  expect(lex.word('cats', ctx)).toBe('kˈæts');
  expect(lex.word('dogs', ctx)).toBe('dˈɔɡz');
  expect(lex.word('walked', ctx)).toBe('wˈɔkt');
  expect(lex.word('wanted', ctx)).toBe('wˈɑntᵻd');
  expect(lex.word('baking', ctx)).toBe('bˈAkɪŋ');
  expect(lex.word('unknownish', ctx)).toBeNull();
  expect(lex.compound('notebook', ctx)).toBe('nˈOtbˌʊk');
  // "the" and "to" change before a vowel.
  expect(phonemize('the apple', lex)).toBe('ði ˈæpəl');
  expect(phonemize('the cat', lex)).toBe('ðə kˈæt');
  expect(phonemize('to apple', lex)).toBe('tʊ ˈæpəl');
  // Initialisms are spelled; punctuation sticks to its word.
  expect(phonemize('ABC, cat!', lex)).toBe('ˌAbˌisˈi, kˈæt!');
  expect(spell('zorbulator').startsWith('zˈɔɹ')).toBe(true);
  expect(applyStress('kæt', 2)).toBe('kˈæt');
  expect(applyStress('kˈæt', -1)).toBe('kˌæt');
});

test('numbers, money, times and years are spelled out', () => {
  expect(cardinal(2500)).toBe('two thousand five hundred');
  expect(cardinal(42)).toBe('forty-two');
  expect(ordinal(14)).toBe('fourteenth');
  expect(ordinal(21)).toBe('twenty-first');
  expect(year(1999)).toBe('nineteen ninety-nine');
  expect(year(2005)).toBe('two thousand five');
  expect(year(2024)).toBe('twenty twenty-four');
  expect(year(1905)).toBe('nineteen oh five');
  expect(normalize('$2,500 a month')).toBe('two thousand five hundred dollars a month');
  expect(normalize('€12.99')).toBe('twelve euros and ninety-nine cents');
  expect(normalize('15% less')).toBe('fifteen percent less');
  expect(normalize('at 9:30 pm')).toBe('at nine thirty P.M.');
  expect(normalize('at 8 am')).toBe('at eight A.M.');
  expect(normalize('In 1999, and 1,999 items')).toBe('In nineteen ninety-nine, and one thousand nine hundred ninety-nine items');
  expect(normalize('3.5 miles')).toBe('three point five miles');
  expect(normalize('the 1990s')).toBe('the nineteen nineties');
  expect(normalize('Dr. Smith & Mr. Jones')).toBe('doctor Smith and mister Jones');
});

test('sentences, long-sentence splitting, token ids and the WAV header', () => {
  const s = sentences('Dr. Smith paid $3.50 for it. Really?\nYes! "Great," she said.');
  expect(s.map((x) => x.text)).toEqual(['Dr. Smith paid $3.50 for it.', 'Really?', 'Yes!', '"Great," she said.']);
  const src = 'Dr. Smith paid $3.50 for it. Really?\nYes! "Great," she said.';
  for (const x of s) expect(src.slice(x.start, x.end)).toBe(x.text);
  const long = Array.from({ length: 80 }, (_, i) => `wˈɜɹd${i},`).join(' ');
  const chunks = chunkPhonemes(long, 100);
  expect(chunks.length).toBeGreaterThan(5);
  for (const c of chunks) expect([...c].length).toBeLessThanOrEqual(100);
  expect(chunks.join(' ')).toBe(long);
  expect(tokenIds('hˈI!', { h: 50, 'ˈ': 156, I: 21, '!': 5 })).toEqual([0, 50, 156, 21, 5, 0]);
  expect(tokenIds('h😀I', { h: 50, I: 21 })).toEqual([0, 50, 21, 0]);
  const w = wav(Float32Array.of(0, 1, -1, 0.5));
  const v = new DataView(w.buffer);
  expect(w.length).toBe(52);
  expect(v.getUint32(24, true)).toBe(24000);
  expect(v.getInt16(46, true)).toBe(32767);
  expect(v.getInt16(48, true)).toBe(-32767);
});

for (const scheme of ['light', 'dark'] as const) {
  test(`accessibility (${scheme})`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await openTool(page, 'text-to-speech');
    await seed(page);
    await page.reload();
    await page.evaluate((s) => { document.documentElement.dataset.scheme = s; }, scheme);
    await ready(page);
    await page.getByLabel('Text', { exact: true }).fill(TEXT);
    await page.getByRole('button', { name: 'Read aloud' }).click();
    await expect(page.getByTestId('tts-result')).toBeVisible({ timeout: 20_000 });
    await page.waitForTimeout(400);
    const v = await new AxeBuilder({ page }).include('.tool-root').withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
    expect(v.violations.map((x) => `${x.id}: ${x.nodes[0]?.target}`)).toEqual([]);
  });
}
