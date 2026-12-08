/// <reference lib="webworker" />
// Alt Text (TOOL-116): runs the image description model off the main thread. Its four parts and
// tokenizer are read from the Origin Private File System (saved by ai-download.worker.ts); ONNX
// Runtime is imported from the site's `vendor/ort/`.
//
// In:  { type: 'open', id, ortBase }
//      { type: 'describe', index, pixels: Uint8ClampedArray (768 × 768 RGBA), describe: boolean, objects: boolean }
// Out: { type: 'opened' } | { type: 'result', index, caption, description, objects: string[], seconds }
//      { type: 'error', error, index? }
import type * as Ort from 'onnxruntime-web';
import { Bpe } from './tokenizers';
import { Describer, captionConfig, objectNames, pixelValues, plain } from './caption';

let ort: typeof Ort;
let model: { d: Describer; tok: Bpe } | null = null;

const stored = (path: string) => path.replace(/\//g, '__');

async function open(id: string) {
  const root = await (await navigator.storage.getDirectory()).getDirectoryHandle('ai-models');
  const dir = await root.getDirectoryHandle(id);
  const file = async (p: string) => (await dir.getFileHandle(stored(p))).getFile();
  const session = async (p: string) => ort.InferenceSession.create(new Uint8Array(await (await file(p)).arrayBuffer()), { executionProviders: ['wasm'], graphOptimizationLevel: 'all' });
  const tok = new Bpe(JSON.parse(await (await file('tokenizer.json')).text()));
  const d = new Describer(ort, {
    vision: await session('onnx/vision_encoder_quantized.onnx'),
    embed: await session('onnx/embed_tokens_quantized.onnx'),
    encoder: await session('onnx/encoder_model_quantized.onnx'),
    decoder: await session('onnx/decoder_model_merged_quantized.onnx'),
  }, { ids: (t) => [0, ...tok.encode(t), 2] }, captionConfig(JSON.parse(await (await file('config.json')).text())));
  model = { d, tok };
}

self.onmessage = async (e: MessageEvent) => {
  const m = e.data;
  try {
    if (m.type === 'open') {
      ort ??= await import(/* @vite-ignore */ `${m.ortBase}ort.webgpu.min.mjs`);
      ort.env.wasm.wasmPaths = m.ortBase;
      ort.env.wasm.numThreads = self.crossOriginIsolated ? Math.min(4, navigator.hardwareConcurrency || 1) : 1;
      if (!model) await open(m.id);
      self.postMessage({ type: 'opened' });
    } else if (m.type === 'describe') {
      if (!model) throw new Error('The image description model is not open.');
      const t0 = performance.now();
      const { d, tok } = model;
      const img = await d.see(pixelValues(m.pixels));
      const caption = plain(tok.decode(await d.ask(img, 'caption', 60)));
      const description = m.describe ? plain(tok.decode(await d.ask(img, 'describe', 160))) : '';
      const objects = m.objects ? objectNames(tok.decode(await d.ask(img, 'objects', 120), true)) : [];
      self.postMessage({ type: 'result', index: m.index, caption, description, objects, seconds: (performance.now() - t0) / 1000 });
    }
  } catch (err) {
    self.postMessage({ type: 'error', index: m.index, error: (err as Error).message || String(err) });
  }
};
