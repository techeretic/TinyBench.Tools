// On-device AI runtime for tools (TOOL-106): what this device can run, downloading a model
// once (with progress, cancel and resume), and running it in a worker.
//
//   const model = useModel('some-model');      // state + download()/cancel()
//   <ModelPanel model={model} />                // the notice, progress and device line
//   const s = await ModelSession.open(spec, model.backend!);
//   const out = await s.run({ input: { type: 'float32', dims: [1, 3], data } });
import { useCallback, useEffect, useRef, useState } from 'react';
import { assetUrl } from '../config';
import {
  fileUrls, isModelSaved, modelBytes, modelSpec, notify, onModelsChange, savedBytes, storageSupported, storedName,
  deleteModel, type ModelSpec,
} from './ai-models';
import type { PlainTensor } from './ai-session.worker';

export type { PlainTensor };
export type Backend = 'webgpu' | 'wasm';

// ---- What this device can do ----------------------------------------------------------------

export interface DeviceInfo {
  webgpu: boolean;
  /** Largest single GPU buffer, MB, when WebGPU is available. */
  gpuBufferMB?: number;
  /** The graphics chip offers 16-bit floats in shaders ('shader-f16'). */
  gpuF16?: boolean;
  /** navigator.deviceMemory (GB, rounded and capped by the browser), when the browser reports it. */
  memoryGB?: number;
  opfs: boolean;
  /** A secure page (https:// or localhost). Browsers offer model storage and WebGPU only there. */
  secure?: boolean;
}

let deviceP: Promise<DeviceInfo> | null = null;

export function deviceInfo(): Promise<DeviceInfo> {
  deviceP ??= (async () => {
    const info: DeviceInfo = { webgpu: false, opfs: storageSupported(), secure: typeof isSecureContext === 'undefined' || isSecureContext };
    const mem = (navigator as Navigator & { deviceMemory?: number }).deviceMemory;
    if (typeof mem === 'number') info.memoryGB = mem;
    const gpu = (navigator as Navigator & { gpu?: { requestAdapter(): Promise<{ limits: { maxBufferSize: number }; features: { has(f: string): boolean } } | null> } }).gpu;
    if (gpu) {
      try {
        const adapter = await gpu.requestAdapter();
        if (adapter) {
          info.webgpu = true;
          info.gpuBufferMB = Math.round(adapter.limits.maxBufferSize / 2 ** 20);
          info.gpuF16 = adapter.features.has('shader-f16');
        }
      } catch { /* no adapter */ }
    }
    return info;
  })();
  return deviceP;
}

export type Check = { ok: true; backend: Backend } | { ok: false; reason: string };

/** Whether this device can run the model, and on which backend. Never throws. */
export function checkModel(m: ModelSpec, d: DeviceInfo): Check {
  // A plain http:// address other than localhost (a self-hosted copy opened from another device):
  // the browser hides model storage there, whatever the browser. Say so, not "this browser".
  if (d.secure === false) {
    return { ok: false, reason: 'AI tools need a secure address, and this page was opened over plain http://. Open it at an https:// address, or at http://localhost on the computer that runs it.' };
  }
  if (!d.opfs) return { ok: false, reason: 'This browser can’t save AI models on the device, so this tool can’t run here. A current version of any major browser can.' };
  if (m.webgpu === 'required' && !d.webgpu) {
    return { ok: false, reason: 'This tool needs WebGPU (the browser’s access to the graphics chip), and this browser or device doesn’t offer it. A recent desktop browser usually does.' };
  }
  if (d.memoryGB !== undefined && d.memoryGB * 1024 < m.memoryMB) {
    return { ok: false, reason: `This model needs about ${fmtGB(m.memoryMB)} of memory to run, and this device reports ${d.memoryGB} GB.` };
  }
  // The largest GPU buffer the model needs: its biggest weight if known, else its biggest file.
  const biggest = m.tensorMB ?? Math.max(...m.files.map((f) => f.bytes)) / 2 ** 20;
  const gpuFits = d.webgpu && (d.gpuBufferMB === undefined || d.gpuBufferMB >= biggest) && (!m.f16 || d.gpuF16 !== false);
  if (m.webgpu === 'required' && !gpuFits) {
    return { ok: false, reason: m.f16 && d.gpuF16 === false
      ? 'This device’s graphics chip doesn’t support the 16-bit numbers this model uses.'
      : 'This device’s graphics chip can’t hold this model.' };
  }
  return { ok: true, backend: m.webgpu !== 'cpu' && gpuFits ? 'webgpu' : 'wasm' };
}

const fmtGB = (mb: number) => `${(mb / 1024).toFixed(mb < 1024 ? 1 : 0)} GB`;

export const backendLabel = (b: Backend) =>
  b === 'webgpu' ? 'Runs on your graphics chip (WebGPU)' : 'Runs on your processor (WebAssembly)';

// ---- Download -------------------------------------------------------------------------------

export interface DownloadHandle {
  done: Promise<'done' | 'cancelled'>;
  cancel(): void;
}

/** Downloads a model into this browser. Resumes a partial download. Rejects on errors. */
export function downloadModel(m: ModelSpec, onProgress: (loaded: number, total: number) => void): DownloadHandle {
  const worker = new Worker(new URL('./ai-download.worker.ts', import.meta.url), { type: 'module' });
  const done = (async () => {
    const need = modelBytes(m) - (await savedBytes(m.id));
    const est = await navigator.storage.estimate?.().catch(() => null);
    if (est?.quota !== undefined && est.usage !== undefined && est.quota - est.usage < need) {
      throw new Error(`Not enough free storage for this model: it needs ${fmtMB(need)} and the browser allows ${fmtMB(est.quota - est.usage)} more.`);
    }
    navigator.storage.persist?.().catch(() => {}); // ask the browser not to evict it
    return new Promise<'done' | 'cancelled'>((resolve, reject) => {
      worker.onmessage = (e) => {
        const d = e.data;
        if (d.type === 'progress') onProgress(d.loaded, d.total);
        else if (d.type === 'done') { notify(); resolve('done'); }
        else if (d.type === 'cancelled') resolve('cancelled');
        else if (d.type === 'error') reject(new Error(d.error));
      };
      worker.onerror = (e) => reject(new Error(e.message || 'The download stopped.'));
      worker.postMessage({
        type: 'start',
        id: m.id,
        name: m.name,
        files: m.files.map((f) => ({ path: storedName(f.path), urls: fileUrls(m, f).map((u) => new URL(u, location.href).href), bytes: f.bytes, sha256: f.sha256 })),
      });
    });
  })().finally(() => worker.terminate());
  return { done, cancel: () => worker.postMessage({ type: 'cancel' }) };
}

export const fmtMB = (bytes: number) => {
  const mb = bytes / 2 ** 20;
  return mb >= 100 ? `${Math.round(mb)} MB` : mb >= 1 ? `${mb.toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;
};

// ---- Running --------------------------------------------------------------------------------

/** Where `tools-assets` puts ONNX Runtime Web. */
export const ORT_DIR = 'vendor/ort/';

export class ModelSession {
  private seq = 0;
  private pending = new Map<number, { resolve: (o: Record<string, PlainTensor>) => void; reject: (e: Error) => void }>();

  private constructor(private worker: Worker, readonly backend: Backend, readonly inputs: string[], readonly outputs: string[]) {
    worker.onmessage = (e) => {
      const d = e.data;
      const p = this.pending.get(d.seq);
      if (!p) return;
      this.pending.delete(d.seq);
      if (d.type === 'result') p.resolve(d.outputs);
      else p.reject(new Error(d.error));
    };
  }

  /** Opens a downloaded model. Falls back to WebAssembly if WebGPU fails on this device. */
  static open(m: ModelSpec, backend: Backend, file = m.files[0].path): Promise<ModelSession> {
    const worker = new Worker(new URL('./ai-session.worker.ts', import.meta.url), { type: 'module' });
    return new Promise((resolve, reject) => {
      worker.onmessage = (e) => {
        const d = e.data;
        if (d.type === 'opened') resolve(new ModelSession(worker, d.backend, d.inputs, d.outputs));
        else { worker.terminate(); reject(new Error(d.error)); }
      };
      worker.onerror = (e) => { worker.terminate(); reject(new Error(e.message || 'The model could not start.')); };
      worker.postMessage({ type: 'open', id: m.id, file: storedName(file), backend, ortBase: new URL(assetUrl(ORT_DIR), location.href).href });
    });
  }

  run(feeds: Record<string, PlainTensor>, outputs?: string[]): Promise<Record<string, PlainTensor>> {
    const seq = ++this.seq;
    return new Promise((resolve, reject) => {
      this.pending.set(seq, { resolve, reject });
      this.worker.postMessage({ type: 'run', seq, feeds, outputs });
    });
  }

  close() {
    this.worker.postMessage({ type: 'close' });
    for (const p of this.pending.values()) p.reject(new Error('Closed.'));
    this.pending.clear();
  }
}

// ---- React hook -----------------------------------------------------------------------------

export type ModelStatus = 'checking' | 'unsupported' | 'needed' | 'downloading' | 'ready' | 'error';

export interface ModelState {
  spec: ModelSpec;
  status: ModelStatus;
  /** Bytes on disk (partial or complete) and the model's full size. */
  loaded: number;
  total: number;
  backend?: Backend;
  /** Why it can't run here ('unsupported') or what went wrong ('error'). */
  message?: string;
  download(): void;
  cancel(): void;
  remove(): Promise<void>;
}

export function useModel(id: string): ModelState {
  const spec = modelSpec(id);
  if (!spec) throw new Error(`Unknown AI model "${id}". Register it with registerModels().`);
  const total = modelBytes(spec);
  const [s, setS] = useState<Pick<ModelState, 'status' | 'loaded' | 'backend' | 'message'>>({ status: 'checking', loaded: 0 });
  const job = useRef<DownloadHandle | null>(null);

  const refresh = useCallback(async () => {
    if (job.current) return;
    const check = checkModel(spec, await deviceInfo());
    if (!check.ok) { setS({ status: 'unsupported', loaded: 0, message: check.reason }); return; }
    if (await isModelSaved(spec)) setS({ status: 'ready', loaded: total, backend: check.backend });
    else setS({ status: 'needed', loaded: await savedBytes(spec.id), backend: check.backend });
  }, [spec, total]);

  useEffect(() => {
    refresh();
    const off = onModelsChange(refresh);
    return () => { off(); job.current?.cancel(); };
  }, [refresh]);

  const download = useCallback(() => {
    if (job.current) return;
    setS((p) => ({ ...p, status: 'downloading', message: undefined }));
    const h = downloadModel(spec, (loaded) => setS((p) => ({ ...p, loaded })));
    job.current = h;
    h.done
      .then(() => { job.current = null; return refresh(); })
      .catch(async (e: Error) => {
        job.current = null;
        // What is really on disk now: a file that failed its checksum was discarded, so don't
        // offer to resume from the bytes that were downloaded.
        const loaded = await savedBytes(spec.id).catch(() => 0);
        setS((p) => ({ ...p, status: 'error', message: e.message, loaded }));
      });
  }, [spec, refresh]);

  const cancel = useCallback(() => job.current?.cancel(), []);
  const remove = useCallback(async () => { await deleteModel(spec.id); await refresh(); }, [spec, refresh]);

  return { spec, total, ...s, download, cancel, remove };
}
