// Image Compare (TOOL-127): one half of the comparison off the main thread. The tool starts two
// of these, one for the pixel diff and one for SSIM, so they run at the same time.
import { diff, ssimOf, type DiffStats, type Options } from './image-compare';

export interface Request { seq: number; part: 'diff' | 'ssim'; a: Uint8ClampedArray; b: Uint8ClampedArray; w: number; h: number; opts: Options }
export type Reply =
  | { seq: number; part: 'diff'; stats: DiffStats; marked: Uint8ClampedArray; heat: Uint8ClampedArray }
  | { seq: number; part: 'ssim'; ssim: number }
  | { seq: number; part: 'diff' | 'ssim'; error: string };

const post = (r: Reply, t: Transferable[] = []) => (self as unknown as Worker).postMessage(r, t);

self.onmessage = (e: MessageEvent<Request>) => {
  const { seq, part, a, b, w, h, opts } = e.data;
  try {
    if (part === 'ssim') return post({ seq, part, ssim: ssimOf(a, b, w, h) });
    const marked = new Uint8ClampedArray(w * h * 4), heat = new Uint8ClampedArray(w * h * 4);
    const stats = diff(a, b, w, h, opts, marked, heat);
    post({ seq, part, stats, marked, heat }, [marked.buffer, heat.buffer]);
  } catch (err) {
    post({ seq, part, error: (err as Error).message });
  }
};
