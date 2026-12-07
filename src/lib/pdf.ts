import type { PDFDocumentProxy } from 'pdfjs-dist';
import { assetUrl } from '../config';

let pdfjsPromise: Promise<typeof import('pdfjs-dist')> | null = null;

/** Lazily load pdf.js (about 1.5 MB) only on tools that render pages. */
export function loadPdfjs() {
  pdfjsPromise ??= (async () => {
    const [pdfjs, worker] = await Promise.all([import('pdfjs-dist'), import('pdfjs-dist/build/pdf.worker.min.mjs?url')]);
    pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
    return pdfjs;
  })();
  return pdfjsPromise;
}

export type PdfHandle = PDFDocumentProxy & { close: () => Promise<void> };

/** Open a PDF with pdf.js. Call close() when done to free the worker's memory. */
export async function openPdf(data: ArrayBuffer): Promise<PdfHandle> {
  const pdfjs = await loadPdfjs();
  const base = assetUrl('vendor/pdfjs/');
  // pdf.js transfers the buffer to its worker, so hand it a copy.
  const task = pdfjs.getDocument({
    data: new Uint8Array(data.slice(0)),
    cMapUrl: base + 'cmaps/',
    cMapPacked: true,
    standardFontDataUrl: base + 'standard_fonts/',
    wasmUrl: base + 'wasm/',
    iccUrl: base + 'iccs/',
  });
  const doc = await task.promise;
  return Object.assign(doc, { close: () => task.destroy() });
}

/** Render one page (1-based) to a canvas at the given scale (1 = 72 DPI). */
export async function renderPage(doc: PDFDocumentProxy, pageNo: number, scale: number, rotation = 0): Promise<HTMLCanvasElement> {
  const page = await doc.getPage(pageNo);
  const viewport = page.getViewport({ scale, rotation: (page.rotate + rotation) % 360 });
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(viewport.width);
  canvas.height = Math.ceil(viewport.height);
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  await page.render({ canvas, viewport }).promise;
  page.cleanup();
  return canvas;
}

export const canvasToBlob = (c: HTMLCanvasElement, type = 'image/png', quality?: number) =>
  new Promise<Blob>((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('Could not encode image'))), type, quality));

/** Load with pdf-lib, turning its errors into friendly messages. */
export async function loadPdfLib(data: ArrayBuffer) {
  const { PDFDocument } = await import('pdf-lib');
  try {
    return await PDFDocument.load(data, { updateMetadata: false });
  } catch (e) {
    const msg = String((e as Error).message);
    if (/encrypt/i.test(msg)) throw new Error('This PDF is password-protected. Remove the password first with Unlock PDF.');
    throw new Error('Could not read this PDF. It may be damaged.');
  }
}

export const pdfBlob = (bytes: Uint8Array) => new Blob([bytes as BlobPart], { type: 'application/pdf' });

/**
 * Parse page ranges like "1-3, 5, 8-" into groups of 0-based page indexes.
 * Each comma-separated part becomes one group. Throws on invalid input.
 */
export function parseRanges(input: string, pageCount: number): number[][] {
  const groups: number[][] = [];
  for (const raw of input.split(',').map((s) => s.trim()).filter(Boolean)) {
    const m = /^(\d*)\s*(?:-\s*(\d*))?$/.exec(raw);
    if (!m || (!m[1] && !m[2])) throw new Error(`“${raw}” is not a page or range.`);
    const isRange = raw.includes('-');
    const a = m[1] ? Number(m[1]) : 1;
    const b = isRange ? (m[2] ? Number(m[2]) : pageCount) : a;
    if (a < 1 || b > pageCount || a > b) throw new Error(`“${raw}” is outside pages 1–${pageCount}.`);
    groups.push(Array.from({ length: b - a + 1 }, (_, i) => a - 1 + i));
  }
  if (!groups.length) throw new Error('Enter at least one page or range.');
  return groups;
}

export async function zipFiles(files: { name: string; data: Uint8Array }[]): Promise<Blob> {
  const { zip } = await import('fflate');
  const input = Object.fromEntries(files.map((f) => [f.name, [f.data, { level: 0 }] as [Uint8Array, { level: 0 }]]));
  const out = await new Promise<Uint8Array>((res, rej) => zip(input, (err, data) => (err ? rej(err) : res(data))));
  return new Blob([out as BlobPart], { type: 'application/zip' });
}

export const baseName = (name: string) => name.replace(/\.pdf$/i, '');
