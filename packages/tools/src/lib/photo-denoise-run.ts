// Photo Noise Remover (#12): reading photos into 16-bit pictures, running the AI model, and
// writing the result with the photo's EXIF. The maths is in photo-denoise.ts.
import { messages } from '../i18n';
import en from '../i18n/en/photo-noise-remover';
import { errorText } from '../i18n/error-text';
import type { ModelSession } from './ai-runtime';
import { encodeAvif } from './avif';
import { CAST_LIMIT, CONTRAST_LIMIT, HeicPool, RawWorker, cameraInfo, encodePixels, looks, mismatch, rawSettings, type RawMeta } from './heic-raw';
import { kindOf } from './photo-kind';
import { fromCamera, hasGps, heifExif, jpegWithExif, pngWithExif, readTiff, webpWithExif, writeTiff, type Exif } from './photo-exif';
import { denoiseTiles, fromLinear16, fromRgba8, imageExif, isoOf, png16, png16Rows, tiff16, toRgba8, TILE, type Img16 } from './photo-denoise';

const t = messages('photo-noise-remover', en);

export type OutFormat = 'image/jpeg' | 'image/png' | 'image/webp' | 'image/avif' | 'png16' | 'tiff16';
export const FORMAT_EXT: Record<OutFormat, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/avif': 'avif', png16: 'png', tiff16: 'tif' };

export interface Photo {
  img: Img16;
  exif: Exif | null;
  iso?: number;
  camera?: string;
  kind: 'raw' | 'heic' | 'other';
  /** A RAW file from a camera newer than the decoder: its own JPEG preview was used (8-bit). */
  preview?: boolean;
}

/** Opens photos: camera RAW at 16 bits from the decoder's linear output, the rest at 8 bits. */
export class Reader {
  private raw: RawWorker | null = null;
  private heic: HeicPool | null = null;

  async read(file: File): Promise<Photo> {
    const kind = kindOf(file);
    if (kind === 'raw') return this.readRaw(file);
    const bytes = new Uint8Array(await file.arrayBuffer());
    let exif: Exif | null = null;
    try { const t = kind === 'heic' ? heifExif(bytes) : imageExif(bytes); exif = t ? readTiff(t) : null; } catch { exif = null; }
    let img: Img16;
    if (kind === 'heic') {
      this.heic ??= new HeicPool(1);
      const r = await this.heic.run(bytes.slice().buffer, 'pixels', 1);
      img = fromRgba8(new Uint8Array(r.pixels!), r.w, r.h);
    } else {
      const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' }).catch(() => { throw new Error(t('notAPhoto')); });
      const c = new OffscreenCanvas(bmp.width, bmp.height), x = c.getContext('2d', { willReadFrequently: true })!;
      x.drawImage(bmp, 0, 0); bmp.close();
      img = fromRgba8(x.getImageData(0, 0, c.width, c.height).data, c.width, c.height);
      c.width = c.height = 0;
    }
    const camera = exif ? [tagText(exif, 0x010f), tagText(exif, 0x0110)].filter(Boolean).join(' ') : '';
    return { img, exif, iso: isoOf(exif), camera: camera || undefined, kind };
  }

  private async readRaw(file: File): Promise<Photo> {
    this.raw ??= new RawWorker();
    const bytes = new Uint8Array(await file.arrayBuffer());
    // 16 bits, linear (no tone curve), camera white balance, the decoder's usual brightness.
    await this.raw.call('open', bytes, { ...rawSettings({ wb: 'camera', ev: 0, half: false }), outputBps: 16, gamm: [1, 1] });
    const meta = await this.raw.call<RawMeta>('metadata', true);
    const info = cameraInfo(meta);
    const exif = fromCamera(info);
    const camera = [info.make, info.model].filter(Boolean).join(' ') || undefined;
    const d = await this.raw.call<{ width: number; height: number; colors: number; bits: number; data: Uint8Array | Uint16Array }>('imageData');
    if (!d?.data || d.bits !== 16) throw new Error(errorText({ code: 'rawFailed' }));
    const u16 = d.data instanceof Uint16Array ? d.data : new Uint16Array(d.data.buffer, d.data.byteOffset, d.data.byteLength >> 1);
    const img = fromLinear16(u16, d.width, d.height, d.colors);
    // A camera newer than the decoder comes out tinted and flat: then use its own JPEG preview.
    if (meta.thumb_width && meta.thumb_width >= 1000) {
      const th = await this.raw.call<{ data: Uint8Array; format: string } | undefined>('thumbnailData').catch(() => undefined);
      if (th?.format === 'jpeg' && th.data?.length) {
        try {
          const pBlob = new Blob([th.data as BlobPart], { type: 'image/jpeg' });
          const small = shrinkFast(img, 256);
          const m = mismatch(await looks(new ImageData(toRgba8(small), small.w, small.h)), await looks(pBlob));
          if (m.cast > CAST_LIMIT || m.contrast < CONTRAST_LIMIT) {
            const bmp = await createImageBitmap(pBlob, { imageOrientation: 'from-image' });
            const c = new OffscreenCanvas(bmp.width, bmp.height), x = c.getContext('2d')!;
            x.drawImage(bmp, 0, 0); bmp.close();
            return { img: fromRgba8(x.getImageData(0, 0, c.width, c.height).data, c.width, c.height), exif, iso: info.iso, camera, kind: 'raw', preview: true };
          }
        } catch { /* keep the decode */ }
      }
    }
    return { img, exif, iso: info.iso, camera, kind: 'raw' };
  }

  close() { this.raw?.close(); this.heic?.close(); this.raw = null; this.heic = null; }
}

/** Nearest-pixel thumbnail exactly `w` wide (for the colour check only). */
function shrinkFast(img: Img16, w: number): Img16 {
  w = Math.min(w, img.w);
  const h = Math.round((w * img.h) / img.w), out = new Uint16Array(w * h * 3);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const p = (Math.floor((y * img.h) / h) * img.w + Math.floor((x * img.w) / w)) * 3, q = (y * w + x) * 3;
    out[q] = img.data[p]; out[q + 1] = img.data[p + 1]; out[q + 2] = img.data[p + 2];
  }
  return { w, h, data: out };
}

function tagText(x: Exif, tag: number) {
  const e = [...x.ifd0, ...x.exif].find((v) => v.tag === tag && v.type === 2);
  return e ? new TextDecoder().decode(e.bytes).replace(/\0+$/, '').trim() : '';
}

/** The AI model over the photo, tile by tile. */
export function aiDenoise(img: Img16, s: ModelSession, onTile?: (done: number, total: number) => void, stop?: () => boolean): Promise<Img16> {
  return denoiseTiles(img, async (t) => {
    const res = await s.run({ [s.inputs[0]]: { type: 'float32', dims: [1, 3, TILE, TILE], data: t } }, [s.outputs[0]]);
    return res[s.outputs[0]].data as Float32Array;
  }, onTile, stop);
}

export interface SaveOptions { format: OutFormat; quality: number; keepExif: boolean; dropGps: boolean }
export interface Saved { blob: Blob; exif: 'kept' | 'kept-no-gps' | 'none' | 'unsupported' | 'removed'; w: number; h: number; scaled: boolean }

/** Encodes the result, with the photo's EXIF where the format allows it. */
export async function save(img: Img16, exif: Exif | null, o: SaveOptions): Promise<Saved> {
  const x = o.keepExif ? exif : null;
  const exifState: Saved['exif'] = !o.keepExif ? 'removed' : !exif ? 'none' : o.format === 'image/avif' ? 'unsupported' : o.dropGps && hasGps(exif) ? 'kept-no-gps' : 'kept';
  if (o.format === 'tiff16') {
    return { blob: new Blob([tiff16(img, x, { dropGps: o.dropGps }, writeTiff)], { type: 'image/tiff' }), exif: exifState, w: img.w, h: img.h, scaled: false };
  }
  if (o.format === 'png16') {
    const { zlib } = await import('fflate');
    const z = await new Promise<Uint8Array>((res, rej) => zlib(png16Rows(img), { level: 6 }, (e, d) => (e ? rej(e) : res(d))));
    let png: Uint8Array = png16(img.w, img.h, z);
    if (x) png = pngWithExif(png, writeTiff(x, { dropGps: o.dropGps }));
    return { blob: new Blob([png as BlobPart], { type: 'image/png' }), exif: exifState, w: img.w, h: img.h, scaled: false };
  }
  if (o.format === 'image/avif') {
    const c = document.createElement('canvas');
    c.width = img.w; c.height = img.h;
    c.getContext('2d')!.putImageData(new ImageData(toRgba8(img), img.w, img.h), 0, 0);
    const blob = await encodeAvif(c, o.quality);
    c.width = c.height = 0;
    return { blob, exif: exifState, w: img.w, h: img.h, scaled: false };
  }
  const e = await encodePixels(toRgba8(img), img.w, img.h, o.format, o.quality);
  if (!x) return { ...e, exif: exifState };
  const tiff = writeTiff(x, { dropGps: o.dropGps });
  const b = new Uint8Array(await e.blob.arrayBuffer());
  const out = o.format === 'image/jpeg' ? jpegWithExif(b, tiff) : o.format === 'image/png' ? pngWithExif(b, tiff) : webpWithExif(b, tiff, e.w, e.h);
  return { blob: new Blob([out as BlobPart], { type: o.format }), exif: exifState, w: e.w, h: e.h, scaled: e.scaled };
}

/** Friendlier words for running out of memory, which phones do on big photos. */
export function memoryMessage(e: unknown): string {
  const m = (e as Error)?.message ?? String(e);
  return /alloc|memory|out of range|OOM|buffer|Array buffer/i.test(m)
    ? t('noMemory')
    : m;
}
