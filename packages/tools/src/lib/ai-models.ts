// On-device AI models (TOOL-106): which models exist, where they come from, and the copies
// saved in this browser.
//
// Source (decision TOOL-139): small models are served by the site itself
// (`${assetBase}models/<id>/<file>`, copied there by `tools-assets`); large ones come from the
// model-hosting service at a pinned revision. Every file has a known size and SHA-256, and a
// download that doesn't match is thrown away.
//
// Storage: the Origin Private File System, under ai-models/<id>/. Each model folder holds its
// files plus meta.json, written only once every file is complete and verified. A folder
// without meta.json is a partial download that can resume.
import { assetUrl, toolsConfig } from '../config';
import { models as builtIn } from './ai-catalog.js';
import { messages } from '../i18n';
import en from '../i18n/en/ai-model';

const t = messages('ai-model', en);

export interface ModelFile {
  /** Path in the model's folder (or the hosted repo), e.g. "onnx/model_fp16.onnx". */
  path: string;
  bytes: number;
  sha256: string;
}

export interface ModelSpec {
  /** Stable id, also the folder name. Changing a model's files means a new id. */
  id: string;
  /** Plain description shown to people, with no brand names, e.g. "background removal model". */
  name: string;
  /** 'site': served by the site (`tools-assets` copies it). 'hub': the model-hosting service. */
  source: 'site' | 'hub';
  /** Where `tools-assets` fetches a 'site' model from: the model hub (default) or a GitHub repo. */
  from?: 'hub' | 'github';
  /** For 'hub' (and for `tools-assets` fetching a 'site' model): the repo and pinned commit. */
  repo?: string;
  revision?: string;
  /** The first file is the one the runtime opens. */
  files: ModelFile[];
  /** Rough memory the model needs while running, in MB. */
  memoryMB: number;
  /**
   * 'required': too slow or too big without WebGPU. 'preferred': WebGPU when the browser has
   * it, WebAssembly otherwise. 'cpu': always WebAssembly (small models, where GPU setup costs
   * more than it saves).
   */
  webgpu: 'required' | 'preferred' | 'cpu';
  /** Half-precision weights: on WebGPU the graphics chip must offer 16-bit floats ('shader-f16'). */
  f16?: boolean;
  /** Largest single weight in MB, for models in one big file (the GPU loads weights one by one). */
  tensorMB?: number;
  license: string;
  /**
   * TinyBench's own copy of the files on the model-hosting service (the same bytes, at the same
   * paths). For 'hub' models browsers try it first and fall back to the original repo. 'site'
   * models are always served by the site itself (no third-party request); for them the copy is
   * only where the build (`tools-assets`) fetches the files from.
   */
  mirror?: { repo: string; revision: string };
}

/**
 * The model-hosting service. Only reached for 'hub' models (and 'site' models in a build that
 * doesn't serve them, see `siteModels`), and only after the user asks.
 */
export const HUB = 'https://huggingface.co';

const catalog = new Map<string, ModelSpec>(builtIn.map((m) => [m.id, m]));

/** Adds models to the catalog. Tools register their own; tests register a tiny one. */
export function registerModels(...specs: ModelSpec[]) {
  for (const s of specs) catalog.set(s.id, s);
}

export const modelSpec = (id: string) => catalog.get(id);

export const modelBytes = (m: ModelSpec) => m.files.reduce((n, f) => n + f.bytes, 0);

/** Whether this site serves the model itself: a 'site' model in a build that includes them (#57). */
export const servedBySite = (m: ModelSpec) => m.source === 'site' && toolsConfig().siteModels;

export function fileUrl(m: ModelSpec, f: ModelFile): string {
  if (servedBySite(m)) return assetUrl(`models/${m.id}/${f.path}`);
  if (m.from === 'github') return `https://raw.githubusercontent.com/${m.repo}/${m.revision}/${f.path}`;
  return `${HUB}/${m.repo}/resolve/${m.revision}/${f.path}`;
}

/** Where a browser fetches a file from, in order: unless the site serves it, TinyBench's copy (if any), then the original. */
export function fileUrls(m: ModelSpec, f: ModelFile): string[] {
  const own = m.mirror && !servedBySite(m) ? [`${HUB}/${m.mirror.repo}/resolve/${m.mirror.revision}/${f.path}`] : [];
  return [...own, fileUrl(m, f)];
}

/**
 * Exactly which model this is, for the download notice and Settings: its published name (the
 * repo, as its authors named it), license, pinned version and public page at that version.
 */
export function modelSource(m: ModelSpec): { name: string; license: string; version: string; url: string; copyUrl?: string } | null {
  if (!m.repo || !m.revision) return null;
  const url = m.from === 'github' ? `https://github.com/${m.repo}/tree/${m.revision}` : `${HUB}/${m.repo}/tree/${m.revision}`;
  const copyUrl = m.mirror && !servedBySite(m) ? `${HUB}/${m.mirror.repo}/tree/${m.mirror.revision}` : undefined;
  return { name: m.repo, license: m.license, version: m.revision.slice(0, 7), url, ...(copyUrl ? { copyUrl } : {}) };
}

/** The hosts a model downloads from, as the notice names them: the first choice, then the fallback. */
export function modelHosts(m: ModelSpec): string[] {
  const host = (url: string) => { try { return new URL(url, location.href).host; } catch { return url; } };
  return [...new Set(fileUrls(m, m.files[0]).map(host))];
}

/** The host a model downloads from first, as the notice names it. */
export const modelHost = (m: ModelSpec): string => modelHosts(m)[0];

// ---- Storage ------------------------------------------------------------------------------

export interface SavedModel {
  id: string;
  name: string;
  bytes: number;
  savedAt: string;
}

const ROOT = 'ai-models';
/** A file's name in the model folder: nested paths are flattened. */
export const storedName = (path: string) => path.replace(/\//g, '__');

export const storageSupported = () => typeof navigator !== 'undefined' && !!navigator.storage?.getDirectory;

async function root(create = false): Promise<FileSystemDirectoryHandle | null> {
  if (!storageSupported()) return null;
  try {
    return await (await navigator.storage.getDirectory()).getDirectoryHandle(ROOT, { create });
  } catch {
    return null;
  }
}

/** A folder's handles (the DOM typings don't include the async iterator yet). */
const entries = (d: FileSystemDirectoryHandle) => (d as unknown as { values(): AsyncIterable<FileSystemHandle> }).values();

export async function modelDir(id: string, create = false): Promise<FileSystemDirectoryHandle | null> {
  const r = await root(create);
  if (!r) return null;
  try { return await r.getDirectoryHandle(id, { create }); } catch { return null; }
}

async function readMeta(dir: FileSystemDirectoryHandle): Promise<SavedModel | null> {
  try {
    return JSON.parse(await (await (await dir.getFileHandle('meta.json')).getFile()).text());
  } catch {
    return null;
  }
}

/** True when every file of the model is saved and verified. */
export async function isModelSaved(m: ModelSpec): Promise<boolean> {
  const dir = await modelDir(m.id);
  return !!dir && !!(await readMeta(dir));
}

/** Bytes already on disk for a model, complete or not (for "resume from X MB"). */
export async function savedBytes(id: string): Promise<number> {
  const dir = await modelDir(id);
  if (!dir) return 0;
  let n = 0;
  for await (const h of entries(dir)) {
    if (h.kind === 'file' && h.name !== 'meta.json') n += (await (h as FileSystemFileHandle).getFile()).size;
  }
  return n;
}

/** Every model saved in this browser, complete ones only. For a site's Settings page. */
export async function listSavedModels(): Promise<SavedModel[]> {
  const r = await root();
  if (!r) return [];
  const out: SavedModel[] = [];
  for await (const h of entries(r)) {
    if (h.kind !== 'directory') continue;
    const meta = await readMeta(h as FileSystemDirectoryHandle);
    if (meta) out.push(meta);
  }
  return out.sort((a, b) => a.name.localeCompare(b.name));
}

export async function deleteModel(id: string): Promise<void> {
  const r = await root();
  try { await r?.removeEntry(id, { recursive: true }); } catch { /* not there */ }
  notify();
}

/** Removes every saved model, including partial downloads ("Erase local data"). */
export async function clearModels(): Promise<void> {
  if (!storageSupported()) return;
  try { await (await navigator.storage.getDirectory()).removeEntry(ROOT, { recursive: true }); } catch { /* not there */ }
  notify();
}

/** A saved model file, for the runtime to open. */
export async function modelFile(m: ModelSpec, path = m.files[0].path): Promise<File> {
  const dir = await modelDir(m.id);
  if (!dir) throw new Error(t('notSaved'));
  return (await dir.getFileHandle(storedName(path))).getFile();
}

// Other tabs and components hear about downloads and deletes.
const EVENT = 'tools:ai-models';
let channel: BroadcastChannel | null = null;
try { channel = new BroadcastChannel(EVENT); } catch { /* old browser */ }

export function notify() {
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(EVENT));
  channel?.postMessage('changed');
}

export function onModelsChange(fn: () => void): () => void {
  window.addEventListener(EVENT, fn);
  const onMsg = () => fn();
  channel?.addEventListener('message', onMsg);
  return () => {
    window.removeEventListener(EVENT, fn);
    channel?.removeEventListener('message', onMsg);
  };
}
