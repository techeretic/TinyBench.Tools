// Portrait Blur (TOOL-118): the arithmetic between a depth map and a lens-like background blur.
// A depth model gives relative nearness (bigger = closer) at about 518 px; from it, each pixel
// gets a blur amount (0 = in focus, 1 = the most blur) from how far its depth is from the focus
// depth. The picture is then built from a few blur levels, blended by that amount, which the
// browser draws with its own (GPU) blur. No browser APIs here: unit-tested.

/** The depth model's input: shorter side about 518, both sides multiples of 14. */
export function depthInputSize(w: number, h: number, side = 518): { w: number; h: number } {
  const k = Math.max(side / w, side / h);
  return { w: Math.max(14, Math.round((w * k) / 14) * 14), h: Math.max(14, Math.round((h * k) / 14) * 14) };
}

const MEAN = [0.485, 0.456, 0.406], STD = [0.229, 0.224, 0.225];
/** RGBA pixels (w × h) → the model's normalized, channels-first input. */
export function depthInput(rgba: Uint8ClampedArray, w: number, h: number): Float32Array {
  const n = w * h, out = new Float32Array(3 * n);
  for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) out[c * n + i] = (rgba[i * 4 + c] / 255 - MEAN[c]) / STD[c];
  return out;
}

/** Depth stretched to 0..1, ignoring the extreme 0.5% at each end (stray pixels). */
export function normalizeDepth(d: Float32Array): Float32Array {
  const sorted = Float32Array.from(d).sort();
  const lo = sorted[Math.floor(sorted.length * 0.005)], hi = sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.995))];
  const span = hi - lo || 1;
  const out = new Float32Array(d.length);
  for (let i = 0; i < d.length; i++) out[i] = Math.min(1, Math.max(0, (d[i] - lo) / span));
  return out;
}

/** The median depth in a small square around (x, y), in depth-map pixels. */
export function depthAt(depth: Float32Array, w: number, h: number, x: number, y: number, r = 3): number {
  const vals: number[] = [];
  for (let j = Math.max(0, Math.round(y) - r); j <= Math.min(h - 1, Math.round(y) + r); j++)
    for (let i = Math.max(0, Math.round(x) - r); i <= Math.min(w - 1, Math.round(x) + r); i++) vals.push(depth[j * w + i]);
  vals.sort((a, b) => a - b);
  return vals[Math.floor(vals.length / 2)] ?? 0;
}

/**
 * The focus depth when the user hasn't tapped: the subject's median depth if there is a subject
 * mask (alpha at the depth map's size), else the nearest large area near the middle (the 85th
 * percentile of the middle half).
 */
export function autoFocus(depth: Float32Array, w: number, h: number, subject?: Uint8ClampedArray): number {
  const vals: number[] = [];
  if (subject) for (let i = 0; i < depth.length; i++) if (subject[i] > 160) vals.push(depth[i]);
  if (vals.length > depth.length * 0.01) { vals.sort((a, b) => a - b); return vals[Math.floor(vals.length / 2)]; }
  vals.length = 0;
  for (let y = Math.floor(h / 4); y < Math.ceil((h * 3) / 4); y++) for (let x = Math.floor(w / 4); x < Math.ceil((w * 3) / 4); x++) vals.push(depth[y * w + x]);
  vals.sort((a, b) => a - b);
  return vals[Math.floor(vals.length * 0.85)] ?? 1;
}

export interface BlurSettings {
  /** Depth that stays sharp, 0..1. */
  focus: number;
  /** 0..1: how quickly blur grows away from the focus depth (1 = gently). */
  falloff: number;
  /** Subject alpha (0..255) at the depth map's size: kept sharp. Optional. */
  subject?: Uint8ClampedArray;
}

/**
 * Blur amount per depth-map pixel, 0..1. Things nearer than the focus blur too, but half as
 * fast (a lens does the same, and it keeps foreground clutter from looking smeared).
 */
export function blurAmount(depth: Float32Array, s: BlurSettings): Float32Array {
  const band = 0.04; // a thin in-focus slab
  const ramp = 0.08 + s.falloff * 0.6;
  const out = new Float32Array(depth.length);
  for (let i = 0; i < depth.length; i++) {
    const d = depth[i] - s.focus;
    const dist = d < 0 ? -d : d * 0.5;
    let a = Math.min(1, Math.max(0, (dist - band) / ramp));
    a = a * a * (3 - 2 * a); // smooth start and end
    if (s.subject) a *= 1 - s.subject[i] / 255;
    out[i] = a;
  }
  return out;
}

/** Number of blur levels drawn (plus the sharp photo). */
export const LEVELS = 4;

/** Blur radius of each level for a maximum radius `max` (level 0 is the sharp photo). */
export const levelRadius = (max: number, k: number) => (max * k) / LEVELS;

/**
 * How much of level k (1..LEVELS) to lay over the levels below it, per pixel, 0..255: blending
 * one level at a time gives a smooth mix between the two levels nearest each pixel's amount.
 */
export function levelAlpha(amount: Float32Array, k: number): Uint8ClampedArray {
  const out = new Uint8ClampedArray(amount.length);
  for (let i = 0; i < amount.length; i++) out[i] = Math.min(1, Math.max(0, amount[i] * LEVELS - (k - 1))) * 255;
  return out;
}

/**
 * How much each pixel counts when blurring (0..255): background counts fully, the in-focus
 * subject barely, so its colours don't bleed into the blurred background as a halo.
 */
export function blurWeight(amount: Float32Array): Uint8ClampedArray {
  const out = new Uint8ClampedArray(amount.length);
  for (let i = 0; i < amount.length; i++) out[i] = 5 + amount[i] * 250;
  return out;
}

/** The scale to blur a level at: blur is smooth, so large radii are done on a smaller copy. */
export const levelScale = (radius: number) => Math.min(1, Math.max(0.1, 8 / Math.max(radius, 1)));

/** The largest blur radius in pixels for a photo, from the strength slider (0..100). */
export const maxRadius = (w: number, h: number, strength: number) => (Math.max(w, h) * 0.025 * strength) / 100;

/** A depth map as a grey picture (near = light), RGBA. */
export function depthPicture(depth: Float32Array): Uint8ClampedArray {
  const out = new Uint8ClampedArray(depth.length * 4);
  for (let i = 0; i < depth.length; i++) {
    const v = Math.round(depth[i] * 255);
    out[i * 4] = out[i * 4 + 1] = out[i * 4 + 2] = v;
    out[i * 4 + 3] = 255;
  }
  return out;
}

/** One box-blur pass of half-width r along rows (step 1) or columns (step w), in place. */
function boxPass(src: Float32Array, dst: Float32Array, w: number, h: number, ch: number, r: number, horizontal: boolean) {
  const len = horizontal ? w : h, lines = horizontal ? h : w;
  const sum = new Float64Array(ch);
  for (let line = 0; line < lines; line++) {
    const at = (i: number) => ((horizontal ? line * w + i : i * w + line) * ch);
    sum.fill(0);
    // Edges are extended (clamped), so the border doesn't darken.
    for (let i = -r - 1; i < r; i++) { const o = at(Math.min(len - 1, Math.max(0, i))); for (let c = 0; c < ch; c++) sum[c] += src[o + c]; }
    for (let i = 0; i < len; i++) {
      const add = at(Math.min(len - 1, i + r)), sub = at(Math.max(0, i - r - 1)), o = at(i);
      for (let c = 0; c < ch; c++) { sum[c] += src[add + c] - src[sub + c]; dst[o + c] = sum[c] / (2 * r + 1); }
    }
  }
}

/**
 * A weighted blur of RGBA pixels (w × h) with about `radius` px reach (three box passes, close
 * to a Gaussian): each pixel counts by its weight (0..255), so sharp subject pixels don't smear
 * into the blurred background. The result is opaque RGBA.
 */
export function weightedBlur(rgba: Uint8ClampedArray, weight: Uint8ClampedArray, w: number, h: number, radius: number): Uint8ClampedArray {
  const n = w * h, a = new Float32Array(n * 4), b = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) {
    const k = weight[i] / 255;
    a[i * 4] = rgba[i * 4] * k; a[i * 4 + 1] = rgba[i * 4 + 1] * k; a[i * 4 + 2] = rgba[i * 4 + 2] * k; a[i * 4 + 3] = k;
  }
  const r = Math.max(1, Math.round(radius / 2));
  for (let pass = 0; pass < 3; pass++) { boxPass(a, b, w, h, 4, r, true); boxPass(b, a, w, h, 4, r, false); }
  const out = new Uint8ClampedArray(n * 4);
  for (let i = 0; i < n; i++) {
    const k = a[i * 4 + 3] || 1;
    out[i * 4] = a[i * 4] / k; out[i * 4 + 1] = a[i * 4 + 1] / k; out[i * 4 + 2] = a[i * 4 + 2] / k; out[i * 4 + 3] = 255;
  }
  return out;
}
