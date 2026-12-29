// PDF step primitives (#108, part of #54): the processing behind the PDF tools, pulled out of
// their UI so PDF Flows can reuse it. The tools themselves import from here too, so a fix lands
// in both places. Takes ArrayBuffers and returns bytes; DOM-free except the canvas rendering
// compress and PDF→images already did on the main thread.
import { inspect } from './metadata';
import type { PDFDocument, PDFPage } from 'pdf-lib';
import { toolsConfig } from '../config';
import { canvasToBlob, loadPdfLib, openPdf, renderPage } from './pdf';
import { itemsToText, type TextItem } from './pdf-text';
import { drawTextVisual, hexToRgb, visualSize } from './pdf-stamp';
import { prepareText } from './pdf-fonts';
import { messages } from '../i18n';
import en from '../i18n/en/pdf';

const t = messages('pdf', en);

/** Largest canvas a render may allocate (about 25 megapixels). Above it the resolution is lowered. */
export const MAX_RENDER_PIXELS = 25_000_000;

const scaledDown = (w: number, h: number, scale: number) => {
  const over = (w * scale * (h * scale)) / MAX_RENDER_PIXELS;
  return over > 1 ? scale / Math.sqrt(over) : scale;
};

/* ---------------- Rotate ---------------- */

export function rotatePages(doc: PDFDocument, angles: number[]) {
  return import('pdf-lib').then(({ degrees }) => {
    doc.getPages().forEach((p, i) => { if (angles[i]) p.setRotation(degrees((p.getRotation().angle + angles[i]) % 360)); });
  });
}

/** Turn every page by `angle` degrees (added to the page's current rotation). */
export async function rotatePdf(data: ArrayBuffer, angle: number): Promise<Uint8Array> {
  const doc = await loadPdfLib(data);
  await rotatePages(doc, doc.getPages().map(() => angle));
  return doc.save();
}

/* ---------------- Watermark ---------------- */

export type WatermarkLayout = 'center' | 'tile';
export interface WatermarkOpts { text: string; size: number; color: string; opacity: number; angle: number; layout: WatermarkLayout; bold: boolean }

export async function stampWatermark(doc: PDFDocument, pages: PDFPage[], o: WatermarkOpts) {
  if (!o.text.trim()) return;
  const text = await prepareText(doc, o.text, { bold: o.bold });
  const tw = text.width(o.size);
  const th = o.size * 0.7; // approx. cap height
  const a = (o.angle * Math.PI) / 180;
  // Offset from the text's centre to its baseline start, rotated with the text.
  const ox = -tw / 2 * Math.cos(a) + th / 2 * Math.sin(a);
  const oy = -tw / 2 * Math.sin(a) - th / 2 * Math.cos(a);
  for (const page of pages) {
    const { w, h } = visualSize(page);
    const centres: [number, number][] = [];
    if (o.layout === 'center') centres.push([w / 2, h / 2]);
    else {
      const stepX = Math.max(tw * Math.abs(Math.cos(a)) + o.size * 2, o.size * 4);
      const stepY = Math.max(tw * Math.abs(Math.sin(a)) + o.size * 2.5, o.size * 3);
      for (let y = stepY / 2, row = 0; y < h + stepY; y += stepY, row++)
        for (let x = (row % 2 ? stepX / 2 : 0); x < w + stepX; x += stepX) centres.push([x, y]);
    }
    for (const [cx, cy] of centres) {
      await drawTextVisual(page, text, { x: cx + ox, y: cy + oy, size: o.size, color: hexToRgb(o.color), opacity: o.opacity, angle: o.angle });
    }
  }
}

export async function watermarkPdf(data: ArrayBuffer, o: WatermarkOpts): Promise<Uint8Array> {
  const doc = await loadPdfLib(data);
  await stampWatermark(doc, doc.getPages(), o);
  return doc.save();
}

/* ---------------- Page numbers ---------------- */

export type PageNumberV = 'top' | 'bottom';
export type PageNumberH = 'left' | 'center' | 'right';
/** Ready-made formats. PDF Flows saves these in recipes, so they are the same in every language: pageNumberFormat() has the text. */
export const PAGE_NUMBER_FORMATS = ['{n}', 'Page {n}', 'Page {n} of {total}', '{n} / {total}', '- {n} -'];
/** A ready-made format as the page's language writes it, `{n}` and `{total}` still in it. Any other format stays as it is. */
export const pageNumberFormat = (format: string) =>
  format === 'Page {n}' ? t('pageN', { n: '{n}' }) : format === 'Page {n} of {total}' ? t('pageNOfTotal', { n: '{n}', total: '{total}' }) : format;
export interface PageNumbersOpts { v: PageNumberV; h: PageNumberH; format: string; start: number; size: number; margin: number; skipFirst: boolean; color: string; bold: boolean }

export async function stampPageNumbers(doc: PDFDocument, pages: PDFPage[], o: PageNumbersOpts, firstIndex: number, total: number) {
  const numbered = total - (o.skipFirst ? 1 : 0);
  for (let k = 0; k < pages.length; k++) {
    const idx = firstIndex + k;
    if (o.skipFirst && idx === 0) continue;
    const n = o.start + idx - (o.skipFirst ? 1 : 0);
    const text = o.format.replaceAll('{n}', String(n)).replaceAll('{total}', String(o.start + numbered - 1));
    const prepared = await prepareText(doc, text, { bold: o.bold });
    const { w, h } = visualSize(pages[k]);
    const tw = prepared.width(o.size);
    const x = o.h === 'left' ? o.margin : o.h === 'right' ? w - o.margin - tw : (w - tw) / 2;
    const y = o.v === 'bottom' ? o.margin : h - o.margin - o.size * 0.75;
    await drawTextVisual(pages[k], prepared, { x, y, size: o.size, color: hexToRgb(o.color) });
  }
}

export async function pageNumbersPdf(data: ArrayBuffer, o: PageNumbersOpts): Promise<Uint8Array> {
  const doc = await loadPdfLib(data);
  await stampPageNumbers(doc, doc.getPages(), o, 0, doc.getPageCount());
  return doc.save();
}

/* ---------------- Compress ---------------- */

export type CompressLevel = 'lossless' | 'balanced' | 'strong' | 'extreme';
export const COMPRESS_LEVELS: { id: CompressLevel; dpi?: number; q?: number }[] = [
  { id: 'lossless' },
  { id: 'balanced', dpi: 150, q: 0.72 },
  { id: 'strong', dpi: 110, q: 0.6 },
  { id: 'extreme', dpi: 72, q: 0.5 },
];

/**
 * Compress like the Compress PDF tool. Lossless only rewrites the file (text stays selectable);
 * the other levels flatten each page to a JPEG, so vectors, forms and metadata are lost.
 * `onPage` fires before each rendered page.
 */
export async function compressPdf(data: ArrayBuffer, level: CompressLevel, gray: boolean, onPage?: (page: number, total: number) => void): Promise<Uint8Array> {
  const cfg = COMPRESS_LEVELS.find((l) => l.id === level) ?? COMPRESS_LEVELS[1];
  const src = await loadPdfLib(data);
  if (!cfg.dpi) {
    src.setProducer(toolsConfig().siteName);
    return src.save({ useObjectStreams: true });
  }
  const { PDFDocument } = await import('pdf-lib');
  const doc = await openPdf(data);
  const out = await PDFDocument.create();
  try {
    for (let i = 1; i <= doc.numPages; i++) {
      onPage?.(i, doc.numPages);
      const page = await doc.getPage(i);
      const vp = page.getViewport({ scale: 1, rotation: page.rotate });
      const canvas = await renderPage(doc, i, scaledDown(vp.width, vp.height, cfg.dpi / 72));
      if (gray) {
        const ctx = canvas.getContext('2d')!;
        ctx.globalCompositeOperation = 'saturation';
        ctx.fillStyle = '#000';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
      }
      const jpg = await out.embedJpg(await (await canvasToBlob(canvas, 'image/jpeg', cfg.q)).arrayBuffer());
      out.addPage([vp.width, vp.height]).drawImage(jpg, { x: 0, y: 0, width: vp.width, height: vp.height });
    }
    return await out.save({ useObjectStreams: true });
  } finally {
    await doc.close();
  }
}

/* ---------------- Merge ---------------- */

/** Join PDFs, in order, into one. Source metadata is dropped, as with Merge PDF. */
export async function mergePdfs(datas: ArrayBuffer[], skipped?: Skipped[]): Promise<Uint8Array> {
  if (!datas.length) throw new Error(t('nothingToMerge'));
  const { PDFDocument } = await import('pdf-lib');
  const out = await PDFDocument.create();
  for (const [index, data] of datas.entries()) {
    // With `skipped`, a PDF that can't be opened (locked, damaged) is left out and noted, as in imagesToPdf.
    try {
      const src = await loadPdfLib(data);
      (await out.copyPages(src, src.getPageIndices())).forEach((p) => out.addPage(p));
    } catch (error) {
      if (!skipped) throw error;
      skipped.push({ index, error });
    }
  }
  return out.save();
}

/* ---------------- PDF → images ---------------- */

export type ImageFormat = 'png' | 'jpg';
export interface RenderedPage { page: number; blob: Blob; width: number; height: number }

/** Render every page like the PDF to Images tool. `shouldStop` is checked before each page. */
export async function pdfToImages(data: ArrayBuffer, format: ImageFormat, dpi: number, onPage?: (page: number, total: number) => void, shouldStop?: () => boolean): Promise<RenderedPage[]> {
  await loadPdfLib(data); // friendly locked/damaged errors before rendering
  const doc = await openPdf(data);
  const results: RenderedPage[] = [];
  try {
    for (let i = 1; i <= doc.numPages; i++) {
      if (shouldStop?.()) break;
      onPage?.(i, doc.numPages);
      const vp = (await doc.getPage(i)).getViewport({ scale: 1 });
      const canvas = await renderPage(doc, i, scaledDown(vp.width, vp.height, dpi / 72));
      results.push({ page: i, blob: await canvasToBlob(canvas, format === 'png' ? 'image/png' : 'image/jpeg', 0.9), width: canvas.width, height: canvas.height });
      canvas.width = canvas.height = 0;
    }
  } finally {
    await doc.close();
  }
  return results;
}

/* ---------------- Images → PDF ---------------- */

export type PageSize = 'fit' | 'a4' | 'letter';
export type PageOrient = 'auto' | 'portrait' | 'landscape';
export interface ImagesToPdfOpts { size: PageSize; orient: PageOrient; margin: number }
const PAGE_SIZES: Record<Exclude<PageSize, 'fit'>, [number, number]> = { a4: [595.28, 841.89], letter: [612, 792] };

/** JPEG or PNG bytes pdf-lib can embed, converting other formats via canvas. */
async function toEmbeddable(file: Blob): Promise<{ bytes: ArrayBuffer; kind: 'jpg' | 'png' }> {
  if (file.type === 'image/png') return { bytes: await file.arrayBuffer(), kind: 'png' };
  if (file.type === 'image/jpeg') {
    const bytes = await file.arrayBuffer();
    // A PDF shows a JPEG as its pixels are stored. A phone photo stored on its side says so in its
    // details, which a PDF doesn't read: only such a photo is drawn again, the right way up.
    let turned = false;
    try { turned = inspect(bytes).orientation !== 1; } catch { /* not readable as a JPEG: pdf-lib says so */ }
    if (!turned) return { bytes, kind: 'jpg' };
  }
  const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
  const c = document.createElement('canvas');
  try {
    c.width = bmp.width; c.height = bmp.height;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#fff'; // paper behind a transparent image, which JPEG would turn black
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.drawImage(bmp, 0, 0);
    return { bytes: await (await canvasToBlob(c, 'image/jpeg', 0.92)).arrayBuffer(), kind: 'jpg' };
  } finally { bmp.close(); c.width = c.height = 0; }
}

/** A file that couldn't go into a joined PDF: which one (from 0), and why. */
export interface Skipped { index: number; error: unknown }

/**
 * One page per image, in order, like the Images to PDF tool. `shouldStop` is checked before each
 * image. With `skipped`, an image that can't be read is left out and noted there, and the rest
 * still become the PDF; without it, the first such image fails the whole PDF.
 */
export async function imagesToPdf(images: Blob[], o: ImagesToPdfOpts, shouldStop?: () => boolean, skipped?: Skipped[]): Promise<Uint8Array> {
  const { PDFDocument } = await import('pdf-lib');
  const doc = await PDFDocument.create();
  for (const [index, file] of images.entries()) {
    if (shouldStop?.()) break;
    let img;
    try {
      const { bytes, kind } = await toEmbeddable(file);
      img = kind === 'jpg' ? await doc.embedJpg(bytes) : await doc.embedPng(bytes);
    } catch (error) {
      if (!skipped) throw error;
      skipped.push({ index, error });
      continue;
    }
    const landscape = o.orient === 'landscape' || (o.orient === 'auto' && img.width > img.height);
    let pw: number, ph: number;
    if (o.size === 'fit') { pw = img.width + o.margin * 2; ph = img.height + o.margin * 2; }
    else { const [a, b] = PAGE_SIZES[o.size]; [pw, ph] = landscape ? [b, a] : [a, b]; }
    const k = Math.min((pw - o.margin * 2) / img.width, (ph - o.margin * 2) / img.height, o.size === 'fit' ? 1 : Infinity);
    const w = img.width * k, h = img.height * k;
    doc.addPage([pw, ph]).drawImage(img, { x: (pw - w) / 2, y: (ph - h) / 2, width: w, height: h });
  }
  return doc.save();
}

/* ---------------- PDF → text ---------------- */

/** The text of every page, like the PDF to Text tool. A scanned page gives ''. `onPage` fires before each page. */
export async function pdfToText(data: ArrayBuffer, onPage?: (page: number, total: number) => void, shouldStop?: () => boolean): Promise<string[]> {
  await loadPdfLib(data); // friendly locked/damaged errors before reading
  const doc = await openPdf(data);
  const out: string[] = [];
  try {
    for (let i = 1; i <= doc.numPages; i++) {
      if (shouldStop?.()) break;
      onPage?.(i, doc.numPages);
      const page = await doc.getPage(i);
      const tc = await page.getTextContent();
      out.push(itemsToText(tc.items.filter((x) => 'str' in x) as TextItem[]));
      page.cleanup();
    }
  } finally {
    await doc.close();
  }
  return out;
}
