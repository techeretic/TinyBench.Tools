/// <reference lib="webworker" />
// Ask Your Documents (TOOL-112): runs a small language model off the main thread. The model and
// its tokenizer are read from the Origin Private File System (saved by ai-download.worker.ts);
// ONNX Runtime is imported from the site's `vendor/ort/`. On WebGPU the key/value cache stays on
// the graphics chip between steps.
//
// In:  { type: 'open', id, backend, ortBase, model, tokenizer, config, kvType, eos }
//      { type: 'run', prompt: string, maxNew }
//      { type: 'cancel' }
// Out: { type: 'opened', backend } | { type: 'text', text } | { type: 'done', text, tokens, seconds }
//      { type: 'error', error }
import type * as Ort from 'onnxruntime-web';
import { Bpe } from './tokenizers';
import { generate, llmConfig, type LlmConfig } from './llm';
import { CodedError, errorReply } from '../i18n/errors';
import { letMessagesIn } from './let-messages-in';

let ort: typeof Ort;
let session: Ort.InferenceSession | null = null;
let tok: Bpe | null = null;
let cfg: LlmConfig | null = null;
let cancelled = false;

const stored = (path: string) => path.replace(/\//g, '__');

self.onmessage = async (e: MessageEvent) => {
  const m = e.data;
  try {
    if (m.type === 'open') {
      ort ??= await import(/* @vite-ignore */ `${m.ortBase}ort.webgpu.min.mjs`);
      ort.env.wasm.wasmPaths = m.ortBase;
      ort.env.wasm.numThreads = self.crossOriginIsolated ? Math.min(4, navigator.hardwareConcurrency || 1) : 1;
      const root = await (await navigator.storage.getDirectory()).getDirectoryHandle('ai-models');
      const dir = await root.getDirectoryHandle(m.id);
      const file = async (p: string) => (await dir.getFileHandle(stored(p))).getFile();
      const config = JSON.parse(await (await file(m.config)).text());
      cfg = llmConfig(config, m.eos, m.kvType);
      tok = new Bpe(JSON.parse(await (await file(m.tokenizer)).text()));
      const bytes = new Uint8Array(await (await file(m.model)).arrayBuffer());
      const onGpu: Record<string, 'gpu-buffer'> = {};
      for (let l = 0; l < cfg.layers; l++) { onGpu[`present.${l}.key`] = 'gpu-buffer'; onGpu[`present.${l}.value`] = 'gpu-buffer'; }
      let backend: 'webgpu' | 'wasm' = m.backend;
      try {
        session = await ort.InferenceSession.create(bytes, {
          executionProviders: [backend], graphOptimizationLevel: 'all',
          ...(backend === 'webgpu' ? { preferredOutputLocation: onGpu } : {}),
        });
      } catch (err) {
        if (backend !== 'webgpu') throw err;
        backend = 'wasm';
        session = await ort.InferenceSession.create(bytes, { executionProviders: ['wasm'], graphOptimizationLevel: 'all' });
      }
      self.postMessage({ type: 'opened', backend });
    } else if (m.type === 'run') {
      if (!session || !tok || !cfg) throw new CodedError('modelNotOpen');
      cancelled = false;
      const t0 = performance.now();
      const ids: number[] = [];
      let last = 0;
      const out = await generate(ort, session, cfg, tok.encode(m.prompt), {
        maxNew: m.maxNew ?? 512,
        onToken: async (id) => {
          ids.push(id);
          // Send text a few times a second, not on every token; hold back a split character.
          if (performance.now() - last > 120) { last = performance.now(); self.postMessage({ type: 'text', text: tok!.decode(ids).replace(/�+$/, '') }); await letMessagesIn(); }
          return !cancelled;
        },
      });
      self.postMessage({ type: 'done', text: tok.decode(out), tokens: out.length, seconds: (performance.now() - t0) / 1000, cancelled });
    } else if (m.type === 'cancel') {
      cancelled = true;
    }
  } catch (err) {
    self.postMessage({ type: 'error', error: errorReply(err) });
  }
};
