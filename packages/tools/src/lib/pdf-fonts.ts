// Fonts for text that PDF tools draw (watermarks, page numbers, signatures, form fields).
//
// Plain Latin text uses the built-in Helvetica: nothing to download, smallest output.
// Anything else (Devanagari, Arabic, CJK, Cyrillic, Greek, accented Latin outside
// Windows-1252, ...) falls back to Noto Sans, split into small per-script chunks built by
// scripts/build-pdf-fonts.mjs. Only the chunks a piece of text needs are downloaded (and
// the service worker keeps them for offline use), and only the glyphs used are embedded.
import type { PDFDocument, PDFFont, PDFRef, PDFTextField } from 'pdf-lib';
import { assetUrl } from '../config';

export interface Run { text: string; font: PDFFont; rtl: boolean }
/** Text split into runs that each use one font, in visual (left-to-right drawing) order. */
export interface PdfText { runs: Run[]; width: (size: number) => number }

type Weight = 400 | 700;
type Chunk = { f: string; r: (number | [number, number])[] };

/** Code point → chunk index, by binary search over the manifest's non-overlapping ranges. */
class Lookup {
  constructor(readonly chunks: Chunk[], private starts: number[], private ends: number[], private idx: number[]) {}
  static from(chunks: Chunk[]) {
    const rows: [number, number, number][] = [];
    chunks.forEach((c, i) => c.r.forEach((r) => rows.push(typeof r === 'number' ? [r, r, i] : [r[0], r[1], i])));
    rows.sort((a, b) => a[0] - b[0]);
    return new Lookup(chunks, rows.map((r) => r[0]), rows.map((r) => r[1]), rows.map((r) => r[2]));
  }
  find(cp: number): number {
    let lo = 0, hi = this.starts.length - 1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (cp < this.starts[mid]) hi = mid - 1;
      else if (cp > this.ends[mid]) lo = mid + 1;
      else return this.idx[mid];
    }
    return -1;
  }
}

const base = () => assetUrl('vendor/fonts/');
const lookups = new Map<Weight, Promise<Lookup>>();
const bytes = new Map<string, Promise<ArrayBuffer>>();
const embedded = new WeakMap<PDFDocument, Map<string, Promise<PDFFont>>>();
let fontkit: Promise<unknown> | undefined;

function getLookup(w: Weight) {
  if (!lookups.has(w)) {
    const p = fetch(`${base()}manifest-${w}.json`).then((r) => {
      if (!r.ok) throw new Error('Could not load the fonts for this text. Check your connection and try again.');
      return r.json();
    }).then(Lookup.from);
    p.catch(() => lookups.delete(w));
    lookups.set(w, p);
  }
  return lookups.get(w)!;
}

function getBytes(file: string) {
  if (!bytes.has(file)) {
    const p = fetch(base() + file).then((r) => {
      if (!r.ok) throw new Error('Could not load the fonts for this text. Check your connection and try again.');
      return r.arrayBuffer();
    });
    p.catch(() => bytes.delete(file));
    bytes.set(file, p);
  }
  return bytes.get(file)!;
}

function loadFontkit() {
  // @pdf-lib/fontkit's Indic/Arabic shapers expect a global regeneratorRuntime.
  fontkit ??= (async () => {
    const rr = (await import('regenerator-runtime')).default;
    (globalThis as { regeneratorRuntime?: unknown }).regeneratorRuntime ??= rr;
    return (await import('@pdf-lib/fontkit')).default;
  })();
  return fontkit;
}

/** Embed (once per document) a font: 'helv' / 'helv-bold' or a chunk file name. */
function embed(doc: PDFDocument, key: string): Promise<PDFFont> {
  let map = embedded.get(doc);
  if (!map) embedded.set(doc, (map = new Map()));
  if (!map.has(key)) {
    map.set(key, (async () => {
      const { StandardFonts } = await import('pdf-lib');
      if (key === 'helv') return doc.embedFont(StandardFonts.Helvetica);
      if (key === 'helv-bold') return doc.embedFont(StandardFonts.HelveticaBold);
      doc.registerFontkit((await loadFontkit()) as Parameters<PDFDocument['registerFontkit']>[0]);
      return doc.embedFont(await getBytes(key), { subset: true });
    })());
  }
  return map.get(key)!;
}

function encodes(font: PDFFont, text: string) {
  try { font.encodeText(text); return true; } catch { return false; }
}

// Marks and joiners stay with the character before them, so shaping sees whole clusters.
const ATTACH = /^(\p{M}|[​-‏⁠︀-️])$/u;
const NEUTRAL = /^[\s\p{P}\p{S}\p{N}]*$/u;
const isRtlChunk = (f: string) => /arabic|hebrew/.test(f);

/** Characters no font here can draw (emoji, rare scripts). */
export class UnsupportedCharsError extends Error {
  constructor(readonly chars: string[]) {
    super(`These characters can't be drawn in a PDF: ${chars.join(' ')} (emoji and some rare scripts aren't supported). Remove them and try again.`);
  }
}

/**
 * Prepare one line of text for drawing. Throws UnsupportedCharsError for characters no
 * font covers. Mixed right-to-left / left-to-right text is ordered with a simple bidi pass
 * (runs, not full Unicode bidi), which handles the usual cases.
 */
export async function prepareText(doc: PDFDocument, text: string, opts: { bold?: boolean } = {}): Promise<PdfText> {
  const helv = await embed(doc, opts.bold ? 'helv-bold' : 'helv');
  if (encodes(helv, text)) return withWidth([{ text, font: helv, rtl: false }]);

  const lookup = await getLookup(opts.bold ? 700 : 400);
  const parts: { text: string; chunk: number }[] = [];
  const missing = new Set<string>();
  for (const ch of text) {
    const last = parts[parts.length - 1];
    if (last && ATTACH.test(ch)) { last.text += ch; continue; }
    const chunk = lookup.find(ch.codePointAt(0)!);
    if (chunk < 0) { if (!ATTACH.test(ch)) missing.add(ch); continue; }
    if (last && last.chunk === chunk) last.text += ch;
    else parts.push({ text: ch, chunk });
  }
  if (missing.size) throw new UnsupportedCharsError([...missing]);

  const runs = await Promise.all(parts.map(async (p) => {
    const f = lookup.chunks[p.chunk].f;
    return { text: p.text, font: await embed(doc, f), rtl: isRtlChunk(f), neutral: NEUTRAL.test(p.text) };
  }));
  return withWidth(bidiOrder(runs));
}

function withWidth(runs: Run[]): PdfText {
  return { runs, width: (size) => runs.reduce((w, r) => w + r.font.widthOfTextAtSize(r.text, size), 0) };
}

/** Order runs for drawing left to right. Each RTL run's glyphs are already reversed by fontkit. */
function bidiOrder(runs: (Run & { neutral: boolean })[]): Run[] {
  const strong = runs.find((r) => !r.neutral);
  const baseRtl = strong?.rtl ?? false;
  // Neutral runs (spaces, digits, punctuation) take their neighbours' direction when both agree.
  const dir = runs.map((r) => (r.neutral ? null : r.rtl));
  for (let i = 0; i < runs.length; i++) {
    if (dir[i] !== null) continue;
    let j = i; while (j < runs.length && dir[j] === null) j++;
    const before = i > 0 ? dir[i - 1] : baseRtl;
    const after = j < runs.length ? dir[j] : baseRtl;
    const d = before === after ? before! : baseRtl;
    for (let k = i; k < j; k++) dir[k] = d;
  }
  // Group same-direction runs; RTL groups are drawn in reverse, and an RTL line reverses the groups.
  const groups: { rtl: boolean; runs: Run[] }[] = [];
  runs.forEach((r, i) => {
    const run = { text: r.text, font: r.font, rtl: r.rtl };
    const g = groups[groups.length - 1];
    if (g && g.rtl === dir[i]) g.runs.push(run);
    else groups.push({ rtl: dir[i]!, runs: [run] });
  });
  const ordered = groups.map((g) => (g.rtl ? [...g.runs].reverse() : g.runs));
  return (baseRtl ? ordered.reverse() : ordered).flat();
}

/** True when Helvetica (the default for form fields) can show this text. */
export async function isPlainLatin(doc: PDFDocument, text: string) {
  return encodes(await embed(doc, 'helv'), text);
}

/**
 * Fill a text field with text Helvetica can't show. pdf-lib draws field appearances with
 * a single font, but one value can need several Noto chunks (a four-character Chinese name
 * can span four), so the appearance is drawn here, run by run, with every font it needs.
 * The value itself is stored as usual. Widget rotation (/MK /R) is not handled.
 */
export async function setUnicodeFieldText(doc: PDFDocument, field: PDFTextField, value: string) {
  const lib = await import('pdf-lib');
  field.setText(value);
  const multiline = field.isMultiline();
  const lines = multiline ? value.split(/\r?\n/) : [value.replace(/[\r\n]+/g, ' ')];
  const prepared = await Promise.all(lines.map((l) => prepareText(doc, l)));
  const daSize = Number(/([\d.]+)\s+Tf/.exec(field.acroField.getDefaultAppearance() ?? '')?.[1] ?? 0);
  const ctx = doc.context;

  for (const widget of field.acroField.getWidgets()) {
    const { width, height } = widget.getRectangle();
    const pad = 2;
    // Field's own size, else auto: fit the height, then shrink until the widest line fits.
    let size = daSize || (multiline ? 10 : Math.min(12, (height - 2 * pad) * 0.7));
    const widest = Math.max(...prepared.map((p) => p.width(size)));
    if (widest > width - 2 * pad) size = Math.max(4, (size * (width - 2 * pad)) / widest);
    const lineH = size * 1.2;
    // Own resource keys: chunks of one family share a font name.
    const keys = new Map<PDFFont, string>();
    const fonts: Record<string, PDFRef> = {};
    const ops = [lib.beginMarkedContent('Tx'), lib.pushGraphicsState(), lib.rectangle(1, 1, width - 2, height - 2), lib.clip(), lib.endPath(), lib.setFillingRgbColor(0, 0, 0)];
    prepared.forEach((p, i) => {
      const y = multiline ? height - pad - size - i * lineH : (height - size) / 2 + size * 0.22;
      let x = pad;
      for (const r of p.runs) {
        if (!keys.has(r.font)) { keys.set(r.font, `F${keys.size}`); fonts[keys.get(r.font)!] = r.font.ref; }
        ops.push(lib.beginText(), lib.setFontAndSize(keys.get(r.font)!, size), lib.moveText(x, y), lib.showText(r.font.encodeText(r.text)), lib.endText());
        x += r.font.widthOfTextAtSize(r.text, size);
      }
    });
    ops.push(lib.popGraphicsState(), lib.endMarkedContent());
    const stream = ctx.formXObject(ops, { Resources: { Font: fonts }, BBox: ctx.obj([0, 0, width, height]), Matrix: ctx.obj([1, 0, 0, 1, 0, 0]) });
    widget.setNormalAppearance(ctx.register(stream));
  }
  // So form.updateFieldAppearances / flatten keep this appearance instead of redrawing it in Helvetica.
  (field as unknown as { markAsClean(): void }).markAsClean();
}
