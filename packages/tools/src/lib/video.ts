// The video engine shared by Compress, Trim & Cut, Convert and Extract Audio (TOOL-130).
// Reading and writing containers is done by mediabunny (MPL-2.0); encoding and decoding by the
// browser's WebCodecs, which use the hardware where it has it. Loaded on demand (~0.7 MB).
import type * as MB from 'mediabunny';

let lib: Promise<typeof MB> | null = null;
export const loadMedia = () => (lib ??= import('mediabunny'));

export type Container = 'mp4' | 'webm' | 'mov' | 'mkv';
export type AudioFormat = 'mp3' | 'm4a' | 'wav';
export type OutKind = Container | AudioFormat;

export const MIME: Record<OutKind, string> = {
  mp4: 'video/mp4', webm: 'video/webm', mov: 'video/quicktime', mkv: 'video/x-matroska',
  mp3: 'audio/mpeg', m4a: 'audio/mp4', wav: 'audio/wav',
};

export const VIDEO_ACCEPT = 'video/*,.mp4,.m4v,.mov,.webm,.mkv,.ts,.mts';

export interface Info {
  duration: number;
  /** Size as shown (after rotation). */
  width: number;
  height: number;
  rotation: number;
  fps: number;
  videoCodec: string | null;
  audioCodec: string | null;
  channels: number;
  sampleRate: number;
  container: string;
}

/** A readable message for files the engine can't open. */
function unreadable(file: File | Blob) {
  const name = (file as File).name ?? '';
  if (/\.avi$/i.test(name)) return new Error('AVI files can’t be read in the browser yet. Convert them to MP4 with a desktop app first.');
  return new Error('This file couldn’t be read. Try MP4, MOV, WebM or MKV.');
}

export async function openInput(file: Blob) {
  const m = await loadMedia();
  const input = new m.Input({ formats: m.ALL_FORMATS, source: new m.BlobSource(file) });
  if (!(await input.canRead().catch(() => false))) { input.dispose(); throw unreadable(file); }
  return { m, input };
}

/** Duration, size, frame rate and codecs. */
export async function probe(file: Blob): Promise<Info> {
  const { input } = await openInput(file);
  try {
    const v = await input.getPrimaryVideoTrack();
    const a = await input.getPrimaryAudioTrack();
    const fmt = await input.getFormat();
    let fps = 0;
    if (v) { try { fps = (await v.computeFrameRateMetrics()).bestGuessFrameRate; } catch { fps = 0; } }
    return {
      duration: await input.computeDuration(),
      width: v?.displayWidth ?? 0,
      height: v?.displayHeight ?? 0,
      rotation: v?.rotation ?? 0,
      fps: Math.round(fps * 100) / 100,
      videoCodec: v?.codec ?? null,
      audioCodec: a?.codec ?? null,
      channels: a?.numberOfChannels ?? 0,
      sampleRate: a?.sampleRate ?? 0,
      container: fmt.name,
    };
  } finally { input.dispose(); }
}

// ---- Pure helpers (unit-tested) ----------------------------------------------------------

/** Even width and height with the short side at most `maxShort`, keeping the aspect ratio. */
export function fitSize(w: number, h: number, maxShort: number) {
  const k = maxShort > 0 ? Math.min(1, maxShort / Math.min(w, h)) : 1;
  const even = (x: number) => Math.max(2, Math.round((x * k) / 2) * 2);
  return { width: even(w), height: even(h) };
}

/**
 * Video bitrate (bits/s) to land under `targetBytes`, keeping 4% for the container and a
 * margin because encoders overshoot. Null when the target is too small to be watchable.
 */
export function bitrateFor(targetBytes: number, seconds: number, audioBps: number) {
  const total = (targetBytes * 8 * 0.9) / Math.max(seconds, 0.1);
  const video = total - audioBps;
  return video < 120_000 ? null : Math.floor(video);
}

/** Smallest target (in MB, rounded up) that `bitrateFor` accepts. */
export const minTargetMB = (seconds: number, audioBps: number) => Math.ceil((((120_000 + audioBps) * Math.max(seconds, 0.1)) / 8 / 0.9 / 1e6) * 10) / 10;

export interface Segment { start: number; end: number }

/** Sorted, merged, clamped segments, dropping empty ones. */
export function normalize(segs: Segment[], duration: number): Segment[] {
  const s = segs.map((x) => ({ start: Math.max(0, Math.min(x.start, x.end)), end: Math.min(duration, Math.max(x.start, x.end)) }))
    .filter((x) => x.end - x.start > 0.001).sort((a, b) => a.start - b.start);
  const out: Segment[] = [];
  for (const x of s) {
    const last = out.at(-1);
    if (last && x.start <= last.end + 1e-6) last.end = Math.max(last.end, x.end); else out.push({ ...x });
  }
  return out;
}

export const outName = (name: string, suffix: string, ext: string) => `${name.replace(/\.[^.]+$/, '') || 'video'}${suffix}.${ext}`;

// ---- Jobs --------------------------------------------------------------------------------

export interface JobOptions {
  onProgress?: (p: number) => void;
  signal?: AbortSignal;
}
export interface Result { blob: Blob; notes: string[] }

const aacChecks = new Map<string, Promise<void>>();
let aacFallback: Promise<void> | undefined;

async function nativeAacWorks(numberOfChannels: number, sampleRate: number) {
  let encoder: AudioEncoder | undefined;
  let sample: AudioData | undefined;
  try {
    // Capability queries can succeed even when the platform encoder fails on real input.
    let encoded = false;
    encoder = new AudioEncoder({
      output: () => { encoded = true; },
      error: () => { encoded = false; },
    });
    encoder.configure({ codec: 'mp4a.40.2', numberOfChannels, sampleRate, bitrate: 128_000 });
    const numberOfFrames = 2048;
    sample = new AudioData({
      format: 'f32-planar', numberOfChannels, sampleRate, numberOfFrames, timestamp: 0,
      data: new Float32Array(numberOfFrames * numberOfChannels),
    });
    encoder.encode(sample);
    await encoder.flush();
    return encoded;
  } catch {
    return false;
  } finally {
    sample?.close();
    if (encoder && encoder.state !== 'closed') encoder.close();
  }
}

async function ensureAac(numberOfChannels: number, sampleRate: number) {
  if (aacFallback) return aacFallback;
  const key = `${numberOfChannels}/${sampleRate}`;
  let check = aacChecks.get(key);
  if (!check) {
    check = (async () => {
      if (await nativeAacWorks(numberOfChannels, sampleRate)) return;
      aacFallback ??= import('@mediabunny/aac-encoder').then(({ registerAacEncoder }) => registerAacEncoder());
      await aacFallback;
    })();
    aacChecks.set(key, check);
  }
  await check;
}

async function outputFor(m: typeof MB, kind: OutKind) {
  const target = new m.BufferTarget();
  let format: MB.OutputFormat;
  switch (kind) {
    case 'mp4': format = new m.Mp4OutputFormat({ fastStart: 'in-memory' }); break;
    case 'mov': format = new m.MovOutputFormat({ fastStart: 'in-memory' }); break;
    case 'm4a': format = new m.Mp4OutputFormat({ fastStart: 'in-memory' }); break;
    case 'webm': format = new m.WebMOutputFormat(); break;
    case 'mkv': format = new m.MkvOutputFormat(); break;
    case 'wav': format = new m.WavOutputFormat(); break;
    case 'mp3': {
      if (!(await m.canEncodeAudio('mp3'))) (await import('@mediabunny/mp3-encoder')).registerMp3Encoder();
      format = new m.Mp3OutputFormat();
      break;
    }
  }
  return { output: new m.Output({ format, target }), target };
}

/** Why tracks were left out, as a person would say it. */
function discardNotes(c: MB.Conversion): string[] {
  return c.discardedTracks.map((d) => {
    const what = d.track.type === 'video' ? 'The video' : 'The sound';
    if (d.reason === 'discarded_by_user') return '';
    if (d.reason === 'undecodable_source_codec') return `${what} uses a format this browser can’t read (${d.track.codec ?? 'unknown'}), so it was left out.`;
    if (d.reason === 'no_encodable_target_codec') return `${what} couldn’t be saved: this browser can’t encode a format this file type allows.`;
    return `${what} was left out (${d.reason.replace(/_/g, ' ')}).`;
  }).filter(Boolean);
}

/**
 * One conversion: the engine copies streams when it can and re-encodes when it must. The details
 * stored in the original (where it was filmed, the phone model, title, comments) are left out:
 * by default the engine would copy them, and people share these files.
 */
export async function convert(file: Blob, kind: OutKind, conv: Omit<MB.ConversionOptions, 'input' | 'output'>, o: JobOptions = {}): Promise<Result> {
  const { m, input } = await openInput(file);
  const { output, target } = await outputFor(m, kind);
  try {
    const audioOptions = conv.audio;
    const forceCopy = conv.copy && conv.copy.mode === 'forced';
    if (kind !== 'm4a' && output.format.getSupportedAudioCodecs().includes('aac') && !forceCopy && typeof audioOptions !== 'function' && !Array.isArray(audioOptions)
      && !audioOptions?.discard && (!audioOptions?.codec || audioOptions.codec === 'aac')) {
      const audio = await input.getPrimaryAudioTrack();
      if (audio) await ensureAac(audioOptions?.numberOfChannels ?? audio.numberOfChannels, audioOptions?.sampleRate ?? audio.sampleRate);
    }
    const c = await m.Conversion.init({ input, output, showWarnings: false, tags: {}, ...conv });
    if (!c.isValid) {
      const why = discardNotes(c);
      throw new Error(why[0] ?? 'This file can’t be converted in this browser.');
    }
    const notes = discardNotes(c);
    c.onProgress = (p) => o.onProgress?.(p);
    const abort = () => { void c.cancel(); };
    o.signal?.addEventListener('abort', abort);
    try { await c.execute(); } finally { o.signal?.removeEventListener('abort', abort); }
    if (o.signal?.aborted) throw new DOMException('Cancelled', 'AbortError');
    return { blob: new Blob([target.buffer!], { type: MIME[kind] }), notes };
  } finally { input.dispose(); }
}

/**
 * Keeps several parts of a video and joins them, re-encoding (frame-accurate). Video and sound
 * are fed together so the file is written in order.
 */
export async function joinSegments(file: Blob, kind: Container, segs: Segment[], opts: { mute: boolean; rotate: number }, o: JobOptions = {}): Promise<Result> {
  const { m, input } = await openInput(file);
  const { output, target } = await outputFor(m, kind);
  const notes: string[] = [];
  try {
    const vt = await input.getPrimaryVideoTrack();
    const at = opts.mute ? null : await input.getPrimaryAudioTrack();
    const total = segs.reduce((t, s) => t + s.end - s.start, 0);
    let vsrc: MB.VideoSampleSource | null = null, asrc: MB.AudioSampleSource | null = null;
    if (vt) {
      if (!(await vt.canDecode())) throw new Error(`This browser can’t read the video’s format (${vt.codec ?? 'unknown'}).`);
      const codec = await m.getFirstEncodableVideoCodec(output.format.getSupportedVideoCodecs(), { width: vt.codedWidth, height: vt.codedHeight });
      if (!codec) throw new Error('This browser can’t encode video for this file type.');
      vsrc = new m.VideoSampleSource({ codec, bitrate: m.QUALITY_HIGH });
      output.addVideoTrack(vsrc, { rotation: (((vt.rotation + opts.rotate) % 360) as MB.Rotation) });
    }
    if (at) {
      if (!(await at.canDecode())) notes.push('The sound uses a format this browser can’t read, so it was left out.');
      else {
        const codecs = output.format.getSupportedAudioCodecs();
        if (codecs.includes('aac')) await ensureAac(at.numberOfChannels, at.sampleRate);
        const codec = await m.getFirstEncodableAudioCodec(codecs, { numberOfChannels: at.numberOfChannels, sampleRate: at.sampleRate });
        if (!codec) notes.push('The sound couldn’t be saved in this file type by this browser, so it was left out.');
        else { asrc = new m.AudioSampleSource({ codec, bitrate: m.QUALITY_HIGH }); output.addAudioTrack(asrc); }
      }
    }
    await output.start();
    const videoPart = async () => {
      if (!vt || !vsrc) return;
      const sink = new m.VideoSampleSink(vt);
      let offset = 0;
      for (const seg of segs) {
        for await (const s of sink.samples(seg.start, seg.end)) {
          if (o.signal?.aborted) { s.close(); throw new DOMException('Cancelled', 'AbortError'); }
          // The decoder also hands over the frame that ends right at the cut; it isn't shown.
          if (s.timestamp + s.duration <= seg.start + 1e-3) { s.close(); continue; }
          const t = Math.max(0, s.timestamp - seg.start);
          s.setTimestamp(offset + t);
          await vsrc.add(s);
          s.close();
          o.onProgress?.(Math.min(1, (offset + t) / total));
        }
        offset += seg.end - seg.start;
      }
      vsrc.close();
    };
    const audioPart = async () => {
      if (!at || !asrc) return;
      const sink = new m.AudioSampleSink(at);
      let offset = 0, next = 0;
      for (const seg of segs) {
        for await (const s of sink.samples(seg.start, seg.end)) {
          if (o.signal?.aborted) { s.close(); throw new DOMException('Cancelled', 'AbortError'); }
          // Drop the partial chunk before the cut, so timestamps only move forward.
          const t = offset + (s.timestamp - seg.start);
          if (t < next - 1e-4 || s.timestamp < seg.start - 1e-4) { s.close(); continue; }
          s.setTimestamp(t);
          next = t + s.duration;
          await asrc.add(s);
          s.close();
        }
        offset += seg.end - seg.start;
      }
      asrc.close();
    };
    try {
      await Promise.all([videoPart(), audioPart()]);
    } catch (e) { await output.cancel(); throw e; }
    await output.finalize();
    return { blob: new Blob([target.buffer!], { type: MIME[kind] }), notes };
  } finally { input.dispose(); }
}

/** The container to keep a file in when trimming: its own where possible. */
export function sameContainer(info: Info, name: string): Container {
  if (/webm/i.test(info.container) || /\.webm$/i.test(name)) return 'webm';
  if (/matroska/i.test(info.container) || /\.mkv$/i.test(name)) return 'mkv';
  if (/quicktime/i.test(info.container) || /\.mov$/i.test(name)) return 'mov';
  return 'mp4';
}

export async function encodableVideoCodecs(): Promise<string[]> {
  const m = await loadMedia();
  return m.getEncodableVideoCodecs(['avc', 'hevc', 'vp9', 'av1'], { width: 1920, height: 1080 });
}
