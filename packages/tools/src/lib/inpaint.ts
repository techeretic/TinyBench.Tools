// Object Eraser (TOOL-117): the arithmetic around the inpainting model. The model fills a
// 512 × 512 square, so each brushed area is cut out of the photo with room around it, filled,
// and blended back. Small areas are filled at the photo's own resolution; large ones are scaled
// to fit the model and only the brushed pixels are replaced. No browser APIs: unit-tested.

/** The model's input size. */
export const SIDE = 512;

export interface Box { x: number; y: number; w: number; h: number }

/** The bounding box of the set pixels in a mask (w × h, non-zero = set), or null. */
export function maskBox(mask: Uint8Array | Uint8ClampedArray, w: number, h: number, stride = 1): Box | null {
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++) {
    const row = y * w;
    for (let x = 0; x < w; x++) {
      if (!mask[(row + x) * stride + (stride - 1)]) continue;
      if (x < x0) x0 = x; if (x > x1) x1 = x;
      if (y < y0) y0 = y; if (y > y1) y1 = y;
    }
  }
  return x1 < 0 ? null : { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
}

/**
 * The square of the photo (W × H) to give the model for a brushed `box`: centred on it, with
 * as much context again around it, at least SIDE pixels where the photo allows, and inside the
 * photo. Its side is at most the photo's shorter side.
 */
export function cropFor(box: Box, W: number, H: number): Box {
  const side = Math.min(Math.max(SIDE, Math.ceil(Math.max(box.w, box.h) * 2)), W, H);
  // A brushed area longer than the photo's shorter side: widen that way to cover it.
  const w = Math.max(side, Math.min(W, box.w + 16)), h = Math.max(side, Math.min(H, box.h + 16));
  const clamp = (v: number, hi: number) => Math.round(Math.min(Math.max(v, 0), hi));
  return { x: clamp(box.x + box.w / 2 - w / 2, W - w), y: clamp(box.y + box.h / 2 - h / 2, H - h), w, h };
}

/** Grows a mask (w × h, 0/255) by `r` pixels: a square neighbourhood, separable. */
export function dilate(mask: Uint8Array, w: number, h: number, r: number): Uint8Array {
  if (r <= 0) return mask.slice();
  const tmp = new Uint8Array(w * h), out = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    let last = -Infinity;
    // Distance to the nearest set pixel to the left, then the right.
    for (let x = 0; x < w; x++) { if (mask[y * w + x]) last = x; if (x - last <= r) tmp[y * w + x] = 255; }
    last = Infinity;
    for (let x = w - 1; x >= 0; x--) { if (mask[y * w + x]) last = x; if (last - x <= r) tmp[y * w + x] = 255; }
  }
  for (let x = 0; x < w; x++) {
    let last = -Infinity;
    for (let y = 0; y < h; y++) { if (tmp[y * w + x]) last = y; if (y - last <= r) out[y * w + x] = 255; }
    last = Infinity;
    for (let y = h - 1; y >= 0; y--) { if (tmp[y * w + x]) last = y; if (last - y <= r) out[y * w + x] = 255; }
  }
  return out;
}

/** Softens a mask's edge over about `r` pixels (two box blurs), for blending. 0..255. */
export function feather(mask: Uint8Array, w: number, h: number, r: number): Uint8Array {
  if (r <= 0) return mask.slice();
  const pass = (src: Uint8Array, horizontal: boolean) => {
    const out = new Uint8Array(w * h);
    const n = horizontal ? w : h, m = horizontal ? h : w;
    for (let j = 0; j < m; j++) {
      let sum = 0;
      const at = (i: number) => (horizontal ? j * w + i : i * w + j);
      const val = (i: number) => src[at(Math.min(n - 1, Math.max(0, i)))];
      for (let i = -r; i <= r; i++) sum += val(i);
      for (let i = 0; i < n; i++) {
        out[at(i)] = Math.round(sum / (2 * r + 1));
        sum += val(i + r + 1) - val(i - r);
      }
    }
    return out;
  };
  return pass(pass(mask, true), false);
}

/** RGBA pixels (SIDE × SIDE) and a mask to the model's inputs: image 0..1 channels first, mask 0/1. */
export function modelInputs(rgba: Uint8ClampedArray, mask: Uint8Array): { image: Float32Array; mask: Float32Array } {
  const n = SIDE * SIDE;
  const image = new Float32Array(3 * n), m = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const on = mask[i] > 127;
    m[i] = on ? 1 : 0;
    // Brushed pixels are hidden from the model, as in its training.
    for (let c = 0; c < 3; c++) image[c * n + i] = on ? 0 : rgba[i * 4 + c] / 255;
  }
  return { image, mask: m };
}

/** The model's output (0..255, channels first) to RGBA. */
export function modelOutput(out: Float32Array): Uint8ClampedArray {
  const n = SIDE * SIDE;
  const rgba = new Uint8ClampedArray(n * 4);
  for (let i = 0; i < n; i++) {
    for (let c = 0; c < 3; c++) rgba[i * 4 + c] = out[c * n + i];
    rgba[i * 4 + 3] = 255;
  }
  return rgba;
}

/** Blends `fill` into `base` (both RGBA, same size) where `alpha` (0..255) is set. In place. */
export function blend(base: Uint8ClampedArray, fill: Uint8ClampedArray, alpha: Uint8Array): void {
  for (let i = 0; i < alpha.length; i++) {
    const a = alpha[i];
    if (!a) continue;
    const k = a / 255, o = i * 4;
    for (let c = 0; c < 3; c++) base[o + c] = base[o + c] * (1 - k) + fill[o + c] * k;
  }
}

/** The largest size within `max` pixels with the same shape (for the phone canvas limit). */
export function fitPixels(w: number, h: number, max: number): { w: number; h: number; k: number } {
  const k = Math.min(1, Math.sqrt(max / (w * h)));
  return { w: Math.max(1, Math.floor(w * k)), h: Math.max(1, Math.floor(h * k)), k };
}
