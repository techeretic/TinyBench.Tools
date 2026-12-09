// Photo Noise Remover (#12): the parts that don't need a browser, so they are unit-tested in a
// page and shared by the AI and classic modes.
//
// Pictures are held as 16-bit RGB (`Img16`, sRGB-encoded, 0–65535). Camera RAW files come from
// the decoder's linear 16-bit output and are only gamma-encoded (no tone curve, no 8-bit step)
// before denoising; JPEG, PNG, WebP and HEIC are 8-bit sources widened to 16 bits.
//
// Both modes make a fully denoised copy of the photo. The luminance, colour and detail sliders
// then mix the original and that copy (`blend`), so moving a slider never re-runs the model.
import type { Exif } from './photo-exif';

export interface Img16 { w: number; h: number; data: Uint16Array }
export interface Mix {
  /** How much luminance noise (grain) to remove, 0–1. */
  luma: number;
  /** How much colour noise (speckles) to remove, 0–1. */
  color: number;
  /** How much fine texture to keep where the photo has edges and detail, 0–1. */
  detail: number;
}

/* ---------------- Strength from the photo's ISO ---------------- */

/** Starting strengths for a photo shot at `iso` (undefined: unknown). */
export function mixForIso(iso: number | undefined): Mix {
  if (!iso || !Number.isFinite(iso) || iso <= 0) return { luma: 0.6, color: 0.8, detail: 0.3 };
  const stops = Math.log2(Math.max(50, iso) / 100);
  const luma = clamp(0.3 + 0.12 * stops, 0.25, 0.9);
  const color = clamp(luma + 0.2, 0.5, 1);
  return { luma: round2(luma), color: round2(color), detail: iso >= 3200 ? 0.25 : 0.35 };
}

const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);
const round2 = (v: number) => Math.round(v * 20) / 20;

/** The ISO in an EXIF block (ISOSpeedRatings, or PhotographicSensitivity), if any. */
export function isoOf(x: Exif | null): number | undefined {
  const e = x?.exif.find((v) => v.tag === 0x8827);
  if (!e || !e.bytes.length) return undefined;
  const v = new DataView(e.bytes.buffer, e.bytes.byteOffset, e.bytes.byteLength);
  if (e.type === 3) return v.getUint16(0, x!.le);
  if (e.type === 4 && e.bytes.length >= 4) return v.getUint32(0, x!.le);
  return undefined;
}

/* ---------------- Converting between 8 bits, linear and 16 bits ---------------- */

/** sRGB encoding of linear light, as a 65536-entry table. */
let srgbLut: Uint16Array | null = null;
export function linearToSrgbLut(): Uint16Array {
  if (srgbLut) return srgbLut;
  const t = new Uint16Array(65536);
  for (let i = 0; i < 65536; i++) {
    const x = i / 65535;
    const y = x <= 0.0031308 ? 12.92 * x : 1.055 * Math.pow(x, 1 / 2.4) - 0.055;
    t[i] = Math.round(clamp(y, 0, 1) * 65535);
  }
  srgbLut = t;
  return t;
}

/** Decoder's linear 16-bit RGB (or grey) to sRGB-encoded 16-bit RGB, reusing the array when it can. */
export function fromLinear16(src: Uint16Array, w: number, h: number, colors: number): Img16 {
  const lut = linearToSrgbLut(), n = w * h;
  if (colors === 3) {
    for (let i = 0; i < n * 3; i++) src[i] = lut[src[i]];
    return { w, h, data: src.length === n * 3 ? src : src.subarray(0, n * 3) };
  }
  const out = new Uint16Array(n * 3);
  for (let i = 0; i < n; i++) out[i * 3] = out[i * 3 + 1] = out[i * 3 + 2] = lut[src[i * colors]];
  return { w, h, data: out };
}

/** RGBA, 8 bits per channel, to 16-bit RGB. */
export function fromRgba8(px: Uint8ClampedArray | Uint8Array, w: number, h: number): Img16 {
  const n = w * h, out = new Uint16Array(n * 3);
  for (let i = 0; i < n; i++) { out[i * 3] = px[i * 4] * 257; out[i * 3 + 1] = px[i * 4 + 1] * 257; out[i * 3 + 2] = px[i * 4 + 2] * 257; }
  return { w, h, data: out };
}

/** 16-bit RGB to RGBA, 8 bits per channel (rounded, with a tiny ordered dither against banding). */
export function toRgba8(img: Img16): Uint8ClampedArray<ArrayBuffer> {
  const { w, h, data } = img, out = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x, d = ((x & 1) * 2 + (y & 1) * 3) % 4 / 4 - 0.375; // −0.375…0.375
      out[i * 4] = data[i * 3] / 257 + 0.5 + d * 0.5;
      out[i * 4 + 1] = data[i * 3 + 1] / 257 + 0.5 + d * 0.5;
      out[i * 4 + 2] = data[i * 3 + 2] / 257 + 0.5 + d * 0.5;
      out[i * 4 + 3] = 255;
    }
  }
  return out;
}

/** A smaller copy (area average), at most `max` pixels on the long side. */
export function shrink(img: Img16, max: number): Img16 {
  const k = Math.min(1, max / Math.max(img.w, img.h));
  if (k >= 1) return img;
  const w = Math.max(1, Math.round(img.w * k)), h = Math.max(1, Math.round(img.h * k));
  const out = new Uint16Array(w * h * 3);
  for (let y = 0; y < h; y++) {
    const y0 = Math.floor((y * img.h) / h), y1 = Math.max(y0 + 1, Math.floor(((y + 1) * img.h) / h));
    for (let x = 0; x < w; x++) {
      const x0 = Math.floor((x * img.w) / w), x1 = Math.max(x0 + 1, Math.floor(((x + 1) * img.w) / w));
      let r = 0, g = 0, b = 0;
      for (let yy = y0; yy < y1; yy++) for (let xx = x0; xx < x1; xx++) { const p = (yy * img.w + xx) * 3; r += img.data[p]; g += img.data[p + 1]; b += img.data[p + 2]; }
      const n = (y1 - y0) * (x1 - x0), q = (y * w + x) * 3;
      out[q] = r / n + 0.5; out[q + 1] = g / n + 0.5; out[q + 2] = b / n + 0.5;
    }
  }
  return { w, h, data: out };
}

/** The w × h part of `img` at (x, y). */
export function crop(img: Img16, x: number, y: number, w: number, h: number): Img16 {
  const out = new Uint16Array(w * h * 3);
  for (let j = 0; j < h; j++) out.set(img.data.subarray(((y + j) * img.w + x) * 3, ((y + j) * img.w + x + w) * 3), j * w * 3);
  return { w, h, data: out };
}

/* ---------------- Mixing the original with the denoised copy ---------------- */

// Luma and two colour differences: Y = .299R + .587G + .114B, Cb = B − Y, Cr = R − Y.
const KR = 0.299, KG = 0.587, KB = 0.114;

/**
 * Mixes `orig` and its fully denoised copy `den` (same size) by `m`, into `out` (may be a new
 * array). Luminance and colour are mixed separately; where the denoised photo has edges or
 * texture, `detail` gives back part of the original's luminance there, so fine texture isn't
 * smoothed away with the grain.
 */
export function blend(orig: Img16, den: Img16, m: Mix, out = new Uint16Array(orig.data.length)): Img16 {
  const { w, h } = orig, o = orig.data, d = den.data;
  const yd = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) yd[i] = (KR * d[i * 3] + KG * d[i * 3 + 1] + KB * d[i * 3 + 2]) / 65535;
  for (let y = 0; y < h; y++) {
    const up = (y > 0 ? y - 1 : y) * w, dn = (y < h - 1 ? y + 1 : y) * w, row = y * w;
    for (let x = 0; x < w; x++) {
      const i = row + x, p = i * 3;
      const l = x > 0 ? x - 1 : x, r = x < w - 1 ? x + 1 : x;
      // How textured the (clean) denoised photo is here: 0 in flat areas, 1 on edges and detail.
      const g = Math.abs(yd[row + r] - yd[row + l]) + Math.abs(yd[dn + x] - yd[up + x]);
      const t = clamp((g - 0.008) / 0.05, 0, 1);
      const ls = m.luma * (1 - m.detail * t * 0.85);
      const oR = o[p], oG = o[p + 1], oB = o[p + 2], dR = d[p], dG = d[p + 1], dB = d[p + 2];
      const oY = KR * oR + KG * oG + KB * oB, dY = yd[i] * 65535;
      const Y = oY + ls * (dY - oY);
      const Cb = (oB - oY) + m.color * ((dB - dY) - (oB - oY));
      const Cr = (oR - oY) + m.color * ((dR - dY) - (oR - oY));
      const R = Y + Cr, B = Y + Cb, G = (Y - KR * R - KB * B) / KG;
      out[p] = R < 0 ? 0 : R > 65535 ? 65535 : R + 0.5;
      out[p + 1] = G < 0 ? 0 : G > 65535 ? 65535 : G + 0.5;
      out[p + 2] = B < 0 ? 0 : B > 65535 ? 65535 : B + 0.5;
    }
  }
  return { w, h, data: out };
}

/* ---------------- Measuring noise ---------------- */

/**
 * Noise level (standard deviation, 0–1) of luminance and of the colour differences, from the
 * response to a 3 × 3 operator that cancels smooth shading and edges (Immerkær 1996), taking
 * the median so edges and texture don't count as noise. Samples at most ~250k pixels.
 */
export function estimateNoise(img: Img16): { luma: number; color: number } {
  const { w, h, data } = img;
  if (w < 3 || h < 3) return { luma: 0, color: 0 };
  const step = Math.max(1, Math.round(Math.sqrt(((w - 2) * (h - 2)) / 250_000)));
  const ry: number[] = [], rc: number[] = [];
  const at = (x: number, y: number) => {
    const p = (y * w + x) * 3, R = data[p] / 65535, G = data[p + 1] / 65535, B = data[p + 2] / 65535;
    const Y = KR * R + KG * G + KB * B;
    return [Y, B - Y, R - Y];
  };
  const M = [1, -2, 1, -2, 4, -2, 1, -2, 1];
  for (let y = 1; y < h - 1; y += step) {
    for (let x = 1 + (Math.floor(y / step) % step); x < w - 1; x += step) {
      let sy = 0, sb = 0, sr = 0, k = 0;
      for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const v = at(x + i, y + j); sy += M[k] * v[0]; sb += M[k] * v[1]; sr += M[k] * v[2]; k++; }
      ry.push(Math.abs(sy)); rc.push(Math.abs(sb), Math.abs(sr));
    }
  }
  const med = (a: number[]) => { a.sort((p, q) => p - q); return a[a.length >> 1] ?? 0; };
  // For Gaussian noise the operator's output has standard deviation 6σ, median |·| 0.6745 · 6σ.
  return { luma: med(ry) / (0.6745 * 6), color: med(rc) / (0.6745 * 6) };
}

/* ---------------- Classic filter (the processor version; filter-gl.ts runs it on the GPU) ------ */

/** Search window radius and patch radius of the luminance filter; radius of the colour filter. */
export const NLM_R = 3, NLM_P = 1, CHROMA_R = 4;

/** Filter settings for a measured noise level. */
export function classicParams(noise: { luma: number; color: number }) {
  const sl = Math.max(noise.luma, 0.002), sc = Math.max(noise.color, 0.002);
  return { sigma: sl, h: 0.85 * sl, guide: 2.5 * sl, hc: 2.2 * sc };
}

/** Planar YCbCr (0–1) of an RGB 16-bit picture. */
export function toYcc(img: Img16): Float32Array {
  const n = img.w * img.h, out = new Float32Array(n * 3), d = img.data;
  for (let i = 0; i < n; i++) {
    const R = d[i * 3] / 65535, G = d[i * 3 + 1] / 65535, B = d[i * 3 + 2] / 65535, Y = KR * R + KG * G + KB * B;
    out[i] = Y; out[n + i] = B - Y; out[2 * n + i] = R - Y;
  }
  return out;
}

/** Planar YCbCr back to RGB 16-bit. */
export function fromYcc(ycc: Float32Array, w: number, h: number, out = new Uint16Array(w * h * 3)): Img16 {
  const n = w * h;
  for (let i = 0; i < n; i++) {
    const Y = ycc[i], R = Y + ycc[2 * n + i], B = Y + ycc[n + i], G = (Y - KR * R - KB * B) / KG;
    out[i * 3] = clamp(R, 0, 1) * 65535 + 0.5; out[i * 3 + 1] = clamp(G, 0, 1) * 65535 + 0.5; out[i * 3 + 2] = clamp(B, 0, 1) * 65535 + 0.5;
  }
  return { w, h, data: out };
}

/**
 * The classic filter on the processor: non-local means on luminance (7 × 7 search, 3 × 3
 * patches), then a cross-bilateral filter on the colour differences guided by the cleaned
 * luminance. Same maths as the GPU version, used when WebGL2 isn't available. With `luma` (the AI
 * model's result), its luminance is used as is and only the colour pass runs, guided by it.
 */
export function classicCpu(img: Img16, p: ReturnType<typeof classicParams>, luma?: Img16): Img16 {
  const { w, h } = img, n = w * h, src = toYcc(img), out = new Float32Array(n * 3);
  const cx = (x: number) => (x < 0 ? -x : x >= w ? 2 * w - 2 - x : x), cy = (y: number) => (y < 0 ? -y : y >= h ? 2 * h - 2 - y : y);
  const Y = (x: number, y: number) => src[cy(y) * w + cx(x)];
  const s2 = 2 * p.sigma * p.sigma, h2 = p.h * p.h, P = (2 * NLM_P + 1) ** 2;
  if (luma) out.set(toYcc(luma).subarray(0, n)); // luminance already cleaned (by the AI model)
  else for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let sum = 0, wsum = 0, wmax = 0;
      for (let dy = -NLM_R; dy <= NLM_R; dy++) {
        for (let dx = -NLM_R; dx <= NLM_R; dx++) {
          if (!dx && !dy) continue;
          let d2 = 0;
          for (let j = -NLM_P; j <= NLM_P; j++) for (let i = -NLM_P; i <= NLM_P; i++) { const e = Y(x + i, y + j) - Y(x + dx + i, y + dy + j); d2 += e * e; }
          const wt = Math.exp(-Math.max(d2 / P - s2, 0) / h2);
          sum += wt * Y(x + dx, y + dy); wsum += wt; if (wt > wmax) wmax = wt;
        }
      }
      const self = wmax || 1;
      out[y * w + x] = (sum + self * Y(x, y)) / (wsum + self);
    }
  }
  const gy = (x: number, y: number) => out[cy(y) * w + cx(x)];
  const g2 = 2 * p.guide * p.guide, c2 = 2 * p.hc * p.hc, sp = 2 * (CHROMA_R / 2) ** 2;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const y0 = out[y * w + x], b0 = src[n + y * w + x], r0 = src[2 * n + y * w + x];
      let sb = 0, sr = 0, ws = 0;
      for (let dy = -CHROMA_R; dy <= CHROMA_R; dy++) {
        for (let dx = -CHROMA_R; dx <= CHROMA_R; dx++) {
          const q = cy(y + dy) * w + cx(x + dx), b = src[n + q], r = src[2 * n + q];
          const dyv = gy(x + dx, y + dy) - y0, dc = (b - b0) ** 2 + (r - r0) ** 2;
          const wt = Math.exp(-(dx * dx + dy * dy) / sp - (dyv * dyv) / g2 - dc / c2);
          sb += wt * b; sr += wt * r; ws += wt;
        }
      }
      out[n + y * w + x] = sb / ws; out[2 * n + y * w + x] = sr / ws;
    }
  }
  return fromYcc(out, w, h);
}

/* ---------------- AI mode: overlapping tiles ---------------- */

/** The model's fixed input size, the overlap between neighbouring tiles, and the margin added
 * around the photo (mirrored) so the photo's own edges aren't tile edges. */
export const TILE = 256, OVERLAP = 32, MARGIN = 16;
/** Pixels at a tile's edge that the fade between tiles skips: a network's output is least
 * reliable right at the edge of its input. */
export const EDGE = 4;

/** Weight of a new tile at `i` pixels into an overlap of `ov` pixels with the tile before it. */
export const fade = (i: number, ov: number) => (ov <= 0 ? 1 : clamp((i - EDGE + 0.5) / Math.max(1, ov - 2 * EDGE), 0, 1));

/** Where tiles start along a side of `n` pixels, in photo coordinates (may be negative). */
export function tileStarts(n: number, tile = TILE, overlap = OVERLAP, margin = MARGIN): number[] {
  const len = n + 2 * margin;
  if (len <= tile) return [-margin];
  const out: number[] = [];
  for (let s = 0; s + tile < len; s += tile - overlap) out.push(s - margin);
  out.push(len - tile - margin);
  return [...new Set(out)];
}

export const tileCount = (w: number, h: number) => tileStarts(w).length * tileStarts(h).length;

const mirror = (v: number, n: number) => {
  if (n === 1) return 0;
  const p = 2 * n - 2;
  v = ((v % p) + p) % p;
  return v < n ? v : p - v;
};

/** A tile × tile planar RGB tile (0–1) of `img` starting at (x, y); outside the photo, mirrored. */
export function tileInput(img: Img16, x: number, y: number, tile = TILE): Float32Array {
  const t = new Float32Array(3 * tile * tile), plane = tile * tile;
  for (let j = 0; j < tile; j++) {
    const sy = mirror(y + j, img.h);
    for (let i = 0; i < tile; i++) {
      const p = (sy * img.w + mirror(x + i, img.w)) * 3, q = j * tile + i;
      t[q] = img.data[p] / 65535; t[plane + q] = img.data[p + 1] / 65535; t[2 * plane + q] = img.data[p + 2] / 65535;
    }
  }
  return t;
}

/**
 * Runs `model` (tile in, same-size tile out) over the whole photo. Each row of tiles is put
 * together left to right in a strip, fading each tile in across its overlap with the one before
 * (skipping EDGE pixels at each end); the strips are then joined top to bottom the same way. So
 * there are no seams, and memory beyond the result is one strip.
 */
export async function denoiseTiles(
  img: Img16, model: (t: Float32Array) => Promise<Float32Array>,
  onTile?: (done: number, total: number) => void, stop?: () => boolean, tile = TILE,
): Promise<Img16> {
  const { w, h } = img, out: Img16 = { w, h, data: new Uint16Array(img.data.length) };
  const xs = tileStarts(w, tile), ys = tileStarts(h, tile), total = xs.length * ys.length, plane = tile * tile;
  const strip = new Float32Array(w * tile * 3);
  let done = 0;
  for (let r = 0; r < ys.length; r++) {
    for (let c = 0; c < xs.length; c++) {
      if (stop?.()) throw new Error('Stopped.');
      const res = await model(tileInput(img, xs[c], ys[r], tile));
      const x0 = xs[c], ov = c ? xs[c - 1] + tile - x0 : 0;
      for (let i = 0; i < tile; i++) {
        const px = x0 + i;
        if (px < 0 || px >= w) continue;
        const wt = i < ov ? fade(i, ov) : 1;
        if (wt <= 0) continue;
        for (let j = 0; j < tile; j++) {
          const q = j * tile + i, s = (j * w + px) * 3;
          for (let k = 0; k < 3; k++) {
            const v = clamp(res[k * plane + q], 0, 1);
            strip[s + k] = wt >= 1 ? v : strip[s + k] * (1 - wt) + v * wt;
          }
        }
      }
      onTile?.(++done, total);
    }
    const y0 = ys[r], ov = r ? ys[r - 1] + tile - y0 : 0;
    for (let j = 0; j < tile; j++) {
      const py = y0 + j;
      if (py < 0 || py >= h) continue;
      const wt = j < ov ? fade(j, ov) : 1;
      if (wt <= 0) continue;
      for (let i = 0; i < w * 3; i++) {
        const o = py * w * 3 + i, v = strip[j * w * 3 + i] * 65535;
        out.data[o] = wt >= 1 ? v + 0.5 : out.data[o] * (1 - wt) + v * wt + 0.5;
      }
    }
  }
  return out;
}

/* ---------------- 16-bit PNG and TIFF ---------------- */

const CRC = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; }
  return t;
})();
function crc32(b: Uint8Array, start = 0, end = b.length) {
  let c = 0xffffffff;
  for (let i = start; i < end; i++) c = CRC[(c ^ b[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + data.length), v = new DataView(out.buffer);
  v.setUint32(0, data.length);
  for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
  out.set(data, 8);
  v.setUint32(8 + data.length, crc32(out, 4, 8 + data.length));
  return out;
}

/** The PNG rows before compression: 16 bits per channel, big-endian, each row "Sub"-filtered. */
export function png16Rows(img: Img16): Uint8Array {
  const { w, h, data } = img, stride = w * 6 + 1, raw = new Uint8Array(stride * h);
  for (let y = 0; y < h; y++) {
    const r = y * stride;
    raw[r] = 1; // Sub
    for (let i = 0; i < w * 3; i++) {
      const v = data[y * w * 3 + i], prev = i >= 3 ? data[y * w * 3 + i - 3] : 0;
      // Sub works on bytes: each byte minus the same byte of the pixel to the left.
      raw[r + 1 + i * 2] = ((v >> 8) - (prev >> 8)) & 0xff;
      raw[r + 2 + i * 2] = ((v & 0xff) - (prev & 0xff)) & 0xff;
    }
  }
  return raw;
}

/** A 16-bit RGB PNG from rows already compressed with zlib (see png16Rows). */
export function png16(w: number, h: number, zdata: Uint8Array): Uint8Array<ArrayBuffer> {
  const ihdr = new Uint8Array(13), v = new DataView(ihdr.buffer);
  v.setUint32(0, w); v.setUint32(4, h); ihdr[8] = 16; ihdr[9] = 2; // 16-bit truecolour
  const parts = [new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('sRGB', new Uint8Array([0])), chunk('IDAT', zdata), chunk('IEND', new Uint8Array(0))];
  const out = new Uint8Array(parts.reduce((s, p) => s + p.length, 0));
  let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}

/**
 * A 16-bit RGB TIFF (uncompressed, one strip), with the photo's EXIF in it when given: its
 * IFD0 tags (camera, date…) next to the image tags, and its Exif and GPS blocks.
 */
export function tiff16(img: Img16, exif: Exif | null, opts: { dropGps: boolean }, writeTiff: (x: Exif, o: { dropGps: boolean }) => Uint8Array): Uint8Array<ArrayBuffer> {
  const le = exif?.le ?? true;
  const ent = (tag: number, type: 3 | 4, vals: number[]) => {
    const size = type === 3 ? 2 : 4, bytes = new Uint8Array(size * vals.length), v = new DataView(bytes.buffer);
    vals.forEach((x, i) => (type === 3 ? v.setUint16(i * 2, x, le) : v.setUint32(i * 4, x, le)));
    return { tag, type, count: vals.length, bytes };
  };
  const strip = img.w * img.h * 6;
  const imageTags = (offset: number) => [
    ent(256, 4, [img.w]), ent(257, 4, [img.h]), ent(258, 3, [16, 16, 16]), ent(259, 3, [1]), ent(262, 3, [2]),
    ent(273, 4, [offset]), ent(277, 3, [3]), ent(278, 4, [img.h]), ent(279, 4, [strip]), ent(284, 3, [1]),
  ];
  const own = new Set([256, 257, 258, 259, 262, 273, 277, 278, 279, 284]);
  const base = exif ?? { le, ifd0: [], exif: [], gps: [] };
  const make = (offset: number) => writeTiff({ ...base, le, ifd0: [...imageTags(offset), ...base.ifd0.filter((e) => !own.has(e.tag))] }, opts);
  const head = make(0), start = head.length + (head.length & 1);
  const header = make(start);
  const out = new Uint8Array(start + strip), v = new DataView(out.buffer);
  out.set(header);
  for (let i = 0, o = start; i < img.data.length; i++, o += 2) v.setUint16(o, img.data[i], le);
  return out;
}

/* ---------------- EXIF of ordinary image files ---------------- */

/** The EXIF block (TIFF bytes) of a JPEG, PNG or WebP file, or null. */
export function imageExif(b: Uint8Array): Uint8Array | null {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const ascii = (o: number, n: number) => String.fromCharCode(...b.subarray(o, o + n));
  if (b[0] === 0xff && b[1] === 0xd8) {
    for (let i = 2; i + 4 <= b.length && b[i] === 0xff;) {
      const m = b[i + 1];
      if (m === 0xda || m === 0xd9) break;
      const len = v.getUint16(i + 2);
      if (m === 0xe1 && ascii(i + 4, 6) === 'Exif\0\0') return b.slice(i + 10, i + 2 + len);
      i += 2 + len;
    }
    return null;
  }
  if (b[0] === 0x89 && ascii(1, 3) === 'PNG') {
    for (let i = 8; i + 8 <= b.length;) {
      const len = v.getUint32(i), type = ascii(i + 4, 4);
      if (type === 'eXIf') return b.slice(i + 8, i + 8 + len);
      if (type === 'IDAT' || type === 'IEND') break;
      i += 12 + len;
    }
    return null;
  }
  if (ascii(0, 4) === 'RIFF' && ascii(8, 4) === 'WEBP') {
    for (let i = 12; i + 8 <= b.length;) {
      const type = ascii(i, 4), len = v.getUint32(i + 4, true);
      if (type === 'EXIF') {
        const d = b.slice(i + 8, i + 8 + len);
        return ascii(i + 8, 6) === 'Exif\0\0' ? d.slice(6) : d;
      }
      i += 8 + len + (len & 1);
    }
  }
  return null;
}

/** Name of the denoised file. */
export function outName(name: string, ext: string) {
  return `${name.replace(/\.[^.]+$/, '') || 'photo'}-denoised.${ext}`;
}
