// Image Compare (TOOL-127): the numbers behind the comparison. Pure functions on RGBA pixels, so
// they run in a worker and in Node tests alike.
//
// - Mismatch: pixelmatch (the reference library for screenshot testing) counts pixels whose colour
//   difference is above a threshold, ignoring anti-aliasing unless asked.
// - PSNR: over the R, G and B channels, as scikit-image's peak_signal_noise_ratio (data range 255).
// - SSIM: on brightness (Rec. 601 luma), as scikit-image's structural_similarity with
//   gaussian_weights=True, sigma=1.5, use_sample_covariance=False and data_range=255: an 11-tap
//   Gaussian window with mirrored edges, averaged without the 5-pixel border.
import pixelmatch from 'pixelmatch';

export interface Stats {
  width: number;
  height: number;
  mismatched: number;
  /** 0–100. */
  mismatchPct: number;
  /** In dB; Infinity when the images are identical. */
  psnr: number;
  ssim: number;
  /** Largest per-channel difference anywhere, 0–255. */
  maxDelta: number;
  ms: number;
}

/** Pixels composited over white, as R, G, B bytes per pixel (alpha dropped). */
export function flatten(rgba: Uint8ClampedArray | Uint8Array): Uint8Array {
  const n = rgba.length >> 2, out = new Uint8Array(n * 3);
  for (let i = 0; i < n; i++) {
    const a = rgba[i * 4 + 3];
    for (let c = 0; c < 3; c++) {
      const v = rgba[i * 4 + c];
      out[i * 3 + c] = a === 255 ? v : Math.round((v * a + 255 * (255 - a)) / 255);
    }
  }
  return out;
}

export function psnr(a: Uint8Array, b: Uint8Array): number {
  let sum = 0;
  for (let i = 0; i < a.length; i++) { const d = a[i] - b[i]; sum += d * d; }
  const mse = sum / a.length;
  return mse === 0 ? Infinity : 10 * Math.log10((255 * 255) / mse);
}

/** Rec. 601 luma from flattened RGB, as floats (0–255). */
export function luma(rgb: Uint8Array): Float32Array {
  const n = rgb.length / 3, out = new Float32Array(n);
  for (let i = 0; i < n; i++) out[i] = 0.299 * rgb[i * 3] + 0.587 * rgb[i * 3 + 1] + 0.114 * rgb[i * 3 + 2];
  return out;
}

const SIGMA = 1.5, R = 5; // scipy's gaussian_filter: radius = int(truncate 3.5 × sigma + 0.5)
const KERNEL = (() => {
  const k = new Float64Array(2 * R + 1);
  let s = 0;
  for (let i = -R; i <= R; i++) s += k[i + R] = Math.exp(-(i * i) / (2 * SIGMA * SIGMA));
  return k.map((v) => v / s);
})();

/** scipy's 'reflect' edge mode: d c b a | a b c d | d c b a. */
function reflect(i: number, n: number) {
  if (n === 1) return 0;
  while (i < 0 || i >= n) i = i < 0 ? -i - 1 : 2 * n - i - 1;
  return i;
}

/** Mean SSIM of two w × h brightness images. */
export function ssim(x: Float32Array, y: Float32Array, w: number, h: number): number {
  const C1 = (0.01 * 255) ** 2, C2 = (0.03 * 255) ** 2;
  // Horizontal pass: five blurred maps (x, y, x², y², xy) in one loop over each row.
  const n = w * h;
  const hx = new Float32Array(n), hy = new Float32Array(n), hxx = new Float32Array(n), hyy = new Float32Array(n), hxy = new Float32Array(n);
  const idx = new Int32Array(w + 2 * R);
  for (let i = -R; i < w + R; i++) idx[i + R] = reflect(i, w);
  for (let r = 0; r < h; r++) {
    const o = r * w;
    for (let c = 0; c < w; c++) {
      let sx = 0, sy = 0, sxx = 0, syy = 0, sxy = 0;
      for (let k = 0; k <= 2 * R; k++) {
        const j = o + idx[c + k], g = KERNEL[k], a = x[j], b = y[j];
        sx += g * a; sy += g * b; sxx += g * a * a; syy += g * b * b; sxy += g * a * b;
      }
      hx[o + c] = sx; hy[o + c] = sy; hxx[o + c] = sxx; hyy[o + c] = syy; hxy[o + c] = sxy;
    }
  }
  // Vertical pass, keeping only rows and columns away from the border (as scikit-image crops).
  let total = 0, count = 0;
  const rows = new Int32Array(2 * R + 1);
  for (let r = R; r < h - R; r++) {
    for (let k = 0; k <= 2 * R; k++) rows[k] = reflect(r + k - R, h) * w;
    for (let c = R; c < w - R; c++) {
      let mx = 0, my = 0, xx = 0, yy = 0, xy = 0;
      for (let k = 0; k <= 2 * R; k++) {
        const j = rows[k] + c, g = KERNEL[k];
        mx += g * hx[j]; my += g * hy[j]; xx += g * hxx[j]; yy += g * hyy[j]; xy += g * hxy[j];
      }
      const vx = xx - mx * mx, vy = yy - my * my, cov = xy - mx * my;
      total += ((2 * mx * my + C1) * (2 * cov + C2)) / ((mx * mx + my * my + C1) * (vx + vy + C2));
      count++;
    }
  }
  return count ? total / count : x.every((v, i) => v === y[i]) ? 1 : 0;
}

/**
 * A heat map of the difference: the first image faded to light grey, tinted by how much each pixel
 * changed. Small changes (compression noise) are a faint tint; large ones run from red through
 * orange and yellow to white.
 */
export function heatmap(a: Uint8Array, b: Uint8Array, out: Uint8ClampedArray, fade = 0.15): number {
  let max = 0;
  for (let i = 0, p = 0; p < out.length; i += 3, p += 4) {
    const d = Math.max(Math.abs(a[i] - b[i]), Math.abs(a[i + 1] - b[i + 1]), Math.abs(a[i + 2] - b[i + 2]));
    if (d > max) max = d;
    const g = 255 + ((0.299 * a[i] + 0.587 * a[i + 1] + 0.114 * a[i + 2]) - 255) * fade;
    if (d === 0) { out[p] = out[p + 1] = out[p + 2] = g; out[p + 3] = 255; continue; }
    const t = Math.min(1, d / 160);
    const r = 200 + t * 55, gg = Math.max(0, Math.min(255, (t - 0.25) * 1.6 * 255)), bb = Math.max(0, Math.min(255, (t - 0.7) * 3.3 * 255));
    const m = Math.min(1, 0.12 + d / 40); // how much of the colour shows over the grey
    out[p] = g + (r - g) * m;
    out[p + 1] = g + (gg - g) * m;
    out[p + 2] = g + (bb - g) * m;
    out[p + 3] = 255;
  }
  return max;
}

export interface Options { threshold: number; includeAA: boolean }

export type DiffStats = Omit<Stats, 'ssim'>;

/** Mismatch, PSNR and both diff images (fills `marked` and `heat`). */
export function diff(a: Uint8ClampedArray, b: Uint8ClampedArray, w: number, h: number, opts: Options, marked: Uint8ClampedArray, heat: Uint8ClampedArray): DiffStats {
  const t0 = performance.now();
  const mismatched = pixelmatch(a, b, marked, w, h, { threshold: opts.threshold, includeAA: opts.includeAA, alpha: 0.15, diffColorAlt: [0, 160, 255] });
  const fa = flatten(a), fb = flatten(b);
  const maxDelta = heatmap(fa, fb, heat);
  return { width: w, height: h, mismatched, mismatchPct: (100 * mismatched) / (w * h), psnr: psnr(fa, fb), maxDelta, ms: performance.now() - t0 };
}

/** SSIM of two equally sized RGBA images (on brightness, over white). */
export function ssimOf(a: Uint8ClampedArray, b: Uint8ClampedArray, w: number, h: number): number {
  return ssim(luma(flatten(a)), luma(flatten(b)), w, h);
}

/** Everything at once (tests and Node use; the tool runs the two halves in parallel workers). */
export function compare(a: Uint8ClampedArray, b: Uint8ClampedArray, w: number, h: number, opts: Options, marked: Uint8ClampedArray, heat: Uint8ClampedArray): Stats {
  const d = diff(a, b, w, h, opts, marked, heat);
  return { ...d, ssim: d.maxDelta === 0 ? 1 : ssimOf(a, b, w, h) };
}

/** How two images of different sizes are lined up. */
export type Align = 'fit' | 'topleft';

/** The canvas size both images are drawn onto. */
export function frame(a: { width: number; height: number }, b: { width: number; height: number }, align: Align) {
  return align === 'fit' ? { w: a.width, h: a.height } : { w: Math.max(a.width, b.width), h: Math.max(a.height, b.height) };
}

/** A plain-words reading of the numbers. */
export function verdict(s: Stats): string {
  if (s.maxDelta === 0) return 'The images are identical, pixel for pixel.';
  if (s.mismatched === 0) return 'No visible difference: the pixels differ only slightly, below the threshold.';
  if (s.ssim > 0.98) return 'Very close: small differences, hard to see.';
  if (s.ssim > 0.9) return 'Similar, with some visible differences.';
  return 'Clearly different.';
}
