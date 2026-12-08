// Draw text on PDF pages in *visual* coordinates (what the reader sees), so stamps land
// in the right place and read upright even on pages with a /Rotate of 90, 180 or 270.
import type { PDFDocument, PDFFont, PDFImage, PDFPage } from 'pdf-lib';
import { openPdf, renderPage, canvasToBlob } from './pdf';
import type { PdfText } from './pdf-fonts';

export function visualSize(page: PDFPage) {
  const { width, height } = page.getCropBox();
  const rot = ((page.getRotation().angle % 360) + 360) % 360;
  return rot % 180 ? { w: height, h: width, rot } : { w: width, h: height, rot };
}

/** Visual point (from the bottom-left of the page as displayed) to PDF user space. */
function toUser(page: PDFPage, x: number, y: number): [number, number] {
  const box = page.getCropBox();
  const { rot } = visualSize(page);
  const W = box.width, H = box.height;
  return rot === 90 ? [box.x + W - y, box.y + x]
    : rot === 180 ? [box.x + W - x, box.y + H - y]
      : rot === 270 ? [box.x + y, box.y + H - x]
        : [box.x + x, box.y + y];
}

export interface DrawOpts { x: number; y: number; size: number; font: PDFFont; color: [number, number, number]; opacity?: number; angle?: number }

/** Draw text whose baseline starts at visual point (x, y), measured from the bottom-left of the page as displayed. */
export async function drawVisual(page: PDFPage, text: string, o: DrawOpts) {
  const { rgb, degrees } = await import('pdf-lib');
  const { rot } = visualSize(page);
  const [ux, uy] = toUser(page, o.x, o.y);
  page.drawText(text, { x: ux, y: uy, size: o.size, font: o.font, color: rgb(...o.color), opacity: o.opacity ?? 1, rotate: degrees((o.angle ?? 0) + rot) });
}

/**
 * Draw prepared text (see prepareText in pdf-fonts.ts), run by run along the baseline, so a
 * line can mix fonts (e.g. Latin and Devanagari) and still sit on one rotated baseline.
 */
export async function drawTextVisual(page: PDFPage, t: PdfText, o: Omit<DrawOpts, 'font'>) {
  const a = ((o.angle ?? 0) * Math.PI) / 180;
  let dx = 0;
  for (const r of t.runs) {
    await drawVisual(page, r.text, { ...o, font: r.font, x: o.x + dx * Math.cos(a), y: o.y + dx * Math.sin(a) });
    dx += r.font.widthOfTextAtSize(r.text, o.size);
  }
}

/**
 * Draw an image whose bottom-left corner sits at visual point (x, y), w × h points as displayed.
 * Same mapping as drawVisual, so it lands upright on rotated pages too.
 */
export async function drawImageVisual(page: PDFPage, image: PDFImage, o: { x: number; y: number; w: number; h: number }) {
  const { degrees } = await import('pdf-lib');
  const [ux, uy] = toUser(page, o.x, o.y);
  page.drawImage(image, { x: ux, y: uy, width: o.w, height: o.h, rotate: degrees(visualSize(page).rot) });
}

export const hexToRgb = (hex: string): [number, number, number] => {
  const n = parseInt(hex.replace('#', ''), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
};

/**
 * Preview: copy one page of the source into a fresh document, let `apply` stamp it,
 * then render it to an image URL.
 */
export async function previewPage(src: PDFDocument, pageIndex: number, apply: (doc: PDFDocument, pages: PDFPage[]) => Promise<void>, width = 360): Promise<string> {
  const { PDFDocument } = await import('pdf-lib');
  const out = await PDFDocument.create();
  const [p] = await out.copyPages(src, [pageIndex]);
  out.addPage(p);
  await apply(out, [p]);
  const bytes = await out.save();
  const doc = await openPdf(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer);
  const page = await doc.getPage(1);
  const vp = page.getViewport({ scale: 1 });
  const canvas = await renderPage(doc, 1, (width * 2) / vp.width);
  await doc.close();
  return URL.createObjectURL(await canvasToBlob(canvas, 'image/png'));
}
