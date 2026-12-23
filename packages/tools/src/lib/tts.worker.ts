/// <reference lib="webworker" />
// Text to Speech (TOOL-115): turns sentences into speech off the main thread. The speech model,
// its voices and a pronunciation dictionary are read from the Origin Private File System (saved
// by ai-download.worker.ts); ONNX Runtime is imported from the site's `vendor/ort/`.
//
// In:  { type: 'open', ortBase, model, lexicon: { id, files: [gold, silver] }, british }
//      { type: 'run', sentences: string[], voice, speed }
//      { type: 'cancel' }
// Out: { type: 'opened' } | { type: 'audio', index, samples: Float32Array, seconds }
//      { type: 'done', seconds, cancelled } | { type: 'error', error }
import type * as Ort from 'onnxruntime-web';
import { Lexicon, chunkPhonemes, phonemize, tokenIds } from './tts';
import { CodedError, errorReply } from '../i18n/errors';
import { letMessagesIn } from './let-messages-in';

let ort: typeof Ort;
let session: Ort.InferenceSession | null = null;
let vocab: Record<string, number> = {};
let lexicon: Lexicon | null = null;
let lexiconId = '';
let modelId = '';
const voices = new Map<string, Float32Array>();
let cancelled = false;

const stored = (path: string) => path.replace(/\//g, '__');
const dirOf = async (id: string) => (await (await navigator.storage.getDirectory()).getDirectoryHandle('ai-models')).getDirectoryHandle(id);
const fileOf = async (id: string, path: string) => (await (await dirOf(id)).getFileHandle(stored(path))).getFile();

self.onmessage = async (e: MessageEvent) => {
  const m = e.data;
  try {
    if (m.type === 'open') {
      ort ??= await import(/* @vite-ignore */ `${m.ortBase}ort.webgpu.min.mjs`);
      ort.env.wasm.wasmPaths = m.ortBase;
      ort.env.wasm.numThreads = self.crossOriginIsolated ? Math.min(4, navigator.hardwareConcurrency || 1) : 1;
      modelId = m.model;
      if (!session) {
        const bytes = new Uint8Array(await (await fileOf(m.model, 'onnx/model_quantized.onnx')).arrayBuffer());
        session = await ort.InferenceSession.create(bytes, { executionProviders: ['wasm'], graphOptimizationLevel: 'all' });
        vocab = JSON.parse(await (await fileOf(m.model, 'tokenizer.json')).text()).model.vocab;
      }
      if (lexiconId !== m.lexicon.id) {
        const [gold, silver] = await Promise.all((m.lexicon.files as string[]).map(async (f) => JSON.parse(await (await fileOf(m.lexicon.id, f)).text())));
        lexicon = new Lexicon(gold, silver, m.british);
        lexiconId = m.lexicon.id;
      }
      self.postMessage({ type: 'opened' });
    } else if (m.type === 'run') {
      if (!session || !lexicon) throw new CodedError('speechNotOpen');
      cancelled = false;
      const t0 = performance.now();
      let voice = voices.get(m.voice);
      if (!voice) {
        voice = new Float32Array(await (await fileOf(modelId, `voices/${m.voice}.bin`)).arrayBuffer());
        voices.set(m.voice, voice);
      }
      const list = m.sentences as string[];
      for (let i = 0; i < list.length && !cancelled; i++) {
        const parts: Float32Array[] = [];
        for (const chunk of chunkPhonemes(phonemize(list[i], lexicon))) {
          await letMessagesIn();
          if (cancelled) break;
          const ids = tokenIds(chunk, vocab);
          if (ids.length <= 2) continue;
          // The voice's style for an utterance of this many phonemes.
          const k = Math.min(ids.length - 2, voice.length / 256 - 1);
          const r = await session.run({
            input_ids: new ort.Tensor('int64', BigInt64Array.from(ids, (v) => BigInt(v)), [1, ids.length]),
            style: new ort.Tensor('float32', voice.slice(k * 256, k * 256 + 256), [1, 256]),
            speed: new ort.Tensor('float32', Float32Array.of(m.speed), [1]),
          });
          parts.push(r.waveform.data as Float32Array);
        }
        const n = parts.reduce((a, p) => a + p.length, 0);
        const samples = new Float32Array(n);
        let o = 0;
        for (const p of parts) { samples.set(p, o); o += p.length; }
        (self as unknown as Worker).postMessage({ type: 'audio', index: i, samples }, [samples.buffer]);
      }
      self.postMessage({ type: 'done', seconds: (performance.now() - t0) / 1000, cancelled });
    } else if (m.type === 'cancel') {
      cancelled = true;
    }
  } catch (err) {
    self.postMessage({ type: 'error', error: errorReply(err) });
  }
};
