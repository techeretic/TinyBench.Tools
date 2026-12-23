// Noise Remover (TOOL-119): the signal processing around the "studio" noise model (a deep
// filtering network for 48 kHz speech, run through ModelSession) and loudness normalization.
// The network only sees features and returns a band mask plus deep-filter coefficients; this
// file turns audio into those features and the network's answer back into audio, following the
// original model's own processing (checked against it: see tests/noise-remover.spec.ts).
// No browser APIs: unit-tested, and run in a worker.

export const RATE = 48_000;
export const FFT_SIZE = 960;
export const HOP = 480;
export const BINS = FFT_SIZE / 2 + 1; // 481
export const ERB_BANDS = 32;
export const DF_BINS = 96;
export const DF_ORDER = 5;
export const DF_LOOKAHEAD = 2;
const ALPHA = 0.99;

// ---- FFT: mixed radix (Stockham), any length made of 2, 3, 4 and 5 -------------------------

export class FFT {
  readonly factors: number[] = [];
  private cos: Float64Array;
  private sin: Float64Array;
  private wr: Float64Array;
  private wi: Float64Array;
  readonly n: number;
  constructor(n: number) {
    this.n = n;
    let m = n;
    for (const p of [4, 2, 3, 5]) while (m % p === 0) { this.factors.push(p); m /= p; }
    if (m !== 1) throw new Error(`FFT size ${n} must be made of 2, 3 and 5.`); // text-ok: a mistake in the code, never shown
    this.cos = Float64Array.from({ length: n }, (_, k) => Math.cos((-2 * Math.PI * k) / n));
    this.sin = Float64Array.from({ length: n }, (_, k) => Math.sin((-2 * Math.PI * k) / n));
    this.wr = new Float64Array(n); this.wi = new Float64Array(n);
  }
  /** In-place forward transform (no scaling). */
  forward(re: Float64Array, im: Float64Array) {
    const n = this.n;
    let xr = re, xi = im, yr = this.wr, yi = this.wi;
    let len = n, s = 1;
    const tr = new Float64Array(5), ti = new Float64Array(5);
    for (const p of this.factors) {
      const m = len / p, step = n / len; // twiddle ω_len^k = cos/sin table at k·step
      for (let pp = 0; pp < m; pp++) {
        for (let q = 0; q < s; q++) {
          for (let r = 0; r < p; r++) { const o = q + s * (pp + r * m); tr[r] = xr[o]; ti[r] = xi[o]; }
          for (let t = 0; t < p; t++) {
            let ar = 0, ai = 0;
            for (let r = 0; r < p; r++) {
              const k = ((r * t) % p) * (n / p);
              const c = this.cos[k], si = this.sin[k];
              ar += tr[r] * c - ti[r] * si; ai += tr[r] * si + ti[r] * c;
            }
            const k = (pp * t * step) % n, c = this.cos[k], si = this.sin[k];
            const o = q + s * (p * pp + t);
            yr[o] = ar * c - ai * si; yi[o] = ar * si + ai * c;
          }
        }
      }
      [xr, yr] = [yr, xr]; [xi, yi] = [yi, xi];
      len = m; s *= p;
    }
    if (xr !== re) { re.set(xr); im.set(xi); this.wr = xr; this.wi = xi; }
  }
}

/** The analysis and synthesis window (Vorbis): w²(n) + w²(n + HOP) = 1. */
export function vorbisWindow(size = FFT_SIZE): Float32Array {
  const h = size / 2;
  return Float32Array.from({ length: size }, (_, i) => { const s = Math.sin((0.5 * Math.PI * (i + 0.5)) / h); return Math.sin(0.5 * Math.PI * s * s); });
}

/** Widths (in FFT bins) of the ERB bands: the model's own band layout. */
export function erbWidths(sr = RATE, fft = FFT_SIZE, bands = ERB_BANDS, minWidth = 2): number[] {
  const f2e = (f: number) => 9.265 * Math.log(1 + f / (24.7 * 9.265));
  const e2f = (e: number) => 24.7 * 9.265 * (Math.exp(e / 9.265) - 1);
  const lo = f2e(0), hi = f2e(sr / 2), step = (hi - lo) / bands, fw = sr / fft;
  const w: number[] = [];
  let prev = 0, over = 0;
  for (let i = 1; i <= bands; i++) {
    const fb = Math.round(e2f(lo + i * step) / fw);
    let nb = fb - prev - over;
    if (nb < minWidth) { over = minWidth - nb; nb = minWidth; } else over = 0;
    w.push(nb); prev = fb;
  }
  w[bands - 1] += 1;
  const extra = w.reduce((a, b) => a + b, 0) - (fft / 2 + 1);
  if (extra > 0) w[bands - 1] -= extra;
  return w;
}

/** Spectrum of frames [start, start + frames): complex, [frames][BINS], scaled like the model's own analysis. */
export interface Spectrum { re: Float32Array; im: Float32Array; frames: number; start: number }

/** Frames for `length` samples: the audio is padded with one FFT of silence at the end. */
export const frameCount = (length: number) => Math.ceil((length + FFT_SIZE) / HOP);

/** Short-time spectrum of 48 kHz audio, for frames [from, to). Frame t covers samples (t − 1)·HOP …. */
export function analyze(x: Float32Array, from = 0, to = frameCount(x.length), fft = new FFT(FFT_SIZE), win = vorbisWindow()): Spectrum {
  const frames = Math.max(0, to - from);
  const re = new Float32Array(frames * BINS), im = new Float32Array(frames * BINS);
  const br = new Float64Array(FFT_SIZE), bi = new Float64Array(FFT_SIZE);
  for (let f = 0; f < frames; f++) {
    const t = from + f;
    for (let i = 0; i < FFT_SIZE; i++) { const j = (t - 1) * HOP + i; br[i] = (j >= 0 && j < x.length ? x[j] : 0) * win[i]; bi[i] = 0; }
    fft.forward(br, bi);
    for (let k = 0; k < BINS; k++) { re[f * BINS + k] = br[k] / FFT_SIZE; im[f * BINS + k] = bi[k] / FFT_SIZE; }
  }
  return { re, im, frames, start: from };
}

/** Adds a spectrum's frames back into audio `y` (overlap-add), in the original timing. */
export function overlapAdd(s: Spectrum, y: Float32Array, fft = new FFT(FFT_SIZE), win = vorbisWindow()) {
  const br = new Float64Array(FFT_SIZE), bi = new Float64Array(FFT_SIZE);
  for (let f = 0; f < s.frames; f++) {
    // Inverse transform via the forward one: x = conj(FFT(conj(X))), with the full Hermitian spectrum.
    for (let k = 0; k < BINS; k++) { br[k] = s.re[f * BINS + k]; bi[k] = -s.im[f * BINS + k]; }
    for (let k = BINS; k < FFT_SIZE; k++) { br[k] = s.re[f * BINS + FFT_SIZE - k]; bi[k] = s.im[f * BINS + FFT_SIZE - k]; }
    fft.forward(br, bi);
    const o = (s.start + f - 1) * HOP;
    for (let i = 0; i < FFT_SIZE; i++) { const j = o + i; if (j >= 0 && j < y.length) y[j] += br[i] * win[i]; }
  }
}

/** Audio (`length` samples) back from a whole-file spectrum. */
export function synthesize(s: Spectrum, length: number, fft = new FFT(FFT_SIZE), win = vorbisWindow()): Float32Array {
  const y = new Float32Array(length);
  overlapAdd(s, y, fft, win);
  return y;
}

/**
 * The network's inputs, made frame by frame: ERB band levels and the unit-normalized low
 * spectrum, each normalized by running averages. Spectra must be fed in order, without gaps.
 */
export class Normalizer {
  private mean = Float64Array.from({ length: ERB_BANDS }, (_, i) => -60 - (30 * i) / (ERB_BANDS - 1));
  private unit = Float64Array.from({ length: DF_BINS }, (_, i) => 0.001 - (0.0009 * i) / (DF_BINS - 1));
  private widths = erbWidths();
  /** Features of `s`: erb [n, 32] and spec [2, n, 96] (real parts, then imaginary). */
  features(s: Spectrum): { erb: Float32Array; spec: Float32Array } {
    const T = s.frames, erb = new Float32Array(T * ERB_BANDS), spec = new Float32Array(2 * T * DF_BINS);
    const { mean, unit, widths } = this;
    for (let t = 0; t < T; t++) {
      let k = 0;
      for (let b = 0; b < ERB_BANDS; b++) {
        let e = 0;
        for (let j = 0; j < widths[b]; j++, k++) { const o = t * BINS + k; e += s.re[o] * s.re[o] + s.im[o] * s.im[o]; }
        const db = 10 * Math.log10(e / widths[b] + 1e-10);
        mean[b] = db * (1 - ALPHA) + mean[b] * ALPHA;
        erb[t * ERB_BANDS + b] = (db - mean[b]) / 40;
      }
      for (let f = 0; f < DF_BINS; f++) {
        const o = t * BINS + f, mag = Math.hypot(s.re[o], s.im[o]);
        unit[f] = mag * (1 - ALPHA) + unit[f] * ALPHA;
        const d = Math.sqrt(unit[f]);
        spec[t * DF_BINS + f] = s.re[o] / d;
        spec[(T + t) * DF_BINS + f] = s.im[o] / d;
      }
    }
    return { erb, spec };
  }
}

/** Features of a whole-file spectrum. */
export const features = (s: Spectrum) => new Normalizer().features(s);

/**
 * Applies the network's answer for frames [from, from + n) to the noisy spectrum, writing into
 * `out`: each band's gain on every bin, then, for the lowest 96 bins, the deep filter (a 5-frame
 * complex filter over frames t-2 … t+2 of the noisy spectrum). `mask` is [n, 32]; `coefs` is
 * [5, n, 96, 2]. `noisy` must hold frames from − 2 … from + n + 1 where they exist; `total` is
 * the file's frame count. Frames are absolute; each spectrum knows its own start.
 */
export function enhance(noisy: Spectrum, out: Spectrum, mask: Float32Array, coefs: Float32Array, from: number, n: number, total = noisy.start + noisy.frames, widths = erbWidths()) {
  for (let t = 0; t < n; t++) {
    const T = from + t, no = (T - noisy.start) * BINS, oo = (T - out.start) * BINS;
    let k = 0;
    for (let b = 0; b < ERB_BANDS; b++) {
      const g = mask[t * ERB_BANDS + b];
      for (let j = 0; j < widths[b]; j++, k++) { out.re[oo + k] = noisy.re[no + k] * g; out.im[oo + k] = noisy.im[no + k] * g; }
    }
    for (let f = 0; f < DF_BINS; f++) {
      let r = 0, im = 0;
      for (let i = 0; i < DF_ORDER; i++) {
        const src = T + i - DF_ORDER + 1 + DF_LOOKAHEAD;
        if (src < 0 || src >= total) continue;
        const c = ((i * n + t) * DF_BINS + f) * 2, cr = coefs[c], ci = coefs[c + 1];
        const so = (src - noisy.start) * BINS + f, xr = noisy.re[so], xi = noisy.im[so];
        r += cr * xr - ci * xi; im += cr * xi + ci * xr;
      }
      out.re[oo + f] = r; out.im[oo + f] = im;
    }
  }
}

/**
 * The network runs on chunks of frames, each with some earlier frames to warm its memory up and
 * a few later ones for its look-ahead. Returns [start, end) to feed and [keepFrom, keepTo) to keep.
 */
export function chunks(frames: number, size = 6000, warm = 1000, ahead = 4): { feed: [number, number]; keep: [number, number] }[] {
  const out: { feed: [number, number]; keep: [number, number] }[] = [];
  for (let s = 0; s < frames; s += size) {
    const e = Math.min(frames, s + size);
    out.push({ feed: [Math.max(0, s - warm), Math.min(frames, e + ahead)], keep: [s, e] });
  }
  return out;
}

/** Strength (0..100) → how much of the original to mix back in: 100 removes all it can. */
export function residual(strength: number): number {
  return strength >= 100 ? 0 : 10 ** (-(6 + strength * 0.3) / 20);
}

/** Mixes `keep` × noisy back into the cleaned audio, in place. */
export function mixBack(clean: Float32Array, noisy: Float32Array, keep: number) {
  if (keep <= 0) return clean;
  for (let i = 0; i < clean.length; i++) clean[i] = clean[i] * (1 - keep) + noisy[i] * keep;
  return clean;
}

// ---- Loudness (ITU-R BS.1770 integrated loudness, gated), for normalization ------------------

/** A biquad filter run over x (Direct Form I), returning a new array. */
function biquad(x: Float32Array, b: number[], a: number[]): Float32Array {
  const y = new Float32Array(x.length);
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < x.length; i++) {
    const v = b[0] * x[i] + b[1] * x1 + b[2] * x2 - a[1] * y1 - a[2] * y2;
    x2 = x1; x1 = x[i]; y2 = y1; y1 = v; y[i] = v;
  }
  return y;
}

/** K-weighting filter coefficients for a sample rate (pre-filter shelf, then high-pass). */
function kWeighting(sr: number) {
  // From the standard's 48 kHz design, re-derived for any rate.
  let f0 = 1681.974450955533, G = 3.999843853973347, Q = 0.7071752369554196;
  let K = Math.tan((Math.PI * f0) / sr), Vh = 10 ** (G / 20), Vb = Vh ** 0.4996667741545416;
  let a0 = 1 + K / Q + K * K;
  const shelf = { b: [(Vh + (Vb * K) / Q + K * K) / a0, (2 * (K * K - Vh)) / a0, (Vh - (Vb * K) / Q + K * K) / a0], a: [1, (2 * (K * K - 1)) / a0, (1 - K / Q + K * K) / a0] };
  f0 = 38.13547087602444; Q = 0.5003270373238773;
  K = Math.tan((Math.PI * f0) / sr);
  a0 = 1 + K / Q + K * K;
  const hp = { b: [1, -2, 1], a: [1, (2 * (K * K - 1)) / a0, (1 - K / Q + K * K) / a0] };
  return [shelf, hp];
}

/** Integrated loudness of mono audio in LUFS (−Infinity for silence). */
export function loudness(x: Float32Array, sr = RATE): number {
  const [s, h] = kWeighting(sr);
  const y = biquad(biquad(x, s.b, s.a), h.b, h.a);
  const block = Math.round(0.4 * sr), step = Math.round(0.1 * sr);
  const z: number[] = [];
  for (let o = 0; o + block <= y.length; o += step) {
    let e = 0;
    for (let i = o; i < o + block; i++) e += y[i] * y[i];
    z.push(e / block);
  }
  if (!z.length) { let e = 0; for (const v of y) e += v * v; z.push(e / Math.max(1, y.length)); }
  const L = (e: number) => -0.691 + 10 * Math.log10(e);
  const abs = z.filter((e) => L(e) > -70);
  if (!abs.length) return -Infinity;
  const rel = L(abs.reduce((a, b) => a + b, 0) / abs.length) - 10;
  const gated = abs.filter((e) => L(e) > rel);
  return L(gated.reduce((a, b) => a + b, 0) / gated.length);
}

/** Gain (linear) to bring audio to `target` LUFS, held so the peak stays at or below −1 dBFS. */
export function normalizeGain(x: Float32Array, target = -16, sr = RATE): { gain: number; limited: boolean } {
  const l = loudness(x, sr);
  if (!Number.isFinite(l)) return { gain: 1, limited: false };
  let peak = 0;
  for (const v of x) peak = Math.max(peak, Math.abs(v));
  const want = 10 ** ((target - l) / 20), most = peak > 0 ? 10 ** (-1 / 20) / peak : want;
  return want > most ? { gain: most, limited: true } : { gain: want, limited: false };
}
