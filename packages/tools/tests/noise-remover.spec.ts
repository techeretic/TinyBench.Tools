// Noise Remover (TOOL-119). Standard runs the real, bundled noise suppressor. Studio's real model
// (8.6 MB) was checked natively: lib/denoise.ts with it matches the original model's own
// processing to 70 dB on a 23 s noisy speech clip, and 39 dB when cut into chunks as here (see the
// ticket). In CI a 2 KB stand-in (tests/assets/denoise-double) that passes sound through unchanged
// is seeded into browser storage, so the analysis, filtering and resynthesis must give back the
// input exactly.
import AxeBuilder from '@axe-core/playwright';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import type { Page } from '@playwright/test';
import { test, expect, openTool, download } from './helpers';
import { FFT, RATE, analyze, chunks, erbWidths, loudness, normalizeGain, residual, synthesize } from '../src/lib/denoise';

const MODEL = fileURLToPath(new URL('./assets/denoise-double/model.onnx', import.meta.url));
const require = createRequire(import.meta.url);
const MB_SRC = readFileSync(require.resolve('mediabunny').replace(/dist\/.*$/, 'dist/bundles/mediabunny.min.mjs'), 'utf8');

/** A voice-like sound: bursts of a 140 Hz buzz with harmonics, with gaps, plus steady noise. */
function voice(seconds: number, noise = 0.05, rate = RATE, seed = 1) {
  let s = seed;
  const rnd = () => ((s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff) * 2 - 1;
  const clean = new Float32Array(seconds * rate), noisy = new Float32Array(seconds * rate);
  for (let i = 0; i < clean.length; i++) {
    const t = i / rate, on = Math.floor(t / 0.5) % 2 === 0 ? Math.sin(Math.PI * ((t % 0.5) / 0.5)) : 0;
    let v = 0;
    for (let h = 1; h <= 12; h++) v += Math.sin(2 * Math.PI * 140 * h * t * (1 + 0.03 * Math.sin(2 * Math.PI * 3 * t))) / h;
    clean[i] = v * 0.12 * on;
    noisy[i] = clean[i] + noise * rnd();
  }
  return { clean, noisy };
}

/** Mono 16-bit WAV. */
function wavFile(x: Float32Array, rate = RATE) {
  const b = Buffer.alloc(44 + x.length * 2);
  b.write('RIFF', 0); b.writeUInt32LE(36 + x.length * 2, 4); b.write('WAVE', 8); b.write('fmt ', 12);
  b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(rate, 24); b.writeUInt32LE(rate * 2, 28);
  b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(x.length * 2, 40);
  for (let i = 0; i < x.length; i++) b.writeInt16LE(Math.round(Math.max(-1, Math.min(1, x[i])) * 32767), 44 + i * 2);
  return b;
}
const readWav = (b: Buffer) => { const rate = b.readUInt32LE(24), out = new Float32Array((b.length - 44) / 2); for (let i = 0; i < out.length; i++) out[i] = b.readInt16LE(44 + i * 2) / 32768; return { rate, x: out }; };
const rms = (x: Float32Array, a = 0, b = x.length) => { a = Math.round(a); b = Math.round(b); let e = 0; for (let i = a; i < b; i++) e += x[i] * x[i]; return Math.sqrt(e / (b - a)); };
const db = (v: number) => 20 * Math.log10(v);

async function seed(page: Page) {
  const bytes = Array.from(readFileSync(MODEL));
  await page.evaluate(async (bytes) => {
    const root = await (await navigator.storage.getDirectory()).getDirectoryHandle('ai-models', { create: true });
    const dir = await root.getDirectoryHandle('denoise-studio-v1', { create: true });
    const put = async (name: string, b: Uint8Array) => { const w = await (await dir.getFileHandle(name, { create: true })).createWritable(); await w.write(b as BlobPart); await w.close(); };
    await put('deepfilter.onnx', new Uint8Array(bytes));
    await put('meta.json', new TextEncoder().encode(JSON.stringify({ id: 'denoise-studio-v1', name: 'x', bytes: 1, savedAt: new Date().toISOString() })));
  }, bytes);
}

async function drop(page: Page, name: string, mimeType: string, buffer: Buffer) {
  await page.locator('.dropzone input[type=file]').setInputFiles({ name, mimeType, buffer });
  await expect(page.getByRole('button', { name: 'Remove noise' })).toBeVisible({ timeout: 30_000 });
}
async function clean(page: Page) {
  await page.getByRole('button', { name: 'Remove noise' }).click();
  await expect(page.getByTestId('nr-done')).toBeVisible({ timeout: 60_000 });
}

test('standard removes steady noise, keeps the voice, and stays in time', async ({ page }) => {
  await openTool(page, 'noise-remover');
  const { clean: c, noisy } = voice(6);
  await drop(page, 'note.wav', 'audio/wav', wavFile(noisy));
  await page.locator('#nr-strength').fill('100');
  await clean(page);
  const d = await download(page, () => page.getByRole('button', { name: 'Download' }).click());
  expect(d.name).toBe('note-clean.wav');
  const { rate, x } = readWav(readFileSync(d.path));
  expect(rate).toBe(RATE);
  expect(x.length).toBe(noisy.length);
  // The gaps (0.5–1 s, 1.5–2 s, …) are noise only: much quieter after.
  const gap = (y: Float32Array) => rms(y, 2.55 * RATE, 2.95 * RATE);
  expect(db(gap(x)) - db(gap(noisy))).toBeLessThan(-12);
  // The voice keeps most of its level.
  expect(db(rms(x, 2.1 * RATE, 2.4 * RATE)) - db(rms(c, 2.1 * RATE, 2.4 * RATE))).toBeGreaterThan(-6);
  // In time with the original: the best match is within 1 ms.
  let best = 0, lag = 0;
  for (let l = -960; l <= 960; l += 8) {
    let s = 0;
    for (let i = RATE * 2; i < RATE * 2.5; i += 2) /* whole samples */ s += x[i + l] * c[i];
    if (s > best) { best = s; lag = l; }
  }
  expect(Math.abs(lag)).toBeLessThanOrEqual(48);
});

test('studio (stand-in model) gives the input back exactly; normalize reaches −16 LUFS', async ({ page }) => {
  await openTool(page, 'noise-remover');
  await seed(page);
  await page.reload();
  await page.getByRole('radio', { name: 'Studio' }).click();
  await expect(page.getByTestId('model-panel')).toHaveAttribute('data-status', 'ready', { timeout: 30_000 });
  const { noisy } = voice(70, 0.02); // over one chunk (60 s), so chunk joins are checked too
  await drop(page, 'long.wav', 'audio/wav', wavFile(noisy));
  await page.locator('#nr-strength').fill('100');
  await clean(page);
  let { x } = readWav(readFileSync((await download(page, () => page.getByRole('button', { name: 'Download' }).click())).path));
  let worst = 0;
  for (let i = 0; i < x.length; i++) worst = Math.max(worst, Math.abs(x[i] - Math.round(noisy[i] * 32767) / 32767));
  expect(worst).toBeLessThan(2e-4);

  await page.getByLabel(/Normalize loudness/).check();
  await clean(page);
  ({ x } = readWav(readFileSync((await download(page, () => page.getByRole('button', { name: 'Download' }).click())).path)));
  expect(loudness(x)).toBeGreaterThan(-16.5);
  expect(loudness(x)).toBeLessThan(-15.5);
  await expect(page.getByTestId('nr-done')).toContainText('→ -16.0 LUFS');
});

test('before/after, MP3, and send to Transcribe', async ({ page, context }) => {
  await openTool(page, 'noise-remover');
  await drop(page, 'memo.wav', 'audio/wav', wavFile(voice(3).noisy));
  await clean(page);
  await expect(page.getByRole('img', { name: /cleaned sound, over the original/ })).toBeVisible();
  await page.getByRole('button', { name: 'Hear original' }).click();
  await expect(page.getByLabel('Original sound', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Hear cleaned' })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Hear cleaned' }).click();
  await page.getByRole('radio', { name: 'MP3' }).click();
  const d = await download(page, () => page.getByRole('button', { name: 'Download' }).click());
  expect(d.name).toBe('memo-clean.mp3');
  expect(readFileSync(d.path).length).toBeGreaterThan(10_000);
  const [tab] = await Promise.all([context.waitForEvent('page'), page.getByRole('button', { name: 'Transcribe' }).click()]);
  await expect(tab).toHaveURL(/transcribe-audio/, { timeout: 15_000 });
  await expect(tab.getByText('memo-clean.wav').first()).toBeVisible({ timeout: 15_000 });
});

test('a video keeps its picture and gets the cleaned sound', async ({ page }) => {
  await openTool(page, 'noise-remover');
  // The test video is made (and later read) in a page of its own, so the tool's page only ever
  // has its own copy of the media engine.
  const aside = await page.context().newPage();
  await aside.goto('/vendor/avif/avif_enc.js');
  const bytes = await aside.evaluate(async (src) => {
    const MB = await import(URL.createObjectURL(new Blob([src], { type: 'text/javascript' })));
    const out = new MB.Output({ format: new MB.Mp4OutputFormat({ fastStart: 'in-memory' }), target: new MB.BufferTarget() });
    const c = new OffscreenCanvas(320, 180), g = c.getContext('2d')!;
    const vs = new MB.CanvasSource(c, { codec: 'avc', bitrate: 1e6 });
    out.addVideoTrack(vs, { frameRate: 30 });
    const as = new MB.AudioSampleSource({ codec: 'opus', bitrate: 96000 });
    out.addAudioTrack(as);
    await out.start();
    for (let i = 0; i < 60; i++) {
      g.fillStyle = `rgb(${i * 4} 80 160)`; g.fillRect(0, 0, 320, 180);
      await vs.add(i / 30, 1 / 30);
      const n = 1600, data = new Float32Array(n);
      for (let k = 0; k < n; k++) data[k] = Math.sin(((i * n + k) / 48000) * 2 * Math.PI * 220) * 0.2 + (Math.random() - 0.5) * 0.1;
      const sample = new MB.AudioSample({ data, format: 'f32', numberOfChannels: 1, sampleRate: 48000, timestamp: i / 30 });
      await as.add(sample);
      sample.close();
    }
    await out.finalize();
    return Array.from(new Uint8Array(out.target.buffer));
  }, MB_SRC);
  await drop(page, 'clip.mp4', 'video/mp4', Buffer.from(bytes));
  await clean(page);
  await expect(page.getByRole('radio', { name: 'Video' })).toBeChecked();
  const d = await download(page, () => page.getByRole('button', { name: 'Download' }).click());
  expect(d.name).toBe('clip-clean.mp4');
  const info = await aside.evaluate(async ({ src, b }) => {
    const MB = await import(URL.createObjectURL(new Blob([src], { type: 'text/javascript' })));
    const input = new MB.Input({ source: new MB.BufferSource(new Uint8Array(b).buffer), formats: MB.ALL_FORMATS });
    const v = await input.getPrimaryVideoTrack(), a = await input.getPrimaryAudioTrack();
    return { video: !!v, w: v?.displayWidth, audio: !!a, channels: a?.numberOfChannels, seconds: await input.computeDuration() };
  }, { src: MB_SRC, b: Array.from(readFileSync(d.path)) });
  expect(info).toMatchObject({ video: true, w: 320, audio: true, channels: 1 });
  expect(info.seconds).toBeGreaterThan(1.9);
  await aside.close();
});

test('the studio download notice shows its size; standard needs none', async ({ page }) => {
  await openTool(page, 'noise-remover');
  await expect(page.getByTestId('model-panel')).toHaveCount(0);
  await page.getByRole('radio', { name: 'Studio' }).click();
  await expect(page.getByTestId('model-panel')).toContainText(/noise removal model \(8\.\d MB\)/);
});

test('processing maths', () => {
  // FFT of 960 points (4·4·4·3·5) against a direct DFT.
  const fft = new FFT(960), re = Float64Array.from({ length: 960 }, (_, i) => Math.sin(i * 0.37) + (i % 7) / 7), im = new Float64Array(960);
  const want = [0, 1, 37, 480].map((k) => { let r = 0, m = 0; for (let n = 0; n < 960; n++) { r += re[n] * Math.cos((-2 * Math.PI * k * n) / 960); m += re[n] * Math.sin((-2 * Math.PI * k * n) / 960); } return [r, m]; });
  fft.forward(re, im);
  [0, 1, 37, 480].forEach((k, i) => { expect(re[k]).toBeCloseTo(want[i][0], 8); expect(im[k]).toBeCloseTo(want[i][1], 8); });
  // The model's own band layout (from its published filter bank).
  expect(erbWidths()).toEqual([2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 5, 5, 7, 7, 8, 10, 12, 13, 15, 18, 20, 24, 28, 31, 37, 42, 50, 56, 67]);
  expect(erbWidths().reduce((a, b) => a + b)).toBe(481);
  // Analysis then synthesis gives the input back.
  const x = voice(1).noisy, y = synthesize(analyze(x), x.length);
  let worst = 0;
  for (let i = 0; i < x.length; i++) worst = Math.max(worst, Math.abs(x[i] - y[i]));
  expect(worst).toBeLessThan(1e-5);
  // Loudness: a full-scale 997 Hz sine is −3.01 LUFS, so amplitude 0.1 is −23.01.
  const sine = Float32Array.from({ length: RATE * 5 }, (_, i) => 0.1 * Math.sin((2 * Math.PI * 997 * i) / RATE));
  expect(loudness(sine)).toBeCloseTo(-23.01, 1);
  expect(loudness(new Float32Array(RATE))).toBe(-Infinity);
  // Normalizing a loud sine to −16 LUFS would clip, so the gain is held at −1 dBFS peak.
  // A quiet recording with one loud click: reaching −16 LUFS would clip it, so the gain is held
  // where the peak is −1 dBFS.
  const click = sine.map((v) => v * 0.1);
  click[1000] = 0.9;
  const held = normalizeGain(click);
  expect(held.limited).toBe(true);
  expect(0.9 * held.gain).toBeCloseTo(10 ** (-1 / 20), 4);
  expect(normalizeGain(sine).limited).toBe(false);
  // Chunks cover every frame once, with warm-up before and look-ahead after.
  const cs = chunks(13_500);
  expect(cs.map((c) => c.keep)).toEqual([[0, 6000], [6000, 12000], [12000, 13500]]);
  expect(cs[1].feed).toEqual([5000, 12004]);
  expect(residual(100)).toBe(0);
  expect(residual(0)).toBeGreaterThan(residual(50));
});

for (const scheme of ['light', 'dark'] as const) {
  test(`accessibility (${scheme})`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await openTool(page, 'noise-remover');
    await page.evaluate((s) => { document.documentElement.dataset.scheme = s; }, scheme);
    await drop(page, 'memo.wav', 'audio/wav', wavFile(voice(2).noisy));
    await clean(page);
    await page.waitForTimeout(300);
    const v = await new AxeBuilder({ page }).include('.tool-root').withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
    expect(v.violations.map((x) => `${x.id}: ${x.nodes[0]?.target}`)).toEqual([]);
  });
}
