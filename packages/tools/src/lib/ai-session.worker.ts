/// <reference lib="webworker" />
// Runs one AI model with ONNX Runtime Web, off the main thread (TOOL-106). The model is read
// from the Origin Private File System, where ai-download.worker.ts saved it; nothing is
// fetched here except ONNX Runtime itself, from the site's `vendor/ort/` (copied there by
// `tools-assets`; imported at run time so bundlers don't emit a second 28 MB engine).
//
// In:  { type: 'open', id, file, backend: 'webgpu' | 'wasm', ortBase }
//      { type: 'run', seq, feeds: Record<string, PlainTensor>, outputs?: string[] }
//      { type: 'close' }
// Out: { type: 'opened', backend, inputs, outputs } | { type: 'result', seq, outputs }
//      { type: 'error', seq?, error }
import type * as Ort from 'onnxruntime-web';

let ort: typeof Ort;

export interface PlainTensor {
  type: Ort.Tensor.Type;
  dims: number[];
  data: Ort.Tensor.DataType;
}

let session: Ort.InferenceSession | null = null;

const plain = (t: Ort.Tensor): PlainTensor => ({ type: t.type, dims: [...t.dims], data: t.data as Ort.Tensor.DataType });

self.onmessage = async (e: MessageEvent) => {
  const m = e.data;
  try {
    if (m.type === 'open') {
      ort ??= await import(/* @vite-ignore */ `${m.ortBase}ort.webgpu.min.mjs`);
      ort.env.wasm.wasmPaths = m.ortBase;
      ort.env.logLevel = 'error'; // model-load warnings (e.g. deprecated attributes) aren't the visitor's concern
      // Threads need cross-origin isolation, which static hosting can't turn on.
      ort.env.wasm.numThreads = self.crossOriginIsolated ? Math.min(4, navigator.hardwareConcurrency || 1) : 1;
      const root = await (await navigator.storage.getDirectory()).getDirectoryHandle('ai-models');
      const dir = await root.getDirectoryHandle(m.id);
      const bytes = new Uint8Array(await (await (await dir.getFileHandle(m.file)).getFile()).arrayBuffer());
      let backend: 'webgpu' | 'wasm' = m.backend;
      try {
        session = await ort.InferenceSession.create(bytes, { executionProviders: [backend], graphOptimizationLevel: 'all', logSeverityLevel: 3 });
      } catch (err) {
        if (backend !== 'webgpu') throw err;
        backend = 'wasm'; // the GPU path failed on this device: use the processor instead
        session = await ort.InferenceSession.create(bytes, { executionProviders: ['wasm'], graphOptimizationLevel: 'all', logSeverityLevel: 3 });
      }
      self.postMessage({ type: 'opened', backend, inputs: session.inputNames, outputs: session.outputNames });
    } else if (m.type === 'run') {
      if (!session) throw new Error('The model is not open.');
      const feeds: Record<string, Ort.Tensor> = {};
      for (const [k, t] of Object.entries(m.feeds as Record<string, PlainTensor>)) feeds[k] = new ort.Tensor(t.type, t.data, t.dims);
      const res = await session.run(feeds, m.outputs);
      const outputs: Record<string, PlainTensor> = {};
      const transfer: Transferable[] = [];
      for (const [k, t] of Object.entries(res)) {
        const p = plain(t.location === 'cpu' ? t : new ort.Tensor(t.type, await t.getData(), t.dims));
        outputs[k] = p;
        if (ArrayBuffer.isView(p.data)) transfer.push(p.data.buffer as ArrayBuffer);
      }
      self.postMessage({ type: 'result', seq: m.seq, outputs }, transfer);
    } else if (m.type === 'close') {
      await session?.release();
      session = null;
      self.close();
    }
  } catch (err) {
    self.postMessage({ type: 'error', seq: m.seq, error: (err as Error).message || String(err) });
  }
};
