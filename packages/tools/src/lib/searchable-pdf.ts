// Make PDF Searchable (TOOL-109): each scanned page is rendered, read by the OCR engine, and the
// words are written back onto the same page as invisible text at the places they appear, so
// the PDF can be searched, selected and copied while it looks exactly the same.
import { PDFNumber, PDFOperator, PDFOperatorNames, TextRenderingMode, degrees, popGraphicsState, pushGraphicsState, setTextRenderingMode, type PDFDocument, type PDFPage } from 'pdf-lib';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { prepareText, UnsupportedCharsError } from './pdf-fonts';
import { OCR_MAX_PIXELS, toLines, type OcrEngine, type Word } from './ocr';

/** Rendering resolution for OCR: 300 DPI, the usual scanning resolution. */
const DPI = 300;

/** True when a page already has real text (more than a few characters). */
export async function pageHasText(doc: PDFDocumentProxy, n: number): Promise<boolean> {
  const page = await doc.getPage(n);
  const tc = await page.getTextContent();
  const chars = tc.items.reduce((s, it) => s + ('str' in it ? it.str.replace(/\s/g, '').length : 0), 0);
  page.cleanup();
  return chars > 8;
}

/** Renders page `n` (1-based) at 300 dpi (less if huge) and reads its words with the engine. */
export async function readPage(src: PDFDocumentProxy, n: number, engine: OcrEngine, onProgress?: (p: number) => void) {
  const page = await src.getPage(n);
  const base = page.getViewport({ scale: 1 });
  let scale = DPI / 72;
  if (base.width * base.height * scale * scale > OCR_MAX_PIXELS) scale = Math.sqrt(OCR_MAX_PIXELS / (base.width * base.height));
  const viewport = page.getViewport({ scale });
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(viewport.width);
  canvas.height = Math.ceil(viewport.height);
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  await page.render({ canvas, viewport }).promise;
  const bmp = await createImageBitmap(canvas);
  canvas.width = canvas.height = 0;
  page.cleanup();
  try {
    return { words: await engine.read(bmp, onProgress), toPdf: (x: number, y: number) => viewport.convertToPdfPoint(x, y) as [number, number] };
  } finally { bmp.close(); }
}

/** OCRs page `n` (1-based) of `src` and writes its words as invisible text onto `out`'s page. */
export async function ocrPage(src: PDFDocumentProxy, n: number, out: PDFDocument, engine: OcrEngine, onProgress?: (p: number) => void): Promise<number> {
  const { words, toPdf } = await readPage(src, n, engine, onProgress);
  await writeWords(out, out.getPage(n - 1), words, toPdf);
  return words.length;
}

/**
 * Writes words (in rendered pixels) as invisible text; `toPdf` maps pixels to PDF space.
 * Words of one line share a baseline and size, so text extractors read them as one line.
 */
async function writeWords(doc: PDFDocument, page: PDFPage, words: Word[], toPdf: (x: number, y: number) => [number, number]) {
  if (!words.length) return;
  // Invisible text (render mode 3) for everything that follows on this page, then restored.
  page.pushOperators(pushGraphicsState(), setTextRenderingMode(TextRenderingMode.Invisible));
  for (const line of toLines(words)) {
    const sorted = line.words.map((w) => w.bottom).sort((a, b) => a - b);
    const base = sorted[Math.floor(sorted.length / 2)];
    const heights = line.words.map((w) => w.bottom - w.top).sort((a, b) => a - b);
    const px = heights[Math.floor(heights.length / 2)];
    for (const w of line.words) {
      // The word's baseline in PDF space, from its left and right ends: this also gets the
      // direction right on pages turned 90° or 180°.
      const [x0, y0] = toPdf(w.left, base);
      const [x1, y1] = toPdf(w.right, base);
      const [xt, yt] = toPdf(w.left, base - px);
      const width = Math.hypot(x1 - x0, y1 - y0);
      const height = Math.hypot(xt - x0, yt - y0);
      if (width < 0.5 || height < 0.5) continue;
      let text;
      try { text = await prepareText(doc, w.text); } catch (e) { if (e instanceof UnsupportedCharsError) continue; throw e; }
      const size = height * 0.9;
      const natural = text.width(size);
      if (!natural) continue;
      // Stretch the word to its box, so selecting it highlights the word on the page.
      const k = width / natural;
      page.pushOperators(PDFOperator.of(PDFOperatorNames.SetTextHorizontalScaling, [PDFNumber.of(k * 100)]));
      const angle = Math.atan2(y1 - y0, x1 - x0);
      let dx = 0;
      for (const run of text.runs) {
        page.drawText(run.text, { x: x0 + dx * Math.cos(angle), y: y0 + dx * Math.sin(angle), size, font: run.font, rotate: degrees((angle * 180) / Math.PI) });
        dx += run.font.widthOfTextAtSize(run.text, size) * k;
      }
    }
  }
  page.pushOperators(PDFOperator.of(PDFOperatorNames.SetTextHorizontalScaling, [PDFNumber.of(100)]), popGraphicsState());
}
