/// <reference lib="webworker" />
// Encodes AVIF with the site's WebAssembly encoder (vendor/avif), for browsers that can't (TOOL-122).
// In: { base, data: ArrayBuffer (RGBA), width, height, quality }   Out: { bytes } | { error }
let mod: Promise<{ encode(d: BufferSource, w: number, h: number, o: object): Uint8Array | null }> | null = null;

self.onmessage = async (e: MessageEvent) => {
  const { base, data, width, height, quality } = e.data;
  try {
    mod ??= import(/* @vite-ignore */ `${base}avif_enc.js`).then((m) => m.default({ noInitialRun: true }));
    const out = (await mod).encode(new Uint8Array(data), width, height, {
      quality, qualityAlpha: -1, denoiseLevel: 0, tileColsLog2: 0, tileRowsLog2: 0, speed: 8, subsample: 1,
      chromaDeltaQ: false, sharpness: 0, tune: 0, enableSharpYUV: false, bitDepth: 8,
    });
    if (!out) throw new Error('The AVIF encoder failed.');
    const bytes = out.slice().buffer;
    self.postMessage({ bytes }, [bytes]);
  } catch (err) {
    self.postMessage({ error: (err as Error).message || String(err) });
  }
};
