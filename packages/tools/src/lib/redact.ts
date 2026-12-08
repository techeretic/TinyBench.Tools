// PDF redaction: pages with boxes are re-rendered as images with the boxes burned in,
// so whatever was under them (text, vectors, images) is not in the output at all.
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { canvasToBlob, loadPdfLib, renderPage } from './pdf';

/** A box in page fractions (0..1) of the page as displayed (its /Rotate applied). */
export interface Box { id: number; x: number; y: number; w: number; h: number }

let nextId = 1;
export const boxId = () => nextId++;

/**
 * Boxes around every case-insensitive match of `query` on a page. Matches are found
 * within each text run, and placed by the share of characters before them, which is
 * close for most fonts; a little padding covers the difference.
 */
export async function findMatches(doc: PDFDocumentProxy, pageNo: number, query: string): Promise<Box[]> {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  const page = await doc.getPage(pageNo);
  const vp = page.getViewport({ scale: 1 });
  const content = await page.getTextContent();
  const out: Box[] = [];
  for (const it of content.items) {
    if (!('str' in it) || !it.str) continue;
    const s = it.str.toLowerCase();
    const [a, b, , , e, f] = it.transform as number[];
    const size = Math.hypot(a, b) || it.height || 10;
    const ang = Math.atan2(b, a);
    for (let i = s.indexOf(q); i >= 0; i = s.indexOf(q, i + q.length)) {
      const x0 = (it.width * i) / s.length, x1 = (it.width * (i + q.length)) / s.length;
      // The run's own text space: baseline at y=0, descent below, ascent above.
      const corners = [[x0, -0.25 * size], [x1, -0.25 * size], [x1, 0.95 * size], [x0, 0.95 * size]].map(([u, v]) => {
        const px = e + u * Math.cos(ang) - v * Math.sin(ang);
        const py = f + u * Math.sin(ang) + v * Math.cos(ang);
        return vp.convertToViewportPoint(px, py) as [number, number];
      });
      const xs = corners.map((c) => c[0]), ys = corners.map((c) => c[1]);
      const pad = 1.5;
      const left = Math.max(0, Math.min(...xs) - pad), top = Math.max(0, Math.min(...ys) - pad);
      const right = Math.min(vp.width, Math.max(...xs) + pad), bottom = Math.min(vp.height, Math.max(...ys) + pad);
      out.push({ id: boxId(), x: left / vp.width, y: top / vp.height, w: (right - left) / vp.width, h: (bottom - top) / vp.height });
    }
  }
  page.cleanup();
  return out;
}

/** Text of a page, for checking what a redaction removed. */
export async function pageText(doc: PDFDocumentProxy, pageNo: number, lines = false): Promise<string> {
  const page = await doc.getPage(pageNo);
  const c = await page.getTextContent();
  page.cleanup();
  if (!lines) return c.items.map((it) => ('str' in it ? it.str : '')).join(' ');
  // With line breaks where the PDF has them, so separate lines don't read as one.
  return c.items.map((it) => ('str' in it ? it.str + (it.hasEOL ? '\n' : ' ') : '')).join('').replace(/ +\n/g, '\n');
}

/**
 * Build the redacted PDF. Pages without boxes are copied unchanged; pages with boxes
 * become a single image at `dpi`. Document metadata is not carried over.
 */
export async function redact(data: ArrayBuffer, doc: PDFDocumentProxy, boxes: Map<number, Box[]>, dpi: number, onPage?: (done: number, total: number) => void): Promise<Uint8Array> {
  const { PDFDocument } = await import('pdf-lib');
  const src = await loadPdfLib(data);
  const out = await PDFDocument.create({ updateMetadata: false });
  const n = doc.numPages;
  const scale = dpi / 72;
  for (let p = 1; p <= n; p++) {
    const list = boxes.get(p) ?? [];
    if (!list.length) {
      const [copy] = await out.copyPages(src, [p - 1]);
      out.addPage(copy);
    } else {
      const canvas = await renderPage(doc, p, scale);
      const g = canvas.getContext('2d')!;
      g.fillStyle = '#000000';
      for (const b of list) {
        // Snap outward to whole pixels so no anti-aliased edge leaves a trace.
        const x0 = Math.floor(b.x * canvas.width), y0 = Math.floor(b.y * canvas.height);
        const x1 = Math.ceil((b.x + b.w) * canvas.width), y1 = Math.ceil((b.y + b.h) * canvas.height);
        g.fillRect(x0, y0, x1 - x0, y1 - y0);
      }
      const jpg = await out.embedJpg(new Uint8Array(await (await canvasToBlob(canvas, 'image/jpeg', 0.9)).arrayBuffer()));
      const w = canvas.width / scale, h = canvas.height / scale;
      out.addPage([w, h]).drawImage(jpg, { x: 0, y: 0, width: w, height: h });
      canvas.width = canvas.height = 0;
    }
    onPage?.(p, n);
  }
  return out.save();
}
