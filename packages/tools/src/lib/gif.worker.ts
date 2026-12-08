/// <reference lib="webworker" />
// Streams frames into a GIF with gifenc (TOOL-25). Each frame gets its own palette.
// In:  { type: 'start', width, height, colors, repeat } | { type: 'frame', rgba: ArrayBuffer, delay } | { type: 'finish' }
// Out: { type: 'frame-done', count } | { type: 'done', bytes: ArrayBuffer } | { type: 'error', error }
import { GIFEncoder, applyPalette, quantize, type Encoder } from 'gifenc';

let gif: Encoder | null = null;
let opts = { width: 0, height: 0, colors: 256, repeat: 0 };
let count = 0;

self.onmessage = (e: MessageEvent) => {
  const m = e.data;
  try {
    if (m.type === 'start') {
      gif = GIFEncoder();
      opts = { width: m.width, height: m.height, colors: m.colors, repeat: m.repeat };
      count = 0;
    } else if (m.type === 'frame' && gif) {
      const rgba = new Uint8ClampedArray(m.rgba);
      const palette = quantize(rgba, opts.colors);
      const index = applyPalette(rgba, palette);
      gif.writeFrame(index, opts.width, opts.height, { palette, delay: m.delay, repeat: opts.repeat });
      self.postMessage({ type: 'frame-done', count: ++count });
    } else if (m.type === 'finish' && gif) {
      gif.finish();
      const bytes = gif.bytes();
      const buf = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
      gif = null;
      self.postMessage({ type: 'done', bytes: buf }, [buf]);
    }
  } catch (err) {
    self.postMessage({ type: 'error', error: (err as Error).message || String(err) });
  }
};
