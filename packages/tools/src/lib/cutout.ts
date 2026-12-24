// Background removal (TOOL-107): turning a photo into the model's input, the model's output
// into an alpha mask, and the mask plus a background into the final picture. The model itself
// runs through ModelSession (ai-runtime.ts).

import { messages } from '../i18n';
import imageEn from '../i18n/en/image';

const ti = messages('image', imageEn);

/** How a background removal model wants its input, and how to read its output. */
export interface CutoutModel {
  id: string;
  /** Square input size in pixels. */
  size: number;
  /** 'minmax': stretch the output to 0..1 (small model). 'clamp': the output is already 0..1. */
  normalize: 'minmax' | 'clamp';
}

export const CUTOUT_MODELS = {
  quick: { id: 'cutout-small-v1', size: 320, normalize: 'minmax' },
  fine: { id: 'cutout-fine-v1', size: 1024, normalize: 'clamp' },
} as const satisfies Record<string, CutoutModel>;

const MEAN = [0.485, 0.456, 0.406];
const STD = [0.229, 0.224, 0.225];

/** RGBA pixels (size × size) → normalized planar RGB floats, the shape [1, 3, size, size]. */
export function toInput(rgba: Uint8ClampedArray, size: number): Float32Array {
  const n = size * size;
  const out = new Float32Array(3 * n);
  for (let i = 0; i < n; i++) {
    for (let c = 0; c < 3; c++) out[c * n + i] = (rgba[i * 4 + c] / 255 - MEAN[c]) / STD[c];
  }
  return out;
}

/** The model's output → an 8-bit mask (255 = keep). Logits are passed through a sigmoid. */
export function toMask(out: Float32Array | number[], normalize: CutoutModel['normalize']): Uint8ClampedArray {
  let min = Infinity, max = -Infinity;
  for (const v of out) { if (v < min) min = v; if (v > max) max = v; }
  const logits = min < -0.01 || max > 1.01;
  const f = logits ? (v: number) => 1 / (1 + Math.exp(-v)) : (v: number) => v;
  let lo = 0, hi = 1;
  if (normalize === 'minmax') { lo = f(min); hi = f(max); if (hi - lo < 1e-6) { lo = 0; hi = 1; } }
  const mask = new Uint8ClampedArray(out.length);
  for (let i = 0; i < out.length; i++) mask[i] = Math.round(((f(out[i]) - lo) / (hi - lo)) * 255);
  return mask;
}

/**
 * The edge curve: 0 keeps the model's soft edge, 1 makes it nearly hard. Returns a 256-entry
 * lookup table for alpha values. A small `shift` (-1..1) grows (+) or shrinks (-) the subject.
 */
export function edgeCurve(hardness: number, shift = 0): Uint8ClampedArray {
  const k = 1 + hardness * 14;
  const mid = 0.5 - shift * 0.35;
  const lut = new Uint8ClampedArray(256);
  for (let a = 0; a < 256; a++) lut[a] = Math.round(Math.min(1, Math.max(0, (a / 255 - mid) * k + 0.5)) * 255);
  return lut;
}

/** Largest output canvas: phones (iOS Safari) refuse canvases over 16,777,216 pixels. */
export const MAX_PIXELS = 16_000_000;

/** The output size for a w × h photo: the same, or scaled down to fit MAX_PIXELS. */
export function fitPixels(w: number, h: number, max = MAX_PIXELS): { w: number; h: number; scaled: boolean } {
  if (w * h <= max) return { w, h, scaled: false };
  const k = Math.sqrt(max / (w * h));
  return { w: Math.max(1, Math.floor(w * k)), h: Math.max(1, Math.floor(h * k)), scaled: true };
}

export type Background =
  | { kind: 'none' }
  | { kind: 'color'; color: string }
  | { kind: 'blur'; amount: number }
  | { kind: 'image'; image: ImageBitmap };

type Img = CanvasImageSource & { width: number; height: number };

function canvas(w: number, h: number) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error(ti('tooBig'));
  return { c, ctx };
}

/** The photo scaled to the model's square input, as RGBA pixels. */
export function modelPixels(photo: Img, size: number): Uint8ClampedArray {
  const { ctx } = canvas(size, size);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(photo, 0, 0, size, size);
  return ctx.getImageData(0, 0, size, size).data;
}

/**
 * Draws the result at w × h: the background, then the subject cut out with the mask (scaled up
 * from the model's size, then shaped by the edge curve).
 */
export function render(photo: Img, mask: Uint8ClampedArray, maskSize: number, w: number, h: number, bg: Background, lut: Uint8ClampedArray): HTMLCanvasElement {
  // The mask, scaled up smoothly to the output size, then the edge curve applied per pixel.
  const small = canvas(maskSize, maskSize);
  const md = small.ctx.createImageData(maskSize, maskSize);
  for (let i = 0; i < mask.length; i++) md.data[i * 4 + 3] = mask[i];
  small.ctx.putImageData(md, 0, 0);
  const cut = canvas(w, h);
  cut.ctx.imageSmoothingQuality = 'high';
  cut.ctx.drawImage(small.c, 0, 0, w, h);
  const big = cut.ctx.getImageData(0, 0, w, h);
  const px = big.data;
  for (let i = 3; i < px.length; i += 4) px[i] = lut[px[i]];
  cut.ctx.putImageData(big, 0, 0);
  // Keep the photo only where the mask is.
  cut.ctx.globalCompositeOperation = 'source-in';
  cut.ctx.drawImage(photo, 0, 0, w, h);

  const out = canvas(w, h);
  out.ctx.imageSmoothingQuality = 'high';
  if (bg.kind === 'color') {
    out.ctx.fillStyle = bg.color;
    out.ctx.fillRect(0, 0, w, h);
  } else if (bg.kind === 'blur') {
    // Shrink and enlarge: a blur every browser draws the same (canvas filters aren't everywhere).
    const k = Math.max(4, Math.round((Math.max(w, h) / 1000) * bg.amount));
    const sw = Math.max(1, Math.round(w / k)), sh = Math.max(1, Math.round(h / k));
    const tiny = canvas(sw, sh);
    tiny.ctx.imageSmoothingQuality = 'high';
    tiny.ctx.drawImage(photo, 0, 0, sw, sh);
    out.ctx.drawImage(tiny.c, 0, 0, w, h);
  } else if (bg.kind === 'image') {
    const { image } = bg;
    const s = Math.max(w / image.width, h / image.height); // cover
    const iw = image.width * s, ih = image.height * s;
    out.ctx.drawImage(image, (w - iw) / 2, (h - ih) / 2, iw, ih);
  }
  out.ctx.drawImage(cut.c, 0, 0);
  // Free the large intermediate canvases now (Safari counts their memory until GC).
  cut.c.width = cut.c.height = small.c.width = small.c.height = 0;
  return out.c;
}
