// Shared helpers for the Media tools (TOOL-24, TOOL-25).
import { messages, plainNumber } from '../i18n';
import en from '../i18n/en/media';
import { fixed } from './bytes';

const t = messages('media', en);

/** Wait for one event on a media element (rejects on its error event). */
export function once(el: HTMLMediaElement, type: string, timeout = 15000) {
  return new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => { done(); reject(new Error(t('stopped'))); }, timeout);
    const ok = () => { done(); resolve(); };
    const bad = () => { done(); reject(new Error(t('cantPlay'))); };
    const done = () => { clearTimeout(timer); el.removeEventListener(type, ok); el.removeEventListener('error', bad); };
    el.addEventListener(type, ok);
    el.addEventListener('error', bad);
  });
}

/**
 * Real duration of a media element. Files from MediaRecorder (screen and voice recordings)
 * often report Infinity until you seek far past the end, so do that once.
 */
export async function mediaDuration(el: HTMLMediaElement): Promise<number> {
  if (el.readyState < 1) await once(el, 'loadedmetadata');
  if (Number.isFinite(el.duration)) return el.duration;
  const p = once(el, 'durationchange').catch(() => {});
  el.currentTime = 1e101;
  await p;
  for (let i = 0; i < 20 && !Number.isFinite(el.duration); i++) await new Promise((r) => setTimeout(r, 50));
  const d = el.duration;
  el.currentTime = 0;
  return Number.isFinite(d) ? d : 0;
}

/** Seek and wait until the frame at `at` is ready to draw. */
export async function seekTo(el: HTMLVideoElement, at: number) {
  if (Math.abs(el.currentTime - at) < 1e-4 && el.readyState >= 2) return;
  const p = once(el, 'seeked');
  el.currentTime = at;
  await p;
}

/** "1:04.5", with the page's decimal sign. */
export const fmtTime = (s: number) => {
  if (!Number.isFinite(s)) return '–';
  const r = Math.round(s * 10) / 10; // first, so 59.97 is 1:00.0 and not 0:60.0
  const m = Math.floor(r / 60);
  const sec = r - m * 60;
  return `${m}:${fixed(sec, 1).padStart(4, '0')}`;
};

/** "1:02.5", "62.5", "1:02" → seconds (NaN when unreadable). A comma is a decimal sign, as in "1:02,5". */
export function parseTime(v: string): number {
  const parts = v.trim().replace(/,/g, '.').split(':').map(Number);
  if (!parts.length || parts.some((n) => Number.isNaN(n))) return NaN;
  return parts.reduce((a, n) => a * 60 + n, 0);
}

/* ---------- Audio (TOOL-24) ---------- */

/** 16-bit PCM WAV of [start, end) seconds of a decoded buffer, with optional linear fades. */
export function encodeWav(buf: AudioBuffer, start = 0, end = buf.duration, fadeIn = 0, fadeOut = 0, gain = 1): Blob {
  const rate = buf.sampleRate;
  const ch = buf.numberOfChannels;
  const a = Math.max(0, Math.floor(start * rate));
  const b = Math.min(buf.length, Math.ceil(end * rate));
  const n = Math.max(0, b - a);
  const out = new DataView(new ArrayBuffer(44 + n * ch * 2));
  const str = (o: number, s: string) => { for (let i = 0; i < s.length; i++) out.setUint8(o + i, s.charCodeAt(i)); };
  str(0, 'RIFF'); out.setUint32(4, 36 + n * ch * 2, true); str(8, 'WAVE');
  str(12, 'fmt '); out.setUint32(16, 16, true); out.setUint16(20, 1, true); out.setUint16(22, ch, true);
  out.setUint32(24, rate, true); out.setUint32(28, rate * ch * 2, true); out.setUint16(32, ch * 2, true); out.setUint16(34, 16, true);
  str(36, 'data'); out.setUint32(40, n * ch * 2, true);
  const data = Array.from({ length: ch }, (_, c) => buf.getChannelData(c));
  const fi = Math.round(fadeIn * rate);
  const fo = Math.round(fadeOut * rate);
  let o = 44;
  for (let i = 0; i < n; i++) {
    let g = gain;
    if (fi && i < fi) g *= i / fi;
    if (fo && i > n - fo) g *= (n - i) / fo;
    for (let c = 0; c < ch; c++) {
      const v = Math.max(-1, Math.min(1, data[c][a + i] * g));
      out.setInt16(o, v < 0 ? v * 0x8000 : v * 0x7fff, true);
      o += 2;
    }
  }
  return new Blob([out.buffer], { type: 'audio/wav' });
}

/** Peak (max abs) per bucket across channels, for drawing a waveform. */
export function peaks(buf: AudioBuffer, buckets: number): Float32Array {
  const out = new Float32Array(buckets);
  const step = buf.length / buckets;
  for (let c = 0; c < buf.numberOfChannels; c++) {
    const d = buf.getChannelData(c);
    for (let i = 0; i < buckets; i++) {
      const s = Math.floor(i * step), e = Math.min(d.length, Math.floor((i + 1) * step));
      let m = out[i];
      for (let k = s; k < e; k += 4) { const v = Math.abs(d[k]); if (v > m) m = v; }
      out[i] = m;
    }
  }
  return out;
}

/** Highest sample in the buffer (0–1), for normalizing. */
export function maxPeak(buf: AudioBuffer, start = 0, end = buf.duration) {
  let m = 0;
  const a = Math.floor(start * buf.sampleRate), b = Math.min(buf.length, Math.ceil(end * buf.sampleRate));
  for (let c = 0; c < buf.numberOfChannels; c++) { const d = buf.getChannelData(c); for (let i = a; i < b; i++) { const v = Math.abs(d[i]); if (v > m) m = v; } }
  return m;
}

/** The first container/codec this browser's MediaRecorder supports, from a preference list. */
export function pickMime(kind: 'audio' | 'video'): { mime: string; ext: string } {
  const list = kind === 'audio'
    ? ['audio/webm;codecs=opus', 'audio/ogg;codecs=opus', 'audio/mp4;codecs=mp4a.40.2', 'audio/mp4', 'audio/webm']
    : ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm', 'video/mp4;codecs=avc1,mp4a.40.2', 'video/mp4'];
  const mime = typeof MediaRecorder !== 'undefined' ? list.find((m) => MediaRecorder.isTypeSupported(m)) ?? '' : '';
  return { mime, ext: mime.includes('mp4') ? (kind === 'audio' ? 'm4a' : 'mp4') : mime.includes('ogg') ? 'ogg' : 'webm' };
}

/** A friendly message for getUserMedia / getDisplayMedia failures. */
export function captureError(e: unknown, what: 'microphone' | 'screen'): string {
  const name = (e as DOMException)?.name;
  if (name === 'NotAllowedError' || name === 'SecurityError') return t(what === 'screen' ? 'screenBlocked' : 'micBlocked');
  if (name === 'NotFoundError' || name === 'OverconstrainedError') return t(what === 'screen' ? 'screenMissing' : 'micMissing');
  if (name === 'NotReadableError') return t(what === 'screen' ? 'screenBusy' : 'micBusy');
  return (e as Error)?.message || t(what === 'screen' ? 'screenFailed' : 'micFailed');
}

export const stamp = () => new Date().toISOString().slice(0, 19).replace('T', '-').replace(/:/g, '');

/** Time for an input field: "4.5" under a minute, else "1:04.5". */
export const fmtInput = (s: number) => (s < 60 ? plainNumber(Math.round(s * 10) / 10) : fmtTime(s));
