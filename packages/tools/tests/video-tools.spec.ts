// Video Toolkit (TOOL-130): Compress, Trim & Cut, Convert and Extract Audio. Test videos are made
// in the page with the same engine (mediabunny + WebCodecs). Each frame's color encodes its
// index, so trims can be checked frame by frame.
import AxeBuilder from '@axe-core/playwright';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import type { Page } from '@playwright/test';
import { test, expect, openTool, download, allowConsole } from './helpers';
import { parseTime } from '../src/lib/media';
import { bitrateFor, fitSize, minTargetMB, normalize } from '../src/lib/video';

const require = createRequire(import.meta.url);
const MB_SRC = readFileSync(require.resolve('mediabunny').replace(/dist\/.*$/, 'dist/bundles/mediabunny.min.mjs'), 'utf8');

/** Loads the engine into the page as window.MB. */
async function engine(page: Page) {
  await page.evaluate(async (src) => {
    const w = window as unknown as { MB?: unknown };
    if (!w.MB) w.MB = await import(URL.createObjectURL(new Blob([src], { type: 'text/javascript' })));
  }, MB_SRC);
}

interface Make { w: number; h: number; seconds: number; fps?: number; bitrate?: number; audio?: boolean; format?: 'mp4' | 'webm'; tags?: Record<string, unknown> }
/** A test video: noisy (so it compresses measurably), with the frame index in its colors. */
async function makeVideo(tool: Page, o: Make): Promise<Buffer> {
  // In a page of its own showing a plain file, so nothing (like a tool page reloading) interrupts it.
  const page = await tool.context().newPage();
  await page.goto('/vendor/avif/avif_enc.js');
  await engine(page);
  const bytes = await page.evaluate(async (o) => {
    const MB = (window as any).MB;
    const fps = o.fps ?? 30;
    const out = new MB.Output({ format: o.format === 'webm' ? new MB.WebMOutputFormat() : new MB.Mp4OutputFormat({ fastStart: 'in-memory', ...(o.tags && { metadataFormat: 'udta' }) }), target: new MB.BufferTarget() });
    if (o.tags) out.setMetadataTags(o.tags);
    const c = new OffscreenCanvas(o.w, o.h);
    const g = c.getContext('2d')!;
    const vs = new MB.CanvasSource(c, { codec: o.format === 'webm' ? 'vp9' : 'avc', bitrate: o.bitrate ?? 8e6 });
    out.addVideoTrack(vs, { frameRate: fps });
    let as: any = null;
    if (o.audio !== false) { as = new MB.AudioSampleSource({ codec: 'opus', bitrate: 96000 }); out.addAudioTrack(as); }
    await out.start();
    // A detailed texture that pans, like a camera moving over a scene. (Fresh random noise in
    // every frame would be incompressible, which no real video is.)
    const tex = new OffscreenCanvas(o.w + 400, o.h + 200), tg = tex.getContext('2d')!;
    const sw = Math.ceil(tex.width / 12), sh = Math.ceil(tex.height / 12);
    const noise = new ImageData(sw, sh);
    for (let k = 0; k < noise.data.length; k += 4) { const v = (Math.random() * 255) | 0; noise.data[k] = v; noise.data[k + 1] = 255 - v; noise.data[k + 2] = (v * 7) & 255; noise.data[k + 3] = 255; }
    const small = new OffscreenCanvas(sw, sh);
    small.getContext('2d')!.putImageData(noise, 0, 0);
    tg.imageSmoothingEnabled = true;
    tg.drawImage(small, 0, 0, tex.width, tex.height);
    for (let i = 0; i < o.seconds * fps; i++) {
      g.drawImage(tex, -((i * 3) % 400), -((i * 2) % 200));
      // The frame index, in a solid block at the top left.
      g.fillStyle = `rgb(${(i % 8) * 32 + 16} ${(Math.floor(i / 8) % 8) * 32 + 16} 128)`;
      g.fillRect(0, 0, Math.min(200, o.w / 3), Math.min(200, o.h / 3));
      await vs.add(i / fps, 1 / fps);
      if (as) {
        const n = 48000 / fps, data = new Float32Array(n * 2);
        for (let k = 0; k < n; k++) { const s = Math.sin(((i * n + k) / 48000) * 2 * Math.PI * 440) * 0.3; data[k] = s; data[n + k] = s; }
        const sample = new MB.AudioSample({ data, format: 'f32-planar', numberOfChannels: 2, sampleRate: 48000, timestamp: i / fps });
        await as.add(sample);
        sample.close();
      }
    }
    vs.close(); as?.close();
    await out.finalize();
    // Base64, not a number array: a few MB as an array of numbers is too much to pass back.
    const u = new Uint8Array(out.target.buffer);
    let bin = '';
    for (let k = 0; k < u.length; k += 0x8000) bin += String.fromCharCode(...u.subarray(k, k + 0x8000));
    return btoa(bin);
  }, o);
  await page.close();
  return Buffer.from(bytes, 'base64');
}

/** What a saved file is: container, duration, size, tracks, and the frame index at `at` seconds. */
async function inspect(page: Page, path: string, at?: number) {
  await engine(page);
  return page.evaluate(async ([b, at]) => {
    const MB = (window as any).MB;
    const bytes = Uint8Array.from(atob(b as string), (ch) => ch.charCodeAt(0));
    const input = new MB.Input({ formats: MB.ALL_FORMATS, source: new MB.BufferSource(bytes) });
    const v = await input.getPrimaryVideoTrack(), a = await input.getPrimaryAudioTrack();
    let frame: number | null = null;
    if (v && at !== null) {
      const s = await new MB.VideoSampleSink(v).getSample(at as number);
      const c = new OffscreenCanvas(s.displayWidth, s.displayHeight);
      const g = c.getContext('2d')!;
      s.draw(g, 0, 0); s.close();
      const [r, gg] = g.getImageData(20, 20, 1, 1).data;
      frame = Math.round((r - 16) / 32) + 8 * Math.round((gg - 16) / 32);
    }
    return {
      format: (await input.getFormat()).name as string, duration: await input.computeDuration() as number,
      width: v?.displayWidth ?? 0, height: v?.displayHeight ?? 0, videoCodec: v?.codec ?? null, audioCodec: a?.codec ?? null, frame,
    };
  }, [readFileSync(path).toString('base64'), at ?? null] as const);
}

async function load(page: Page, slug: string, name: string, buffer: Buffer, mimeType = 'video/mp4') {
  await openTool(page, slug);
  await page.locator('.dropzone input[type=file]').first().setInputFiles({ name, mimeType, buffer });
  await expect(page.getByTestId('video-info')).toContainText(name, { timeout: 20_000 });
}
// The tests load a second copy of the engine to make and check videos; the page warns about it.
test.afterEach(({ errors }) => allowConsole(errors, /Mediabunny was loaded twice/));

const run = async (page: Page, button: string) => {
  await page.getByRole('button', { name: button }).click();
  await expect(page.getByTestId('video-result')).toBeVisible({ timeout: 120_000 });
  return download(page, () => page.getByTestId('video-result').getByRole('button', { name: 'Download' }).click());
};

test('the location, phone model and title of the original are not copied to the new file', async ({ page }) => {
  test.setTimeout(240_000);
  await openTool(page, 'convert-video');
  const src = await makeVideo(page, { w: 320, h: 240, seconds: 1, tags: { title: 'Secret title', raw: { '©xyz': '+48.8584+002.2945/', '©mod': 'Phone model X' } } });
  const secrets = ['+48.8584', 'Phone model X', 'Secret title'];
  for (const s of secrets) expect(src.includes(s), `the test video has "${s}"`).toBe(true);
  const clean = async (slug: string, button: string, setup?: () => Promise<unknown>) => {
    await load(page, slug, 'phone.mp4', src);
    await setup?.();
    const out = readFileSync((await run(page, button)).path);
    for (const s of secrets) expect(out.includes(s), `${slug} keeps "${s}"`).toBe(false);
  };
  await clean('convert-video', 'Convert to MOV', () => page.getByRole('radio', { name: 'MOV' }).click());
  await clean('compress-video', 'Compress video');
  await clean('trim-video', 'Trim video');
  await clean('extract-audio', 'Extract MP3');
});

test('compress a 1080p video to a target size and 720p', async ({ page }) => {
  test.setTimeout(240_000);
  await openTool(page, 'compress-video');
  const src = await makeVideo(page, { w: 1920, h: 1080, seconds: 4, bitrate: 16e6 });
  console.log(`source: ${(src.length / 1e6).toFixed(1)} MB`);
  await load(page, 'compress-video', 'phone.mp4', src);
  await expect(page.getByTestId('video-info')).toContainText('1920 × 1080');
  await page.getByLabel('Make it under (MB)').fill('1');
  await page.getByLabel('Resolution').selectOption({ label: '720p (1280 × 720)' });
  // This test browser's software H.264 encoder ignores bitrate (real devices' hardware encoders
  // don't); its VP9 encoder follows it, so the size target is checked with VP9.
  await page.getByLabel('Video format').selectOption('vp9');
  const t0 = Date.now();
  const d = await run(page, 'Compress video');
  const secs = (Date.now() - t0) / 1000;
  const size = readFileSync(d.path).length;
  console.log(`4 s 1080p, ${(src.length / 1e6).toFixed(1)} MB → ${(size / 1e6).toFixed(2)} MB in ${secs.toFixed(1)} s (software encoder)`);
  expect(d.name).toBe('phone-compressed.mp4');
  const out = await inspect(page, d.path);
  console.log(JSON.stringify(out));
  expect(size).toBeLessThanOrEqual(1e6);
  expect(src.length / size).toBeGreaterThan(5);
  expect([out.width, out.height]).toEqual([1280, 720]);
  expect(out.duration).toBeCloseTo(4, 0);
  expect(out.audioCodec).toBeTruthy();
  await expect(page.getByTestId('video-result-size')).toContainText('× smaller');

  // With H.264, which this browser's encoder can't size: VP9 is used instead, and the tool says so.
  await page.getByLabel('Video format').selectOption('avc');
  const h = await run(page, 'Compress video');
  expect(readFileSync(h.path).length).toBeLessThanOrEqual(1e6);
  await expect(page.getByTestId('video-result')).toContainText('saved with VP9 instead');
});

test('compress by quality without sound; too-small targets are refused', async ({ page }) => {
  test.setTimeout(120_000);
  await openTool(page, 'compress-video');
  const src = await makeVideo(page, { w: 640, h: 360, seconds: 2 });
  await load(page, 'compress-video', 'clip.mp4', src);
  await page.getByLabel('Make it under (MB)').fill('0.01');
  await expect(page.getByText(/For this video, choose at least [\d.]+ MB\./)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Compress video' })).toBeDisabled();
  await page.getByRole('radio', { name: 'Quality' }).click();
  await page.getByRole('radio', { name: 'Small file' }).click();
  await page.getByLabel('Remove the sound').check();
  const out = await inspect(page, (await run(page, 'Compress video')).path);
  expect(out.audioCodec).toBeNull();
  expect(out.width).toBe(640);
});

test('trim exactly, cut and join parts, rotate, and fast lossless trim', async ({ page }) => {
  test.setTimeout(240_000);
  await openTool(page, 'trim-video');
  const src = await makeVideo(page, { w: 640, h: 360, seconds: 2 });
  await load(page, 'trim-video', 'clip.mp4', src);
  await expect(page.getByTestId('vt-kept')).toContainText(/Keeping 0:02\.0\d\d of 0:02\.0\d\d/);
  // One part, frame-exact: 0.5 s → 1.5 s starts on frame 15.
  await page.getByLabel('Part 1 start (seconds)').fill('0.5');
  await page.getByLabel('Part 1 end (seconds)').fill('1.5');
  let out = await inspect(page, (await run(page, 'Trim video')).path, 0);
  expect(out.duration).toBeCloseTo(1, 1);
  expect(out.frame).toBe(15);

  // Two parts joined: 0–0.5 and 1.5–2; at 0.6 s we are 0.1 s into the second part (frame 48).
  await page.getByLabel('Part 1 start (seconds)').fill('0');
  await page.getByLabel('Part 1 end (seconds)').fill('0.5');
  await page.getByRole('button', { name: 'Add a part' }).click();
  await page.getByLabel('Part 2 start (seconds)').fill('1.5');
  await page.getByLabel('Part 2 end (seconds)').fill('2');
  await expect(page.getByTestId('vt-kept')).toContainText('in 2 parts joined together');
  out = await inspect(page, (await run(page, 'Cut and join')).path, 0.6);
  expect(out.duration).toBeCloseTo(1, 1);
  expect(out.frame).toBe(48);
  // Turned a quarter: portrait.
  await page.getByRole('radio', { name: '↻ 90°' }).click();
  out = await inspect(page, (await run(page, 'Cut and join')).path);
  expect([out.width, out.height]).toEqual([360, 640]);

  // Fast mode: copied, so at least the requested length (from the key frame before).
  await page.getByRole('button', { name: 'Remove part 2' }).click();
  await page.getByRole('radio', { name: 'No turn' }).click();
  await page.getByLabel('Part 1 start (seconds)').fill('0.5');
  await page.getByLabel('Part 1 end (seconds)').fill('1.5');
  await page.getByRole('radio', { name: 'Fast, no quality loss' }).click();
  out = await inspect(page, (await run(page, 'Trim video')).path);
  expect(out.duration).toBeGreaterThanOrEqual(0.95);
  expect(out.videoCodec).toBe('avc');
});

test('convert MP4 → WebM → MKV and back to MP4', async ({ page }) => {
  test.setTimeout(240_000);
  await openTool(page, 'convert-video');
  const src = await makeVideo(page, { w: 640, h: 360, seconds: 1 });
  await load(page, 'convert-video', 'clip.mp4', src);
  await page.getByRole('radio', { name: 'WebM' }).click();
  const webm = await run(page, 'Convert to WebM');
  expect(webm.name).toBe('clip.webm');
  let out = await inspect(page, webm.path);
  expect(out.format).toMatch(/webm/i);
  expect(['vp8', 'vp9', 'av1']).toContain(out.videoCodec);
  expect(out.audioCodec).toBe('opus');

  await load(page, 'convert-video', 'clip.webm', readFileSync(webm.path), 'video/webm');
  await page.getByRole('radio', { name: 'MKV' }).click();
  out = await inspect(page, (await run(page, 'Convert to MKV')).path);
  expect(out.format).toMatch(/matroska/i);
  await page.getByRole('radio', { name: 'MP4' }).click();
  out = await inspect(page, (await run(page, 'Convert to MP4')).path);
  expect(out.format).toMatch(/mp4/i);
  expect(out.duration).toBeCloseTo(1, 0);
});

test('MP4 export preserves AAC audio when the native AAC encoder fails', async ({ page }) => {
  await page.addInitScript(() => {
    const NativeAudioEncoder = window.AudioEncoder;
    window.AudioEncoder = class extends NativeAudioEncoder {
      override encode(data: AudioData) {
        if (this.useBrokenAac) throw new DOMException('Encoding error.', 'OperationError');
        super.encode(data);
      }

      private useBrokenAac = false;

      override configure(config: AudioEncoderConfig) {
        this.useBrokenAac = config.codec === 'mp4a.40.2';
        if (!this.useBrokenAac) super.configure(config);
      }
    };
  });
  await openTool(page, 'trim-video');
  const clip = await makeVideo(page, { w: 320, h: 180, seconds: 1 });
  await load(page, 'trim-video', 'clip.mp4', clip);
  await page.getByLabel('Part 1 start (seconds)').fill('0.25');
  const mp4 = await run(page, 'Trim video');
  expect((await inspect(page, mp4.path)).audioCodec).toBe('aac');
});

test('extract audio as MP3 and WAV; clear messages for M4A without AAC and for AVI', async ({ page }) => {
  test.setTimeout(180_000);
  await openTool(page, 'extract-audio');
  const src = await makeVideo(page, { w: 320, h: 180, seconds: 2 });
  await load(page, 'extract-audio', 'talk.mp4', src);
  const mp3 = await run(page, 'Extract MP3');
  expect(mp3.name).toBe('talk.mp3');
  const b = readFileSync(mp3.path);
  expect(b.subarray(0, 3).toString('latin1') === 'ID3' || (b[0] === 0xff && (b[1] & 0xe0) === 0xe0)).toBe(true);
  expect((await inspect(page, mp3.path)).duration).toBeCloseTo(2, 0);
  await page.getByRole('radio', { name: 'WAV' }).click();
  const wav = readFileSync((await run(page, 'Extract WAV')).path);
  expect(wav.subarray(0, 4).toString('latin1')).toBe('RIFF');
  expect(wav.length).toBeGreaterThan(2 * 48000 * 2 * 2 * 0.9); // 2 s, stereo, 16-bit
  // This test browser has no AAC encoder, and the source sound is Opus.
  if (!(await page.evaluate(async () => (await AudioEncoder.isConfigSupported({ codec: 'mp4a.40.2', sampleRate: 48000, numberOfChannels: 2 })).supported))) {
    await page.getByRole('radio', { name: 'M4A' }).click();
    await page.getByRole('button', { name: 'Extract M4A' }).click();
    await expect(page.getByText('This browser can’t make M4A (AAC) audio. Choose MP3 or WAV instead.')).toBeVisible({ timeout: 60_000 });
  }
  // A video with no sound, and an AVI.
  await load(page, 'extract-audio', 'silent.mp4', await makeVideo(page, { w: 320, h: 180, seconds: 1, audio: false }));
  await expect(page.getByText('This video has no sound to extract.')).toBeVisible();
  await page.locator('.dropzone input[type=file]').first().setInputFiles({ name: 'old.avi', mimeType: 'video/x-msvideo', buffer: Buffer.from('RIFF\0\0\0\0AVI LIST') });
  await expect(page.getByText('AVI files can’t be read in the browser yet.')).toBeVisible();
});

test('a decimal comma is read as one, in the target size and the times', async ({ page }) => {
  const src = await openTool(page, 'trim-video').then(() => makeVideo(page, { w: 320, h: 180, seconds: 2 }));
  await load(page, 'trim-video', 'clip.mp4', src);
  // Typed key by key: a browser's number field drops the comma, and 0,5 became 5.
  const type = async (label: string, text: string) => { await page.getByLabel(label).fill(''); await page.getByLabel(label).pressSequentially(text); };
  await type('Part 1 start (seconds)', '0,5');
  await type('Part 1 end (seconds)', '1.25');
  await expect(page.getByTestId('vt-kept')).toContainText('Keeping 0:00.750 of');
  await load(page, 'compress-video', 'clip.mp4', src);
  await type('Make it under (MB)', '0,01'); // was 1 MB
  await expect(page.getByText(/For this video, choose at least/)).toBeVisible();
  await type('Make it under (MB)', '12,5');
  await expect(page.getByText(/For this video, choose at least/)).toHaveCount(0);
  await page.getByLabel('Resolution').focus();
  await expect(page.getByLabel('Make it under (MB)')).toHaveValue('12.5'); // was 125
  expect(['4.5', '4,5', '1:04.5', '1:04,5', '1:02', 'x', '1,2,3'].map(parseTime)).toEqual([4.5, 4.5, 64.5, 64.5, 62, NaN, NaN]);
});

test('sizes, bitrates and parts', () => {
  expect(fitSize(1920, 1080, 720)).toEqual({ width: 1280, height: 720 });
  expect(fitSize(1080, 1920, 720)).toEqual({ width: 720, height: 1280 });
  expect(fitSize(1918, 1078, 0)).toEqual({ width: 1918, height: 1078 });
  expect(fitSize(1000, 563, 480)).toEqual({ width: 852, height: 480 });
  // 25 MB for 60 s with 96 kbps sound: about 2.9 Mbps of video.
  expect(bitrateFor(25e6, 60, 96_000)).toBe(2_904_000);
  expect(bitrateFor(0.1e6, 60, 96_000)).toBeNull();
  expect(bitrateFor(minTargetMB(60, 96_000) * 1e6, 60, 96_000)).not.toBeNull();
  expect(normalize([{ start: 5, end: 3 }, { start: 0, end: 1 }, { start: 0.5, end: 2 }, { start: 9, end: 12 }, { start: 4, end: 4 }], 10))
    .toEqual([{ start: 0, end: 2 }, { start: 3, end: 5 }, { start: 9, end: 10 }]);
});

for (const scheme of ['light', 'dark'] as const) {
  test(`accessibility (${scheme})`, async ({ page }) => {
    test.setTimeout(120_000);
    await page.emulateMedia({ colorScheme: scheme });
    await openTool(page, 'trim-video');
    const src = await makeVideo(page, { w: 320, h: 180, seconds: 1 });
    for (const slug of ['compress-video', 'trim-video', 'convert-video', 'extract-audio']) {
      await load(page, slug, 'clip.mp4', src);
      await page.evaluate((s) => { document.documentElement.dataset.scheme = s; }, scheme);
      await page.waitForTimeout(300);
      const v = await new AxeBuilder({ page }).include('.tool-root').withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
      expect(v.violations.map((x) => `${slug} ${x.id}: ${x.nodes[0]?.target}`)).toEqual([]);
    }
  });
}
