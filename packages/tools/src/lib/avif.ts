// AVIF output (TOOL-122): the browser's own encoder when it has one, else the site's WebAssembly
// encoder in a worker (vendor/avif, about 3.5 MB, fetched the first time AVIF is chosen).
import { assetUrl } from '../config';
import { errorText } from '../i18n/error-text';

let native: Promise<boolean> | null = null;
/** True when canvas.toBlob can write AVIF in this browser. */
export function nativeAvif(): Promise<boolean> {
  native ??= new Promise((res) => {
    const c = document.createElement('canvas');
    c.width = c.height = 2;
    c.toBlob((b) => res(b?.type === 'image/avif'), 'image/avif', 0.5);
  });
  return native;
}

let worker: Worker | null = null;
/** The encode in progress. The worker does one at a time, and its replies don't say which image they are for. */
let last: Promise<unknown> = Promise.resolve();

/** Encodes a canvas as AVIF. `quality` is 0–1, as for JPEG and WebP. */
export async function encodeAvif(canvas: HTMLCanvasElement, quality: number): Promise<Blob> {
  if (await nativeAvif()) {
    const b = await new Promise<Blob | null>((res) => canvas.toBlob(res, 'image/avif', quality));
    if (b?.type === 'image/avif') return b;
  }
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  let data: ImageData;
  if (ctx) data = ctx.getImageData(0, 0, canvas.width, canvas.height);
  else {
    // A WebGL canvas: copy it to a 2D one first.
    const c = document.createElement('canvas');
    c.width = canvas.width; c.height = canvas.height;
    const c2 = c.getContext('2d')!;
    c2.drawImage(canvas, 0, 0);
    data = c2.getImageData(0, 0, c.width, c.height);
  }
  const encode = () => new Promise<Blob>((resolve, reject) => {
    const w = (worker ??= new Worker(new URL('./avif.worker.ts', import.meta.url), { type: 'module' }));
    w.onmessage = (e) => (e.data.error ? reject(new Error(errorText(e.data.error))) : resolve(new Blob([e.data.bytes], { type: 'image/avif' })));
    // A worker that failed to start never answers: drop it, so the next encode starts a new one instead of waiting for it.
    w.onerror = (e) => { w.terminate(); if (worker === w) worker = null; reject(new Error(e.message || errorText({ code: 'avifNotStarted' }))); };
    const base = new URL(assetUrl('vendor/avif/'), location.href).href;
    w.postMessage({ base, data: data.data.buffer, width: data.width, height: data.height, quality: Math.round(quality * 100) }, [data.data.buffer]);
  });
  const next = last.then(encode, encode);
  last = next;
  return next;
}
