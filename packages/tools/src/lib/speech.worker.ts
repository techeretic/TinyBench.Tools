/// <reference lib="webworker" />
// Transcribe (TOOL-108): runs a speech-recognition model off the main thread. The model's files
// are read from the Origin Private File System, where ai-download.worker.ts saved them; ONNX
// Runtime itself is imported from the site's `vendor/ort/` (like ai-session.worker.ts).
//
// In:  { type: 'open', id, backend, ortBase }
//      { type: 'run', audio: Float32Array (16 kHz mono), language: string | null, task }
//      { type: 'cancel' }
// Out: { type: 'opened', backend } | { type: 'language', code }
//      { type: 'segments', segments, done (seconds) } | { type: 'finished' | 'cancelled' }
//      { type: 'error', error }
import type * as Ort from 'onnxruntime-web';
import { RATE, SpeechModel, WINDOW, makeVocab, type Options } from './speech';
import { CodedError, errorReply } from '../i18n/errors';
import { letMessagesIn } from './let-messages-in';

let ort: typeof Ort;
let model: SpeechModel | null = null;
let cancelled = false;

const stored = (path: string) => path.replace(/\//g, '__');

async function read(dir: FileSystemDirectoryHandle, path: string) {
  return (await dir.getFileHandle(stored(path))).getFile();
}

async function session(bytes: ArrayBuffer, backend: 'webgpu' | 'wasm') {
  try {
    return await ort.InferenceSession.create(new Uint8Array(bytes), { executionProviders: [backend], graphOptimizationLevel: 'all' });
  } catch (err) {
    if (backend !== 'webgpu') throw err;
    return ort.InferenceSession.create(new Uint8Array(bytes), { executionProviders: ['wasm'], graphOptimizationLevel: 'all' });
  }
}

self.onmessage = async (e: MessageEvent) => {
  const m = e.data;
  try {
    if (m.type === 'open') {
      ort ??= await import(/* @vite-ignore */ `${m.ortBase}ort.webgpu.min.mjs`);
      ort.env.wasm.wasmPaths = m.ortBase;
      ort.env.wasm.numThreads = self.crossOriginIsolated ? Math.min(4, navigator.hardwareConcurrency || 1) : 1;
      const root = await (await navigator.storage.getDirectory()).getDirectoryHandle('ai-models');
      const dir = await root.getDirectoryHandle(m.id);
      const [enc, dec, tok, gen, cfg] = await Promise.all(
        ['onnx/encoder_model_quantized.onnx', 'onnx/decoder_model_merged_quantized.onnx', 'tokenizer.json', 'generation_config.json', 'config.json'].map((p) => read(dir, p)),
      );
      const config = JSON.parse(await cfg.text());
      const encoder = await session(await enc.arrayBuffer(), m.backend);
      const decoder = await session(await dec.arrayBuffer(), m.backend);
      model = new SpeechModel(ort as never, encoder as never, decoder as never, makeVocab(JSON.parse(await tok.text()), JSON.parse(await gen.text())), {
        layers: config.decoder_layers, heads: config.decoder_attention_heads, dModel: config.d_model,
      });
      self.postMessage({ type: 'opened', backend: m.backend });
    } else if (m.type === 'run') {
      if (!model) throw new CodedError('modelNotOpen');
      cancelled = false;
      const audio = m.audio as Float32Array;
      const language: string = m.language ?? (await model.detectLanguage(audio.subarray(0, WINDOW)));
      self.postMessage({ type: 'language', code: language });
      const opts: Options & { language: string } = { language, task: m.task };
      let pos = 0;
      while (pos < audio.length - RATE / 2) {
        await letMessagesIn();
        if (cancelled) { self.postMessage({ type: 'cancelled' }); return; }
        const { segments, consumed } = await model.window(audio.subarray(pos, pos + WINDOW), pos / RATE, opts);
        pos = Math.min(audio.length, pos + Math.round(consumed * RATE));
        self.postMessage({ type: 'segments', segments, done: pos / RATE });
      }
      self.postMessage({ type: 'finished' });
    } else if (m.type === 'cancel') {
      cancelled = true;
    }
  } catch (err) {
    self.postMessage({ type: 'error', error: errorReply(err) });
  }
};
