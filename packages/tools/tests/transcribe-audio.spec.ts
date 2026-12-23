// Transcribe Audio & Video (TOOL-108). The model code (features, tokens, formats) is checked in
// Node; the page runs the real fast model, which the playground serves. CI has no speech
// fixture (nothing binary is checked in), so the page test uses quiet noise: the tool must run
// every window, find no speech, and say so. Real speech was checked by hand (see the ticket).
import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { test, expect, openTool } from './helpers';
import { RATE, clock, decodeText, logMel, makeVocab, toMarkdown, toSrt, toText, toVtt, type Segment } from '../src/lib/speech';

/** 16-bit mono WAV at 16 kHz: `seconds` of very quiet noise, or of a hum at `hz` if given. */
function quietWav(seconds: number, hz = 0) {
  const n = seconds * RATE;
  const b = Buffer.alloc(44 + n * 2);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVE', 8); b.write('fmt ', 12);
  b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(RATE, 24); b.writeUInt32LE(RATE * 2, 28);
  b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40);
  let s = 7;
  for (let i = 0; i < n; i++) { s = (s * 1103515245 + 12345) & 0x7fffffff; b.writeInt16LE(Math.round(((s / 0x7fffffff) - 0.5) * 60 + (hz ? 6000 * Math.sin((2 * Math.PI * hz * i) / RATE) : 0)), 44 + i * 2); }
  return b;
}

const segs: Segment[] = [
  { start: 0, end: 2.5, text: 'Hello there.' },
  { start: 2.5, end: 3725.25, text: 'A long one.' },
];

test('subtitle and text formats', () => {
  expect(clock(3725.25)).toBe('01:02:05.250');
  expect(clock(1.5, ',')).toBe('00:00:01,500');
  expect(toSrt(segs)).toBe('1\n00:00:00,000 --> 00:00:02,500\nHello there.\n\n2\n00:00:02,500 --> 01:02:05,250\nA long one.\n');
  expect(toVtt(segs)).toBe('WEBVTT\n\n00:00:00.000 --> 00:00:02.500\nHello there.\n\n00:00:02.500 --> 01:02:05.250\nA long one.\n');
  expect(toText(segs)).toBe('Hello there. A long one.\n');
  expect(toMarkdown(segs, 'talk')).toBe('# talk\n\n**[0:00]** Hello there.\n\n**[0:02]** A long one.\n');
});

test('byte-level tokens decode to UTF-8, special tokens skipped', () => {
  // "é" is two bytes (0xC3 0xA9), spread over two tokens as byte-level characters "Ã" and "©".
  const vocab = makeVocab(
    { model: { vocab: { Hi: 0, 'Ġcaf': 1, 'Ã': 2, '©': 3, '<|endoftext|>': 4 } }, added_tokens: [{ id: 5, content: '<|0.00|>' }] },
    { eos_token_id: 4, decoder_start_token_id: 6, no_timestamps_token_id: 4, lang_to_id: { '<|en|>': 7 }, task_to_id: { transcribe: 8, translate: 9 } },
  );
  expect(decodeText(vocab, [0, 1, 2, 3, 4, 5])).toBe('Hi café');
  expect(vocab.languages.get('en')).toBe(7);
});

test('log-mel features: shape, range, and a tone lands in the right band', () => {
  const tone = new Float32Array(RATE * 30).map((_, i) => 0.5 * Math.sin((2 * Math.PI * 1000 * i) / RATE));
  const mel = logMel(tone);
  expect(mel.length).toBe(80 * 3000);
  let max = -Infinity, min = Infinity;
  for (const v of mel) { max = Math.max(max, v); min = Math.min(min, v); }
  expect(max - min).toBeLessThanOrEqual(2.0001); // clamped to 8 log10 units, then / 4
  // At frame 1500, the loudest of the 80 bands is the one around 1 kHz (band 26 on this scale).
  let best = 0;
  for (let m = 1; m < 80; m++) if (mel[m * 3000 + 1500] > mel[best * 3000 + 1500]) best = m;
  expect(best).toBeGreaterThanOrEqual(25);
  expect(best).toBeLessThanOrEqual(27);
  // Short audio is padded with silence: the padded part sits at the floor.
  const short = logMel(tone.subarray(0, RATE));
  expect(short[26 * 3000 + 2500]).toBeCloseTo(Math.min(...short.subarray(26 * 3000, 27 * 3000)), 5);
});

async function ready(page: Page) {
  await openTool(page, 'transcribe-audio');
  const panel = page.getByTestId('model-panel');
  await expect(panel).not.toHaveAttribute('data-status', 'checking');
  await expect(page.getByTestId('model-note')).toContainText('fast speech recognition model');
  await page.getByRole('button', { name: /Download the model/ }).click();
  await expect(panel).toHaveAttribute('data-status', 'ready', { timeout: 90_000 });
}

test('runs the fast model on a recording with no speech, and says so', async ({ page }) => {
  test.setTimeout(180_000);
  const offsite: string[] = [];
  page.on('request', (r) => { if (!/^(blob:)?http:\/\/localhost|^https:\/\/huggingface\.co\/pshetye\/[^/]+\/resolve\//.test(r.url())) offsite.push(r.url()); }); // model copies: refused in tests (helpers.ts)
  await ready(page);
  await page.locator('.dropzone input[type=file]').first().setInputFiles({ name: 'quiet.wav', mimeType: 'audio/wav', buffer: quietWav(40) });
  await expect(page.locator('audio')).toBeVisible();
  await page.locator('#tr-lang').selectOption('en');
  await page.getByRole('button', { name: 'Transcribe', exact: true }).click();
  await expect(page.getByTestId('tr-progress')).toBeVisible();
  await expect(page.getByTestId('tr-empty')).toBeVisible({ timeout: 150_000 });
  await expect(page.getByRole('button', { name: 'Transcribe again' })).toBeEnabled();
  expect(offsite).toEqual([]);
});

test('runs the model through every window of a long sound, with progress', async ({ page }) => {
  test.setTimeout(240_000);
  await ready(page);
  await page.locator('.dropzone input[type=file]').first().setInputFiles({ name: 'hum.wav', mimeType: 'audio/wav', buffer: quietWav(65, 220) });
  await page.getByRole('button', { name: 'Transcribe', exact: true }).click();
  await expect(page.getByTestId('tr-progress')).toContainText(/Transcribed \d:\d\d of 1:05/, { timeout: 60_000 });
  await expect(page.getByRole('button', { name: 'Transcribe again' })).toBeVisible({ timeout: 200_000 });
  await expect(page.locator('.tool-root .error')).toHaveCount(0);
  // Whatever it heard in a hum, the language was detected and any lines are timed within the sound.
  const lines = await page.locator('.tr-time').allInnerTexts();
  for (const t of lines) expect(Number(t.split(':')[0]) * 60 + Number(t.split(':')[1])).toBeLessThanOrEqual(65);
});

test('larger models show their size and source before downloading', async ({ page }) => {
  await openTool(page, 'transcribe-audio');
  await page.getByRole('radio', { name: 'Accurate' }).click();
  await expect(page.getByTestId('model-note')).toContainText('accurate speech recognition model (240 MB) from huggingface.co');
  await page.getByRole('radio', { name: 'Balanced' }).click();
  await expect(page.getByTestId('model-note')).toContainText('balanced speech recognition model (75.7 MB)');
  await expect(page.getByRole('button', { name: 'Download the model (75.7 MB)' })).toBeVisible();
});

test('a voice recording opens here from Voice Recorder', async ({ page, context }) => {
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = async () => {
      const ac = new AudioContext(); const o = ac.createOscillator(); const d = ac.createMediaStreamDestination();
      o.connect(d); o.start(); return d.stream;
    };
  });
  await openTool(page, 'voice-recorder');
  await page.getByRole('button', { name: 'Start recording' }).click();
  await page.waitForTimeout(700);
  await page.getByRole('button', { name: 'Stop' }).click();
  await expect(page.locator('.vr-take')).toHaveCount(1);
  const [tab] = await Promise.all([context.waitForEvent('page'), page.getByRole('button', { name: 'Transcribe' }).click()]);
  await tab.waitForURL('**/tools/transcribe-audio/');
  await expect(tab.locator('.dropzone')).toContainText(/recording-1\.(webm|ogg|m4a)/);
  await expect(page.locator('.vr-take')).toHaveCount(1); // the recorder kept its take
});

test('no microphone stays on after two clicks, or when recording can’t start', async ({ page }) => {
  await page.addInitScript(() => {
    const w = window as unknown as { given: MediaStream[]; answer: () => void };
    const waiting: (() => void)[] = [];
    w.given = [];
    w.answer = () => waiting.splice(0).forEach((f) => f());
    navigator.mediaDevices.getUserMedia = async () => {
      await new Promise<void>((r) => waiting.push(r));
      const ac = new AudioContext(); const o = ac.createOscillator(); const d = ac.createMediaStreamDestination();
      o.connect(d); o.start(); w.given.push(d.stream); return d.stream;
    };
  });
  const answer = () => page.evaluate(() => (window as unknown as { answer: () => void }).answer());
  const mics = () => page.evaluate(() => (window as unknown as { given: MediaStream[] }).given.map((s) => s.getTracks()[0].readyState));
  await openTool(page, 'transcribe-audio');
  const record = page.getByRole('button', { name: /^Record/ });
  await record.dblclick();
  await answer();
  await page.waitForTimeout(600);
  await page.getByRole('button', { name: 'Stop recording' }).click();
  await expect(page.locator('.dropzone')).toContainText(/recording-/);
  expect(await mics()).toEqual(['ended']);
  await page.evaluate(() => { window.MediaRecorder = class { static isTypeSupported() { return true; } constructor() { throw new Error('no recorder'); } } as unknown as typeof MediaRecorder; });
  await record.click();
  await answer();
  await expect(page.getByRole('alert')).toContainText('no recorder');
  expect(await mics()).toEqual(['ended', 'ended']);
});

for (const scheme of ['light', 'dark'] as const) {
  test(`accessibility with a file loaded, ${scheme}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await openTool(page, 'transcribe-audio');
    await page.evaluate((s) => { document.documentElement.dataset.scheme = s; }, scheme);
    await page.locator('.dropzone input[type=file]').first().setInputFiles({ name: 'quiet.wav', mimeType: 'audio/wav', buffer: quietWav(2) });
    await expect(page.locator('#tr-lang')).toBeVisible();
    await page.waitForTimeout(400);
    const v = await new AxeBuilder({ page }).include('.tool-root').withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
    expect(v.violations.map((x) => x.id)).toEqual([]);
  });
}
