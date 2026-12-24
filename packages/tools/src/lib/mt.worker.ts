/// <reference lib="webworker" />
// Translate (TOOL-114): runs the translation models off the main thread. Each language pair's
// encoder, decoder and tokenizer are read from the Origin Private File System (saved by
// ai-download.worker.ts); ONNX Runtime is imported from the site's `vendor/ort/`.
//
// In:  { type: 'open', ids: string[], ortBase }       (the pair models, in the order to run)
//      { type: 'run', texts: string[] }               (each translated on its own)
//      { type: 'cancel' }
// Out: { type: 'opened' } | { type: 'piece', index, text } | { type: 'done', seconds, cancelled }
//      { type: 'error', error }
import type * as Ort from 'onnxruntime-web';
import { Unigram } from './tokenizers';
import { errorReply } from '../i18n/errors';
import { letMessagesIn } from './let-messages-in';
import { mtConfig, translateIds, type MtConfig } from './translate';

let ort: typeof Ort;
interface Stage { enc: Ort.InferenceSession; dec: Ort.InferenceSession; tok: Unigram; cfg: MtConfig }
let stages: Stage[] = [];
let cancelled = false;
const cache = new Map<string, Stage>();

const stored = (path: string) => path.replace(/\//g, '__');

async function openStage(id: string): Promise<Stage> {
  const hit = cache.get(id);
  if (hit) return hit;
  const root = await (await navigator.storage.getDirectory()).getDirectoryHandle('ai-models');
  const dir = await root.getDirectoryHandle(id);
  const file = async (p: string) => (await dir.getFileHandle(stored(p))).getFile();
  const bytes = async (p: string) => new Uint8Array(await (await file(p)).arrayBuffer());
  const opts: Ort.InferenceSession.SessionOptions = { executionProviders: ['wasm'], graphOptimizationLevel: 'all' };
  const stage: Stage = {
    enc: await ort.InferenceSession.create(await bytes('onnx/encoder_model_quantized.onnx'), opts),
    dec: await ort.InferenceSession.create(await bytes('onnx/decoder_model_merged_quantized.onnx'), opts),
    tok: new Unigram(JSON.parse(await (await file('tokenizer.json')).text())),
    cfg: mtConfig(JSON.parse(await (await file('config.json')).text())),
  };
  cache.set(id, stage);
  return stage;
}

self.onmessage = async (e: MessageEvent) => {
  const m = e.data;
  try {
    if (m.type === 'open') {
      ort ??= await import(/* @vite-ignore */ `${m.ortBase}ort.webgpu.min.mjs`);
      ort.env.wasm.wasmPaths = m.ortBase;
      ort.env.wasm.numThreads = self.crossOriginIsolated ? Math.min(4, navigator.hardwareConcurrency || 1) : 1;
      stages = [];
      for (const id of m.ids as string[]) stages.push(await openStage(id));
      self.postMessage({ type: 'opened' });
    } else if (m.type === 'run') {
      cancelled = false;
      const t0 = performance.now();
      const texts = m.texts as string[];
      let last = t0;
      const goOn = async () => {
        if (performance.now() - last > 50) { await letMessagesIn(); last = performance.now(); }
        return !cancelled;
      };
      for (let i = 0; i < texts.length && !cancelled; i++) {
        let text = texts[i];
        for (const s of stages) {
          if (cancelled) break;
          const ids = await translateIds(ort, s.enc, s.dec, s.cfg, s.tok.encode(text), { onToken: goOn });
          text = s.tok.decode(ids);
        }
        if (cancelled) break; // half a sentence
        self.postMessage({ type: 'piece', index: i, text });
      }
      self.postMessage({ type: 'done', seconds: (performance.now() - t0) / 1000, cancelled });
    } else if (m.type === 'cancel') {
      cancelled = true;
    }
  } catch (err) {
    self.postMessage({ type: 'error', error: errorReply(err) });
  }
};
