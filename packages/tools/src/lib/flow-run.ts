// Image Flows runner (#46): runs a recipe on files in the browser. One file at a time goes through
// the steps on a canvas; a batch runs two files at once, can be cancelled, and a file that fails
// doesn't stop the others. See docs/flows.md for why this is on the main thread for now.
import { encodeCanvas, scaleToCanvas } from './image';
import { DEFAULT_MARK, drawMark, loadFont, type Mark } from './watermark';
import { imageExif } from './photo-denoise';
import { jpegWithExif, pngWithExif, readTiff, webpWithExif, writeTiff } from './photo-exif';
import { messages } from '../i18n';
import en from '../i18n/en/image-flows';
import { tf } from './flow-words';
import { formatFor, outputName, type Format, type Recipe } from './flow';

const t = messages('image-flows', en);

export interface FlowResult { blob: Blob; name: string; width: number; height: number }

const aborted = (signal?: AbortSignal) => { if (signal?.aborted) throw new DOMException('Cancelled', 'AbortError'); };

function toCanvas(src: CanvasImageSource & { width: number; height: number }) {
  const c = document.createElement('canvas');
  c.width = src.width; c.height = src.height;
  c.getContext('2d')!.drawImage(src, 0, 0);
  return c;
}

/** Runs every step of `recipe` on one file. `n` is its place in the batch, for the name pattern. */
export async function runFile(file: File, recipe: Recipe, n = 1, signal?: AbortSignal): Promise<FlowResult> {
  let bmp: ImageBitmap;
  try { bmp = await createImageBitmap(file, { imageOrientation: 'from-image' }); }
  catch { throw new Error(t('cannotOpen')); }
  let canvas: HTMLCanvasElement;
  try { canvas = toCanvas(bmp); } finally { bmp.close(); }

  let format: Format = formatFor(file.type);
  let quality = 0.92;
  let strip: 'none' | 'location' | 'all' = 'none';
  for (const step of recipe.steps) {
    aborted(signal);
    switch (step.kind) {
      case 'resize': {
        const { w, h } = step.options;
        const k = Math.min(1, w > 0 ? w / canvas.width : 1, h > 0 ? h / canvas.height : 1);
        if (k < 1) canvas = scaleToCanvas(canvas, Math.max(1, Math.round(canvas.width * k)), Math.max(1, Math.round(canvas.height * k)));
        break;
      }
      case 'convert': format = step.options.format; break;
      case 'compress': quality = step.options.quality / 100; break;
      case 'watermark': {
        const o = step.options;
        if (!o.text.trim()) break;
        const mark: Mark = { ...DEFAULT_MARK, kind: 'text', text: o.text, place: o.place, size: o.size, opacity: o.opacity, color: o.color, rotation: o.place === 'tile' ? -30 : 0 };
        await loadFont(mark.font, mark.text);
        drawMark(canvas.getContext('2d')!, canvas.width, canvas.height, mark);
        break;
      }
      case 'strip': if (strip !== 'all') strip = step.options.what; break;
    }
  }
  aborted(signal);
  let blob = await encodeCanvas(canvas, format, quality);
  const { width, height } = canvas;
  canvas.width = canvas.height = 0; // let the browser free the pixels now

  // The canvas drops all photo details. Put the camera details back unless a step removed them.
  if (strip !== 'all') {
    try {
      const block = imageExif(new Uint8Array(await file.arrayBuffer()));
      const exif = block ? readTiff(block) : null;
      if (exif) {
        const tiff = writeTiff(exif, { dropGps: strip === 'location' });
        const b = new Uint8Array(await blob.arrayBuffer());
        const out = format === 'image/jpeg' ? jpegWithExif(b, tiff) : format === 'image/png' ? pngWithExif(b, tiff) : webpWithExif(b, tiff, width, height);
        blob = new Blob([out as BlobPart], { type: format });
      }
    } catch { /* unreadable details: the file is saved without them */ }
  }
  return { blob, name: outputName(recipe.output.pattern, file.name, n, format), width, height };
}

export type ItemState =
  | { state: 'waiting' }
  | { state: 'running' }
  | { state: 'done'; result: FlowResult }
  | { state: 'failed'; error: string }
  | { state: 'cancelled' };

/** Runs a batch, two files at a time, telling `onItem` as each file changes state. */
export async function runBatch(files: File[], recipe: Recipe, onItem: (i: number, s: ItemState) => void, signal?: AbortSignal, concurrency = 2) {
  let next = 0;
  const worker = async () => {
    while (next < files.length) {
      const i = next++;
      if (signal?.aborted) { onItem(i, { state: 'cancelled' }); continue; }
      onItem(i, { state: 'running' });
      try { onItem(i, { state: 'done', result: await runFile(files[i], recipe, i + 1, signal) }); }
      catch (e) {
        if ((e as Error).name === 'AbortError') onItem(i, { state: 'cancelled' });
        else onItem(i, { state: 'failed', error: (e as Error).message || tf('cannotProcess') });
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(concurrency, files.length) }, worker));
}

/** All results in one ZIP, stored as they are (they're already compressed). */
export async function zipResults(results: FlowResult[]): Promise<Blob> {
  const { zip } = await import('fflate');
  const input: Record<string, [Uint8Array, { level: 0 }]> = {};
  for (const r of results) input[r.name] = [new Uint8Array(await r.blob.arrayBuffer()), { level: 0 }];
  const out = await new Promise<Uint8Array>((res, rej) => zip(input, (err, data) => (err ? rej(err) : res(data))));
  return new Blob([out as BlobPart], { type: 'application/zip' });
}
