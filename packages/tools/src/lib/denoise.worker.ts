// Noise Remover worker (TOOL-119): cleans 48 kHz mono audio off the main thread.
// Standard: RNNoise (a small recurrent noise suppressor compiled to WebAssembly, bundled).
// Studio: a deep filtering network (ModelSession-style: ONNX Runtime from the site's
// `vendor/ort/`, the model from browser storage), with the processing in lib/denoise.ts.
// In:  { type: 'run', engine: 'standard' | 'studio', audio, strength, normalize, id?, file?, ortBase? }
// Out: { type: 'progress', done } · { type: 'done', audio, before, after, limited } · { type: 'error', error }
import type * as Ort from 'onnxruntime-web';
import {
  BINS, DF_BINS, DF_LOOKAHEAD, DF_ORDER, ERB_BANDS, FFT, Normalizer, analyze, chunks, enhance, frameCount, loudness, mixBack, normalizeGain, overlapAdd, residual, vorbisWindow,
} from './denoise';

/** The suppressor’s output lags its input by two frames (measured: tests/noise-remover.spec.ts). */
export const RNN_DELAY = 960;

let ort: typeof Ort | undefined;
let studio: Ort.InferenceSession | undefined;
const post = (m: unknown, t: Transferable[] = []) => (self as unknown as Worker).postMessage(m, t);

async function standard(x: Float32Array): Promise<Float32Array> {
  const { Rnnoise } = await import('@shiguredo/rnnoise-wasm');
  const r = await Rnnoise.load();
  const st = r.createDenoiseState();
  const n = r.frameSize, out = new Float32Array(x.length), f = new Float32Array(n);
  try {
    // Run one extra frame of silence so the last frame comes out, then undo the one-frame lag.
    for (let o = 0; o < x.length + RNN_DELAY; o += n) {
      for (let i = 0; i < n; i++) f[i] = (x[o + i] ?? 0) * 32768;
      st.processFrame(f);
      for (let i = 0; i < n; i++) { const j = o + i - RNN_DELAY; if (j >= 0 && j < out.length) out[j] = f[i] / 32768; }
      if (o % (n * 2000) === 0) post({ type: 'progress', done: o / x.length });
    }
  } finally { st.destroy(); }
  return out;
}

async function studioRun(x: Float32Array, m: { id: string; file: string; ortBase: string }): Promise<Float32Array> {
  if (!studio) {
    ort ??= await import(/* @vite-ignore */ `${m.ortBase}ort.webgpu.min.mjs`);
    ort!.env.wasm.wasmPaths = m.ortBase;
    ort!.env.wasm.numThreads = self.crossOriginIsolated ? Math.min(4, navigator.hardwareConcurrency || 1) : 1;
    const root = await (await navigator.storage.getDirectory()).getDirectoryHandle('ai-models');
    const file = await (await (await root.getDirectoryHandle(m.id)).getFileHandle(m.file.replace(/\//g, '__'))).getFile();
    studio = await ort!.InferenceSession.create(new Uint8Array(await file.arrayBuffer()), { executionProviders: ['wasm'], graphOptimizationLevel: 'all', logSeverityLevel: 3 });
  }
  // Chunk by chunk, so memory stays small for long recordings: features are kept for the whole
  // file (about 0.9 KB a frame, 160 MB for 30 minutes), spectra only for the chunk at hand.
  const fft = new FFT(960), win = vorbisWindow();
  const T = frameCount(x.length), list = chunks(T), norm = new Normalizer();
  const erbAll = new Float32Array(T * ERB_BANDS), reAll = new Float32Array(T * DF_BINS), imAll = new Float32Array(T * DF_BINS);
  const y = new Float32Array(x.length);
  let ready = 0; // features exist for frames [0, ready)
  for (const [ci, c] of list.entries()) {
    const [a, b] = c.feed, n = b - a;
    for (; ready < b; ready = Math.min(b, ready + 500)) {
      const f = norm.features(analyze(x, ready, Math.min(b, ready + 500), fft, win)), m = f.erb.length / ERB_BANDS;
      erbAll.set(f.erb, ready * ERB_BANDS);
      reAll.set(f.spec.subarray(0, m * DF_BINS), ready * DF_BINS);
      imAll.set(f.spec.subarray(m * DF_BINS), ready * DF_BINS);
    }
    const sp = new Float32Array(2 * n * DF_BINS);
    sp.set(reAll.subarray(a * DF_BINS, b * DF_BINS), 0);
    sp.set(imAll.subarray(a * DF_BINS, b * DF_BINS), n * DF_BINS);
    const r = await studio.run({
      [studio.inputNames[0]]: new ort!.Tensor('float32', erbAll.slice(a * ERB_BANDS, b * ERB_BANDS), [1, 1, n, ERB_BANDS]),
      [studio.inputNames[1]]: new ort!.Tensor('float32', sp, [1, 2, n, DF_BINS]),
    });
    const maskAll = r[studio.outputNames[0]].data as Float32Array, coefAll = r[studio.outputNames[1]].data as Float32Array;
    const [ka, kb] = c.keep, k = kb - ka, off = ka - a;
    const coefs = new Float32Array(DF_ORDER * k * DF_BINS * 2);
    for (let i = 0; i < DF_ORDER; i++) coefs.set(coefAll.subarray((i * n + off) * DF_BINS * 2, (i * n + off + k) * DF_BINS * 2), i * k * DF_BINS * 2);
    const noisy = analyze(x, Math.max(0, ka - DF_LOOKAHEAD), Math.min(T, kb + DF_LOOKAHEAD), fft, win);
    const out = { re: new Float32Array(k * BINS), im: new Float32Array(k * BINS), frames: k, start: ka };
    enhance(noisy, out, maskAll.subarray(off * ERB_BANDS, (off + k) * ERB_BANDS), coefs, ka, k, T);
    overlapAdd(out, y, fft, win);
    post({ type: 'progress', done: (ci + 1) / list.length });
  }
  return y;
}

self.onmessage = async (e: MessageEvent) => {
  const m = e.data;
  if (m.type !== 'run') return;
  try {
    const x = m.audio as Float32Array;
    const before = loudness(x);
    const clean = m.engine === 'studio' ? await studioRun(x, m) : await standard(x);
    mixBack(clean, x, residual(m.strength));
    let limited = false;
    if (m.normalize) {
      const g = normalizeGain(clean);
      limited = g.limited;
      for (let i = 0; i < clean.length; i++) clean[i] *= g.gain;
    }
    post({ type: 'done', audio: clean, before, after: loudness(clean), limited }, [clean.buffer]);
  } catch (err) {
    post({ type: 'error', error: (err as Error).message || String(err) });
  }
};
