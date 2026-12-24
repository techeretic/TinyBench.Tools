// HEIC & RAW Converter (TOOL-129): turns phone HEIC/HEIF photos and camera RAW files into JPEG,
// PNG, WebP or AVIF, keeping their EXIF (optionally without the location).
//
// Decoders, both loaded only when a file needs them and served by the site (tools-assets):
// - HEIC/HEIF: libheif 1.23.7 (LGPL-3.0) in vendor/heif, run in a pool of workers (heic.worker.ts).
// - RAW: LibRaw (LGPL-2.1 / CDDL-1.0) via libraw-wasm 1.6.0 in vendor/libraw, in its own worker.
//   One RAW file at a time: a 24-megapixel RAW needs a few hundred MB while decoding.
import { assetUrl } from '../config';
import { encodeAvif } from './avif';
import { fromCamera, hasGps, heifExif, jpegWithExif, pngWithExif, readTiff, webpWithExif, writeTiff, type CameraInfo, type Exif } from './photo-exif';

export type OutType = 'image/jpeg' | 'image/png' | 'image/webp' | 'image/avif';
export const OUT_EXT: Record<OutType, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/avif': 'avif' };

export { RAW_EXT, kindOf, type Kind } from './photo-kind';
import { kindOf } from './photo-kind';
import { errorText } from '../i18n/error-text';

export interface RawOptions {
  /** As shot (the camera's white balance), auto, or none (daylight, the sensor's native balance). */
  wb: 'camera' | 'auto' | 'daylight';
  /** Exposure change in stops, −2 to +3. */
  ev: number;
  /** Half the width and height: about four times faster, for previews and the web. */
  half: boolean;
}

export interface Options { type: OutType; quality: number; keepExif: boolean; dropGps: boolean; raw: RawOptions }

export interface Result {
  name: string;
  blob: Blob;
  w: number;
  h: number;
  /** Scaled down to fit this device's largest canvas. */
  scaled: boolean;
  /** EXIF written to the file: 'kept', 'kept-no-gps', 'none' (no EXIF in the original) or 'unsupported' (AVIF). */
  exif: 'kept' | 'kept-no-gps' | 'none' | 'unsupported' | 'removed';
  hadGps: boolean;
  /** RAW from a camera the decoder doesn't fully support yet: the camera's own JPEG preview was used. */
  preview?: boolean;
  camera?: string;
}

/* ---------------- HEIC: a pool of workers ---------------- */

type Job = { resolve: (r: HeicOut) => void; reject: (e: Error) => void };
type HeicOut = { w: number; h: number; scaled: boolean; bytes?: ArrayBuffer; pixels?: ArrayBuffer };

export class HeicPool {
  private workers: { w: Worker; busy: boolean }[] = [];
  private queue: { msg: Record<string, unknown>; transfer: Transferable[]; job: Job }[] = [];
  private jobs = new Map<number, Job>();
  private next = 0;
  constructor(size: number) {
    for (let i = 0; i < size; i++) {
      const w = new Worker(new URL('./heic.worker.ts', import.meta.url), { type: 'module' });
      const slot = { w, busy: false };
      w.onmessage = (e) => {
        const job = this.jobs.get(e.data.id);
        this.jobs.delete(e.data.id);
        slot.busy = false;
        if (e.data.error) job?.reject(new Error(errorText(e.data.error))); else job?.resolve(e.data);
        this.pump();
      };
      w.onerror = (e) => { e.preventDefault(); for (const j of this.jobs.values()) j.reject(new Error(e.message || errorText({ code: 'heicNotStarted' }))); this.jobs.clear(); slot.busy = false; };
      this.workers.push(slot);
    }
  }
  run(bytes: ArrayBuffer, type: string, quality: number): Promise<HeicOut> {
    return new Promise((resolve, reject) => {
      this.queue.push({ msg: { base: new URL(assetUrl('vendor/heif/'), location.href).href, bytes, type, quality }, transfer: [bytes], job: { resolve, reject } });
      this.pump();
    });
  }
  private pump() {
    for (const slot of this.workers) {
      if (slot.busy || !this.queue.length) continue;
      const { msg, transfer, job } = this.queue.shift()!;
      const id = this.next++;
      this.jobs.set(id, job);
      slot.busy = true;
      slot.w.postMessage({ ...msg, id }, transfer);
    }
  }
  close() { this.workers.forEach((s) => s.w.terminate()); }
}

/* ---------------- RAW: LibRaw's worker ---------------- */

export class RawWorker {
  private w = new Worker(new URL(assetUrl('vendor/libraw/worker.js'), location.href).href, { type: 'module' });
  private pending = new Map<number, { resolve: (v: unknown) => void; reject: (e: Error) => void }>();
  private next = 0;
  constructor() {
    this.w.onmessage = ({ data }) => {
      const p = this.pending.get(data?.id);
      if (!p) return;
      this.pending.delete(data.id);
      if (data.error) p.reject(new Error(data.error)); else p.resolve(data.out);
    };
    this.w.onerror = (e) => { e.preventDefault(); for (const p of this.pending.values()) p.reject(new Error(e.message || errorText({ code: 'rawNotStarted' }))); this.pending.clear(); };
  }
  call<T>(fn: string, ...args: unknown[]): Promise<T> {
    return new Promise((resolve, reject) => {
      const id = this.next++;
      this.pending.set(id, { resolve: resolve as (v: unknown) => void, reject });
      this.w.postMessage({ id, fn, args }, args.filter((a): a is Uint8Array => a instanceof Uint8Array).map((a) => a.buffer));
    });
  }
  close() { this.w.terminate(); }
}

export interface RawMeta {
  camera_make?: string; camera_model?: string; iso_speed?: number; shutter?: number; aperture?: number; focal_len?: number;
  timestamp?: Date | number; artist?: string; desc?: string; software?: string;
  lens?: { Lens?: string; LensMake?: string; FocalLengthIn35mmFormat?: number };
  thumb_width?: number;
  gps_data?: { latitude: [number, number, number]; longitude: [number, number, number]; altitude: number; latref: string | null; longref: string | null; altref: number; gpsparsed: boolean };
}

/** LibRaw's metadata as camera info for a new EXIF block. */
export function cameraInfo(m: RawMeta): CameraInfo {
  const c: CameraInfo = {
    make: m.camera_make?.trim() || undefined, model: m.camera_model?.trim() || undefined,
    iso: m.iso_speed, exposure: m.shutter, fNumber: m.aperture, focal: m.focal_len,
    artist: m.artist?.trim() || undefined, description: m.desc?.trim() || undefined, software: m.software?.trim() || undefined,
    lens: m.lens?.Lens?.trim() || undefined, lensMake: m.lens?.LensMake?.trim() || undefined, focal35: m.lens?.FocalLengthIn35mmFormat,
  };
  // LibRaw reads the camera's local time as if it were UTC (the decoder has no time zone).
  const ts = m.timestamp instanceof Date ? m.timestamp.getTime() : typeof m.timestamp === 'number' ? m.timestamp * 1000 : 0;
  if (ts > 0) {
    const d = new Date(ts);
    c.taken = { y: d.getUTCFullYear(), mo: d.getUTCMonth() + 1, d: d.getUTCDate(), h: d.getUTCHours(), mi: d.getUTCMinutes(), s: d.getUTCSeconds() };
  }
  const g = m.gps_data;
  if (g?.gpsparsed && g.latref && g.longref && (g.latitude.some(Boolean) || g.longitude.some(Boolean))) {
    c.gps = { lat: g.latitude, latRef: g.latref, lon: g.longitude, lonRef: g.longref, alt: g.altitude, altRef: g.altref };
  }
  return c;
}

/** Overall colour and contrast of a picture, from a 48 × 48 thumbnail. */
export async function looks(src: ImageBitmapSource): Promise<{ rg: number; bg: number; contrast: number }> {
  const bmp = await createImageBitmap(src, { resizeWidth: 48, resizeHeight: 48, resizeQuality: 'medium' });
  const c = new OffscreenCanvas(48, 48), x = c.getContext('2d')!;
  x.drawImage(bmp, 0, 0); bmp.close();
  const d = x.getImageData(0, 0, 48, 48).data;
  let r = 0, g = 0, b = 0, l = 0, l2 = 0;
  const n = d.length / 4;
  for (let i = 0; i < d.length; i += 4) { r += d[i]; g += d[i + 1]; b += d[i + 2]; const y = 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]; l += y; l2 += y * y; }
  const mean = l / n, sd = Math.sqrt(Math.max(0, l2 / n - mean * mean));
  return { rg: Math.log((r + n) / (g + n)), bg: Math.log((b + n) / (g + n)), contrast: sd / (mean + 1) };
}

/**
 * How far a decode is from the camera's own preview: colour cast (log ratios) and contrast. A
 * camera newer than the decoder gives tinted, washed-out pictures, far from its preview.
 */
export function mismatch(a: { rg: number; bg: number; contrast: number }, p: { rg: number; bg: number; contrast: number }) {
  return { cast: Math.hypot(a.rg - p.rg, a.bg - p.bg), contrast: a.contrast / (p.contrast || 1) };
}

/** Beyond these, a decode is too far from the camera's preview to be right (see mismatch). Set from
 * camera samples: supported cameras measured a cast of 0.04–0.29 and contrast 1.05–1.6; a camera
 * newer than the decoder (2025) measured 0.63 and 0.73. */
export const CAST_LIMIT = 0.45, CONTRAST_LIMIT = 0.6;

/** LibRaw settings for the options. */
export function rawSettings(o: RawOptions) {
  const shift = Math.pow(2, Math.max(-2, Math.min(3, o.ev)));
  return {
    useCameraWb: o.wb === 'camera', useAutoWb: o.wb === 'auto', halfSize: o.half,
    outputBps: 8, outputColor: 1, userQual: 3, userFlip: -1,
    expCorrec: o.ev !== 0, expShift: shift, expPreser: shift > 1 ? 0.8 : 0,
  };
}

/* ---------------- Encoding and EXIF ---------------- */

function canvasFits(w: number, h: number) {
  try {
    const c = new OffscreenCanvas(w, h);
    const x = c.getContext('2d');
    if (!x) return false;
    x.fillStyle = '#ff0000'; x.fillRect(w - 1, h - 1, 1, 1);
    return x.getImageData(w - 1, h - 1, 1, 1).data[0] === 255;
  } catch { return false; }
}

export async function encodePixels(rgba: Uint8ClampedArray, w: number, h: number, type: OutType, quality: number) {
  let W = w, H = h, scaled = false;
  let src: ImageData | ImageBitmap = new ImageData(rgba as Uint8ClampedArray<ArrayBuffer>, w, h);
  if (!canvasFits(w, h)) {
    const k = Math.sqrt(16_000_000 / (w * h));
    W = Math.floor(w * k); H = Math.floor(h * k); scaled = true;
    src = await createImageBitmap(src, { resizeWidth: W, resizeHeight: H, resizeQuality: 'high' });
  }
  if (type === 'image/avif') {
    const c = document.createElement('canvas');
    c.width = W; c.height = H;
    const x = c.getContext('2d')!;
    if (src instanceof ImageData) x.putImageData(src, 0, 0); else x.drawImage(src, 0, 0);
    const blob = await encodeAvif(c, quality);
    c.width = c.height = 0;
    return { blob, w: W, h: H, scaled };
  }
  const c = new OffscreenCanvas(W, H);
  const x = c.getContext('2d')!;
  if (src instanceof ImageData) x.putImageData(src, 0, 0); else x.drawImage(src, 0, 0);
  return { blob: await c.convertToBlob({ type, quality }), w: W, h: H, scaled };
}

/** Writes the EXIF into the encoded file where the format allows it. */
async function withExif(blob: Blob, exif: Exif | null, o: Options, w: number, h: number): Promise<{ blob: Blob; exif: Result['exif'] }> {
  if (!o.keepExif) return { blob, exif: 'removed' };
  if (!exif) return { blob, exif: 'none' };
  if (o.type === 'image/avif') return { blob, exif: 'unsupported' };
  const tiff = writeTiff(exif, { dropGps: o.dropGps });
  const b = new Uint8Array(await blob.arrayBuffer());
  const out = o.type === 'image/jpeg' ? jpegWithExif(b, tiff) : o.type === 'image/png' ? pngWithExif(b, tiff) : webpWithExif(b, tiff, w, h);
  return { blob: new Blob([out as BlobPart], { type: o.type }), exif: o.dropGps && hasGps(exif) ? 'kept-no-gps' : 'kept' };
}

export function outName(name: string, type: OutType) {
  return `${name.replace(/\.[^.]+$/, '') || 'photo'}.${OUT_EXT[type]}`;
}

/** Converts files one by one (RAW) or several at once (HEIC), reporting each as it finishes. */
export class Converter {
  private heic: HeicPool | null = null;
  private raw: RawWorker | null = null;
  constructor(private workers = Math.max(1, Math.min(4, (navigator.hardwareConcurrency || 4) - 1))) {}

  async convert(file: File, o: Options): Promise<Result> {
    const kind = kindOf(file);
    if (kind === 'heic') return this.convertHeic(file, o);
    if (kind === 'raw') return this.convertRaw(file, o);
    throw new Error(errorText({ code: 'notHeicOrRaw' }));
  }

  private async convertHeic(file: File, o: Options): Promise<Result> {
    const buf = await file.arrayBuffer();
    let exif: Exif | null = null;
    try { const t = heifExif(new Uint8Array(buf)); exif = t ? readTiff(t) : null; } catch { exif = null; }
    this.heic ??= new HeicPool(this.workers);
    const r = await this.heic.run(buf, o.type === 'image/avif' ? 'pixels' : o.type, o.quality);
    let blob: Blob, w = r.w, h = r.h, scaled = r.scaled;
    if (r.pixels) {
      const e = await encodePixels(new Uint8ClampedArray(r.pixels), r.w, r.h, o.type, o.quality);
      blob = e.blob; w = e.w; h = e.h; scaled ||= e.scaled;
    } else blob = new Blob([r.bytes!], { type: o.type });
    const x = await withExif(blob, exif, o, w, h);
    const camera = exif ? [str(exif, 0x010f), str(exif, 0x0110)].filter(Boolean).join(' ') : '';
    return { name: outName(file.name, o.type), blob: x.blob, w, h, scaled, exif: x.exif, hadGps: hasGps(exif), camera: camera || undefined };
  }

  private async convertRaw(file: File, o: Options): Promise<Result> {
    this.raw ??= new RawWorker();
    const bytes = new Uint8Array(await file.arrayBuffer());
    await this.raw.call('open', bytes, rawSettings(o.raw));
    const meta = await this.raw.call<RawMeta>('metadata', true);
    const info = cameraInfo(meta);
    const exif = fromCamera(info);
    const camera = [info.make, info.model].filter(Boolean).join(' ') || undefined;
    const img = await this.raw.call<{ width: number; height: number; colors: number; bits: number; data: Uint8Array }>('imageData');
    if (!img?.data || img.bits !== 8) throw new Error(errorText({ code: 'rawFailed' }));
    const n = img.width * img.height, rgba = new Uint8ClampedArray(n * 4), src = img.data;
    if (img.colors === 3) for (let i = 0, j = 0; i < n; i++, j += 3) { rgba[i * 4] = src[j]; rgba[i * 4 + 1] = src[j + 1]; rgba[i * 4 + 2] = src[j + 2]; rgba[i * 4 + 3] = 255; }
    else for (let i = 0; i < n; i++) { rgba[i * 4] = rgba[i * 4 + 1] = rgba[i * 4 + 2] = src[i * img.colors]; rgba[i * 4 + 3] = 255; }
    // Check the decode against the camera's own JPEG preview: if the camera is newer than the
    // decoder the colours come out wrong, and the preview (when it's big enough) is used instead.
    if (o.raw.wb === 'camera' && meta.thumb_width && meta.thumb_width >= 1000) {
      const th = await this.raw.call<{ data: Uint8Array; format: string } | undefined>('thumbnailData').catch(() => undefined);
      if (th?.format === 'jpeg' && th.data?.length) {
        try {
          const pBlob = new Blob([th.data as BlobPart], { type: 'image/jpeg' });
          const m = mismatch(await looks(new ImageData(rgba, img.width, img.height)), await looks(pBlob));
          if (m.cast > CAST_LIMIT || m.contrast < CONTRAST_LIMIT) {
            const bmp = await createImageBitmap(pBlob, { imageOrientation: 'from-image' });
            const c = new OffscreenCanvas(bmp.width, bmp.height);
            c.getContext('2d')!.drawImage(bmp, 0, 0);
            bmp.close();
            const px = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data;
            const e = await encodePixels(px, c.width, c.height, o.type, o.quality);
            const x = await withExif(e.blob, exif, o, e.w, e.h);
            return { name: outName(file.name, o.type), blob: x.blob, w: e.w, h: e.h, scaled: e.scaled, exif: x.exif, hadGps: !!info.gps, camera, preview: true };
          }
        } catch { /* keep the decode */ }
      }
    }
    const e = await encodePixels(rgba, img.width, img.height, o.type, o.quality);
    const x = await withExif(e.blob, exif, o, e.w, e.h);
    return { name: outName(file.name, o.type), blob: x.blob, w: e.w, h: e.h, scaled: e.scaled, exif: x.exif, hadGps: !!info.gps, camera };
  }

  close() { this.heic?.close(); this.raw?.close(); this.heic = null; this.raw = null; }
}

function str(x: Exif, tag: number) {
  const e = [...x.ifd0, ...x.exif].find((v) => v.tag === tag && v.type === 2);
  return e ? new TextDecoder().decode(e.bytes).replace(/\0+$/, '').trim() : '';
}
