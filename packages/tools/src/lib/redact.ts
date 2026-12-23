// PDF redaction: pages with boxes are re-rendered as images with the boxes burned in,
// so whatever was under them (text, vectors, images) is not in the output at all.
import type { PDFDocumentProxy, PDFPageProxy } from 'pdfjs-dist';
import { canvasToBlob, loadPdfLib, loadPdfjs, renderPage } from './pdf';

/** A box in page fractions (0..1) of the page as displayed (its /Rotate applied). */
export interface Box { id: number; x: number; y: number; w: number; h: number }

let nextId = 1;
export const boxId = () => nextId++;

type Matrix = number[];
type Point = [number, number];
/** A drawn letter: its text, and where its advance starts and ends on the baseline, in page space. */
interface Letter { text: string; from: Point; to: Point }

const times = (m: Matrix, n: Matrix): Matrix => [
  m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1],
  m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3],
  m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5],
];
const at = (m: Matrix, x: number, y: number): Point => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
/** For comparing text: compatibility forms (ligatures) opened up, no spaces, lower case. */
const plain = (s: string) => s.normalize('NFKC').replace(/\s+/g, '').toLowerCase();

/**
 * Every letter on a page with its real position. The text layer only gives the width of a whole
 * run, so this follows the page's own drawing instructions, the way pdf.js draws them.
 */
async function letters(page: PDFPageProxy): Promise<Letter[]> {
  const { OPS } = await loadPdfjs();
  const { fnArray, argsArray } = await page.getOperatorList();
  const fresh = { ctm: [1, 0, 0, 1, 0, 0] as Matrix, tm: [1, 0, 0, 1, 0, 0] as Matrix, x: 0, y: 0, lineX: 0, lineY: 0, size: 0, dir: 1, unit: 0.001, usable: false, char: 0, word: 0, h: 1, leading: 0, rise: 0 };
  let s = { ...fresh };
  const stack: (typeof fresh)[] = [];
  const out: Letter[] = [];
  const font = (name: string, size: number) => {
    let f: { vertical?: boolean; fontMatrix?: number[] } | null = null;
    try { f = page.commonObjs.get(name); } catch { /* not there: its letters are left out */ }
    s.usable = !!f && !f.vertical;
    s.unit = f?.fontMatrix?.[0] || 0.001;
    s.size = Math.abs(size); s.dir = size < 0 ? -1 : 1;
  };
  const move = (x: number, y: number) => { s.x = s.lineX += x; s.y = s.lineY += y; };
  fnArray.forEach((fn, i) => {
    const a = argsArray[i];
    switch (fn) {
      case OPS.save: stack.push({ ...s }); break;
      case OPS.restore: s = stack.pop() ?? s; break;
      case OPS.transform: s.ctm = times(s.ctm, Array.from(a as number[])); break;
      case OPS.paintFormXObjectBegin: stack.push({ ...s }); if (a?.[0]) s.ctm = times(s.ctm, Array.from(a[0] as number[])); break;
      case OPS.paintFormXObjectEnd: s = stack.pop() ?? s; break;
      case OPS.beginText: s.tm = fresh.tm; s.x = s.y = s.lineX = s.lineY = 0; break;
      case OPS.setCharSpacing: s.char = a[0]; break;
      case OPS.setWordSpacing: s.word = a[0]; break;
      case OPS.setHScale: s.h = a[0] / 100; break;
      case OPS.setLeading: s.leading = -a[0]; break;
      case OPS.setTextRise: s.rise = a[0]; break;
      case OPS.setFont: font(a[0], a[1]); break;
      case OPS.setGState: for (const [k, v] of a[0] as [string, [string, number]][]) if (k === 'Font') font(v[0], v[1]); break;
      case OPS.setTextMatrix: s.tm = Array.from(a[0] as number[]); s.x = s.y = s.lineX = s.lineY = 0; break;
      case OPS.moveText: move(a[0], a[1]); break;
      case OPS.setLeadingMoveText: s.leading = a[1]; move(a[0], a[1]); break;
      case OPS.nextLine: move(0, s.leading); break;
      case OPS.showText: {
        const m = times(s.ctm, s.tm), h = s.h * s.dir;
        let x = 0;
        for (const g of a[0] as (number | { unicode: string; width: number; isSpace: boolean } | null)[]) {
          if (g === null) continue;
          if (typeof g === 'number') { x -= (g * s.size) / 1000; continue; }
          const end = x + g.width * s.unit * s.size;
          if (s.usable) out.push({ text: plain(g.unicode), from: at(m, s.x + x * h, s.y + s.rise), to: at(m, s.x + end * h, s.y + s.rise) });
          x = end + ((g.isSpace ? s.word : 0) + s.char) * s.dir;
        }
        s.x += x * h;
        break;
      }
    }
  });
  return out;
}

/**
 * Boxes around every case-insensitive match of `query` on a page. Matches are found within each
 * text run and placed by the real position of their letters. Where those can't be told (vertical
 * text, or drawn in another order than it reads), the box covers the whole run: too much is safe,
 * too little isn't.
 */
export async function findMatches(doc: PDFDocumentProxy, pageNo: number, query: string): Promise<Box[]> {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  const page = await doc.getPage(pageNo);
  const vp = page.getViewport({ scale: 1 });
  const content = await page.getTextContent();
  const out: Box[] = [];
  let all: Letter[] | null = null;
  for (const it of content.items) {
    if (!('str' in it) || !it.str) continue;
    const s = it.str.toLowerCase();
    let count = 0;
    for (let i = s.indexOf(q); i >= 0; i = s.indexOf(q, i + q.length)) count++;
    if (!count) continue;
    all ??= await letters(page);
    const [a, b, , , e, f] = it.transform as number[];
    const size = Math.hypot(a, b) || it.height || 10;
    const ang = Math.atan2(b, a), cos = Math.cos(ang), sin = Math.sin(ang);
    /** Along the run and across it, from its start. */
    const along = ([x, y]: Point): Point => [(x - e) * cos + (y - f) * sin, (y - f) * cos - (x - e) * sin];
    const run = all.flatMap((l) => {
      const [x0, y0] = along(l.from), [x1, y1] = along(l.to);
      return Math.abs(y0) < size * 0.5 && Math.abs(y1) < size * 0.5 && x0 > -size * 0.1 && x1 < it.width + size * 0.1 ? [{ text: l.text, x0, x1 }] : [];
    });
    // Which letter each character of the run's text belongs to.
    const owner: number[] = [];
    run.forEach((l, k) => { for (let n = 0; n < l.text.length; n++) owner.push(k); });
    const text = run.map((l) => l.text).join(''), want = plain(q);
    const spans: [number, number][] = [];
    for (let i = text.indexOf(want); want && i >= 0; i = text.indexOf(want, i + want.length)) {
      const ls = run.slice(owner[i], owner[i + want.length - 1] + 1);
      const span: [number, number] = [Math.min(...ls.map((l) => Math.min(l.x0, l.x1))), Math.max(...ls.map((l) => Math.max(l.x0, l.x1)))];
      // Text drawn twice in the same place (a way to make it bold) is one match.
      if (!spans.some((o) => Math.abs(o[0] - span[0]) < 0.5 && Math.abs(o[1] - span[1]) < 0.5)) spans.push(span);
    }
    if (spans.length < count || text.length < plain(s).length) spans.splice(0, spans.length, [0, it.width]);
    for (const [x0, x1] of spans) {
      // The run's own text space: baseline at y=0, descent below, ascent above.
      const corners = [[x0, -0.25 * size], [x1, -0.25 * size], [x1, 0.95 * size], [x0, 0.95 * size]].map(([u, v]) =>
        vp.convertToViewportPoint(e + u * cos - v * sin, f + u * sin + v * cos) as Point);
      const xs = corners.map((c) => c[0]), ys = corners.map((c) => c[1]);
      const pad = Math.max(1.5, size * 0.06); // slanted letters lean out of their own width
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
