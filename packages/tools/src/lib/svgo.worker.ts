/// <reference lib="webworker" />
// Runs SVGO off the main thread (TOOL-26).
// In:  { svg: string, config }   Out: { ok: true, data } | { ok: false, error }
import { optimize } from 'svgo/browser';

self.onmessage = (e: MessageEvent<{ svg: string; config: Parameters<typeof optimize>[1] }>) => {
  try {
    const { data } = optimize(e.data.svg, e.data.config);
    self.postMessage({ ok: true, data });
  } catch (err) {
    self.postMessage({ ok: false, error: (err as Error).message || String(err) });
  }
};
