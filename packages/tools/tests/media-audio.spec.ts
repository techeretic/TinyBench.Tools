import { readFileSync } from 'node:fs';
import type { Page } from '@playwright/test';
import { test, expect, openTool, download } from './helpers';

/** 16-bit mono WAV: `silent` seconds of silence, then `tone` seconds of a 440 Hz sine at `amp`. */
function wav(silent: number, tone: number, amp = 0.5, rate = 8000) {
  const n = Math.round((silent + tone) * rate);
  const b = Buffer.alloc(44 + n * 2);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVE', 8); b.write('fmt ', 12);
  b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(rate, 24); b.writeUInt32LE(rate * 2, 28);
  b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) {
    const t = i / rate;
    b.writeInt16LE(t < silent ? 0 : Math.round(Math.sin(2 * Math.PI * 440 * t) * amp * 32767), 44 + i * 2);
  }
  return b;
}
const samples = (b: Buffer) => { const out: number[] = []; for (let i = 44; i < b.length; i += 2) out.push(b.readInt16LE(i)); return out; };

/** Fake microphone and screen: an oscillator and an animated canvas. */
async function fakeDevices(page: Page, opts: { denyMic?: boolean } = {}) {
  await page.addInitScript(({ denyMic }) => {
    const tone = () => {
      const ac = new AudioContext();
      const o = ac.createOscillator();
      const d = ac.createMediaStreamDestination();
      o.connect(d); o.start();
      return d.stream;
    };
    navigator.mediaDevices.getUserMedia = async () => {
      if (denyMic) throw new DOMException('denied', 'NotAllowedError');
      return tone();
    };
    navigator.mediaDevices.getDisplayMedia = async (o?: DisplayMediaStreamOptions) => {
      const c = document.createElement('canvas');
      c.width = 320; c.height = 200;
      const g = c.getContext('2d')!;
      let f = 0;
      setInterval(() => { g.fillStyle = `hsl(${f++ * 10 % 360} 80% 50%)`; g.fillRect(0, 0, 320, 200); }, 33);
      const s = c.captureStream(30);
      if (o?.audio) tone().getAudioTracks().forEach((t) => s.addTrack(t));
      (window as unknown as { __screen: MediaStream }).__screen = s;
      return s;
    };
  }, opts);
}

test('audio trimmer: select a range, normalize and fade, download WAV', async ({ page }) => {
  await openTool(page, 'audio-trimmer');
  await page.setInputFiles('input[type=file]', { name: 'tone.wav', mimeType: 'audio/wav', buffer: wav(1, 1) });
  await expect(page.locator('.dropzone')).toContainText('0:02.0');
  await expect(page.locator('.dropzone')).toContainText('mono');

  await page.locator('#at-start').fill('1');
  await page.locator('#at-start').press('Enter');
  await page.locator('#at-end').fill('1.5');
  await page.locator('#at-end').press('Enter');
  await expect(page.locator('.stat', { hasText: 'selection' })).toContainText('0:00.5');
  await page.getByLabel('Normalize volume').check();
  const { path, name } = await download(page, () => page.getByRole('button', { name: 'Download WAV' }).click());
  expect(name).toBe('tone-trimmed.wav');
  const out = readFileSync(path);
  const s = samples(out);
  const rate = out.readUInt32LE(24); // decoded at the audio device's rate
  expect(Math.abs(s.length - rate / 2)).toBeLessThanOrEqual(2); // 0.5 s
  const peak = Math.max(...s.map(Math.abs));
  expect(peak).toBeGreaterThan(31000); // 0.5 amplitude raised to ~0.98

  // Fade in: starts from silence.
  await page.locator('#at-fi').fill('0.2');
  const faded = samples(readFileSync((await download(page, () => page.getByRole('button', { name: 'Download WAV' }).click())).path));
  expect(Math.max(...faded.slice(0, 200).map(Math.abs))).toBeLessThan(2500);

  // Play and stop.
  await page.getByRole('button', { name: 'Play selection' }).click();
  await page.getByRole('button', { name: 'Stop' }).click();
  await expect(page.getByRole('button', { name: 'Play selection' })).toBeVisible();
});

test('voice recorder: record, pause, stop, download both formats', async ({ page }) => {
  await fakeDevices(page);
  await openTool(page, 'voice-recorder');
  await page.getByRole('button', { name: 'Start recording' }).click();
  await expect(page.getByRole('status')).toHaveText('Recording.');
  await page.waitForTimeout(600);
  await page.getByRole('button', { name: 'Pause' }).click();
  await expect(page.getByRole('status')).toHaveText('Paused.');
  await page.getByRole('button', { name: 'Resume' }).click();
  await page.waitForTimeout(600);
  await page.getByRole('button', { name: 'Stop' }).click();
  await expect(page.getByRole('status')).toContainText('Saved Recording 1');
  await expect(page.locator('.vr-take')).toHaveCount(1);
  await page.getByLabel('Recording name').fill('Memo');
  const native = await download(page, () => page.getByRole('button', { name: /Download \.(webm|ogg|m4a)/ }).click());
  expect(native.name).toMatch(/^memo-.*\.(webm|ogg|m4a)$/);
  expect(readFileSync(native.path).length).toBeGreaterThan(1000);
  const w = await download(page, () => page.getByRole('button', { name: 'Download .wav' }).click());
  expect(readFileSync(w.path).toString('latin1', 0, 4)).toBe('RIFF');
  await page.getByRole('button', { name: 'Delete Memo' }).click();
  await expect(page.locator('.vr-take')).toHaveCount(0);
});

test('voice recorder: blocked microphone is explained', async ({ page }) => {
  await fakeDevices(page, { denyMic: true });
  await openTool(page, 'voice-recorder');
  await page.getByRole('button', { name: 'Start recording' }).click();
  await expect(page.getByRole('alert')).toContainText('Microphone access was blocked');
});

test('screen recorder: record with mic, stop from the browser bar, download', async ({ page }) => {
  await fakeDevices(page);
  await openTool(page, 'screen-recorder');
  await page.getByLabel('Include my microphone').check();
  await page.getByRole('button', { name: 'Choose what to record' }).click();
  await expect(page.getByRole('status')).toHaveText('Recording your screen.');
  await page.waitForTimeout(1200);
  // The browser's "Stop sharing" ends the video track.
  await page.evaluate(() => (window as unknown as { __screen: MediaStream }).__screen.getVideoTracks()[0].dispatchEvent(new Event('ended')));
  await expect(page.getByRole('status')).toContainText('Recording stopped');
  const video = page.getByLabel('Your recording');
  await expect(video).toBeVisible();
  const { path, name } = await download(page, () => page.getByRole('button', { name: /Download \.(webm|mp4)/ }).click());
  expect(name).toMatch(/^screen-recording-.*\.(webm|mp4)$/);
  expect(readFileSync(path).length).toBeGreaterThan(1000);
  await expect(page.getByRole('button', { name: 'Record again' })).toBeVisible();
});

/** Holds the microphone prompt open until window.answer(), and keeps every stream handed out. */
const slowMic = (page: Page) => page.evaluate(() => {
  const w = window as unknown as { answer: () => void; given: MediaStream[] };
  const real = navigator.mediaDevices.getUserMedia;
  const waiting: (() => void)[] = [];
  w.given = [];
  w.answer = () => waiting.splice(0).forEach((f) => f());
  navigator.mediaDevices.getUserMedia = async (c) => {
    await new Promise<void>((r) => waiting.push(r));
    const s = await real.call(navigator.mediaDevices, c);
    w.given.push(s);
    return s;
  };
});
const answer = (page: Page) => page.evaluate(() => (window as unknown as { answer: () => void }).answer());
const mics = (page: Page) => page.evaluate(() => (window as unknown as { given: MediaStream[] }).given.map((s) => s.getTracks()[0].readyState));

test('voice recorder: two clicks during the prompt leave no microphone on', async ({ page }) => {
  await fakeDevices(page);
  await openTool(page, 'voice-recorder');
  await slowMic(page);
  await page.getByRole('button', { name: 'Start recording' }).dblclick();
  await answer(page);
  await expect(page.getByRole('status')).toHaveText('Recording.');
  await page.waitForTimeout(500);
  await page.getByRole('button', { name: 'Stop' }).click();
  await expect(page.getByRole('status')).toContainText('Saved Recording 1');
  expect(await mics(page)).toEqual(['ended']);
});

test('screen recorder: sharing stopped during the microphone prompt records nothing', async ({ page }) => {
  await fakeDevices(page);
  await openTool(page, 'screen-recorder');
  await slowMic(page);
  await page.getByLabel('Include my microphone').check();
  await page.getByRole('button', { name: 'Choose what to record' }).click();
  await page.waitForFunction(() => !!(window as unknown as { __screen?: MediaStream }).__screen);
  await page.evaluate(() => (window as unknown as { __screen: MediaStream }).__screen.getTracks().forEach((t) => t.stop()));
  await answer(page);
  await expect(page.getByRole('alert')).toContainText('Screen sharing stopped before the recording began');
  expect(await mics(page)).toEqual(['ended']);
  await expect(page.getByRole('button', { name: 'Choose what to record' })).toBeVisible();
});
