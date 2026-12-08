/// <reference lib="webworker" />
// Downloads one AI model into the Origin Private File System (TOOL-106), off the main thread.
// Resumes: a file that is partly on disk continues with an HTTP Range request (re-hashing the
// part already there first). Verifies every file's size and SHA-256; a mismatch deletes the
// file. meta.json is written last, so its presence means "complete and verified".
//
// Each file has a list of URLs, tried in order (the model's own copy first, then its fallback):
// a failed request or a checksum mismatch moves on to the next one.
//
// In:  { type: 'start', id, name, files: [{ path, urls, bytes, sha256 }] } | { type: 'cancel' }
// Out: { type: 'progress', loaded, total } | { type: 'done' } | { type: 'cancelled' } | { type: 'error', error }
import { Sha256 } from './sha256';

interface Job { id: string; name: string; files: { path: string; urls: string[]; bytes: number; sha256: string }[] }

let ctrl: AbortController | null = null;

const storedName = (path: string) => path.replace(/\//g, '__');
const CHUNK = 4 << 20;

self.onmessage = async (e: MessageEvent) => {
  const m = e.data;
  if (m.type === 'cancel') { ctrl?.abort(); return; }
  if (m.type !== 'start') return;
  ctrl = new AbortController();
  try {
    await run(m as Job, ctrl.signal);
    self.postMessage({ type: 'done' });
  } catch (err) {
    if (ctrl.signal.aborted) self.postMessage({ type: 'cancelled' });
    else self.postMessage({ type: 'error', error: (err as Error).message || String(err) });
  }
};

async function run(job: Job, signal: AbortSignal) {
  const root = await (await navigator.storage.getDirectory()).getDirectoryHandle('ai-models', { create: true });
  const dir = await root.getDirectoryHandle(job.id, { create: true });
  const total = job.files.reduce((n, f) => n + f.bytes, 0);
  let done = 0;
  let last = 0;
  const report = (cur: number, force = false) => {
    const now = performance.now();
    if (!force && now - last < 100) return;
    last = now;
    self.postMessage({ type: 'progress', loaded: done + cur, total });
  };

  for (const f of job.files) {
    const handle = await dir.getFileHandle(storedName(f.path), { create: true });
    const io = await handle.createSyncAccessHandle();
    try {
      let have = io.getSize();
      if (have > f.bytes) { io.truncate(0); have = 0; }
      let hash = new Sha256();
      // Re-hash what an earlier, interrupted download left.
      for (let at = 0; at < have; at += CHUNK) {
        const part = new Uint8Array(Math.min(CHUNK, have - at));
        io.read(part, { at });
        hash.update(part);
      }
      report(have, true);
      let lastError: Error | null = null;
      for (let k = 0; k < f.urls.length; k++) {
        try {
          if (have < f.bytes) {
            const res = await fetch(f.urls[k], { signal, headers: have ? { Range: `bytes=${have}-` } : {}, cache: 'no-store' });
            if (!res.ok) throw new Error(`The download failed (HTTP ${res.status}). Check your connection and try again.`);
            if (have && res.status !== 206) {
              // The server ignored the Range and sent the whole file: start this file over.
              io.truncate(0);
              have = 0;
              hash = new Sha256();
            }
            const reader = res.body!.getReader();
            let at = have;
            try {
              for (;;) {
                const { done: end, value } = await reader.read();
                if (end) break;
                if (at + value.length > f.bytes) {
                  io.truncate(0); at = 0; hash = new Sha256();
                  throw new Error('The download was larger than expected, so it was discarded.');
                }
                io.write(value, { at });
                hash.update(value);
                at += value.length;
                report(at);
              }
            } finally {
              io.flush();
              have = at;
            }
          }
          if (have !== f.bytes) throw new Error('The download stopped early. Try again to resume it.');
          if (hash.hex() !== f.sha256) {
            io.truncate(0); have = 0; hash = new Sha256();
            throw new Error('The downloaded file did not match its published checksum, so it was discarded. Try again.');
          }
          lastError = null;
          break;
        } catch (err) {
          if (signal.aborted) throw err;
          lastError = err as Error;
          // The same bytes come from every source, so a partial file resumes from the next one.
        }
      }
      if (lastError) throw lastError;
      done += f.bytes;
    } finally {
      io.close();
    }
  }

  const meta = await dir.getFileHandle('meta.json', { create: true });
  const io = await meta.createSyncAccessHandle();
  try {
    const bytes = new TextEncoder().encode(JSON.stringify({ id: job.id, name: job.name, bytes: total, savedAt: new Date().toISOString() }));
    io.truncate(0);
    io.write(bytes, { at: 0 });
    io.flush();
  } finally {
    io.close();
  }
  report(0, true);
}
