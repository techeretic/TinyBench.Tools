// Layout of OCR results (TOOL-109): words → lines → text, paragraphs and tables. No browser APIs.

import { countWords } from './words';

export interface Word { text: string; confidence: number; left: number; top: number; right: number; bottom: number; lineStart: boolean; lineEnd: boolean }
export interface Line { words: Word[]; left: number; top: number; right: number; bottom: number }

/** One OCR engine with one language loaded. Reuse it for many images; destroy() when done. */
export function toLines(words: Word[]): Line[] {
  const lines: Line[] = [];
  let cur: Word[] = [];
  const flush = () => { if (cur.length) lines.push(lineOf(cur)); cur = []; };
  for (const w of words) {
    if (w.lineStart) flush();
    cur.push(w);
    if (w.lineEnd) flush();
  }
  flush();
  return lines;
}

const median = (a: number[]) => { if (!a.length) return 0; const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };

const lineOf = (words: Word[]): Line => ({ words, left: Math.min(...words.map((w) => w.left)), top: Math.min(...words.map((w) => w.top)), right: Math.max(...words.map((w) => w.right)), bottom: Math.max(...words.map((w) => w.bottom)) });

/** The usual distance from one line to the next, and the gap that separates table columns. */
function metrics(lines: Line[]) {
  const height = median(lines.map((l) => l.bottom - l.top)) || 10;
  const pitches = lines.slice(1).map((l, i) => l.top - lines[i].top).filter((p) => p > height * 0.5);
  const spaces = lines.flatMap((l) => l.words.slice(1).map((w, i) => w.left - l.words[i].right)).filter((s) => s > 0);
  return { height, pitch: median(pitches) || height * 1.5, gap: Math.max(height * 1.2, median(spaces) * 3) };
}

/**
 * Rows across the page: lines the engine read as separate blocks (table columns) but that
 * sit at the same height are joined left to right. Used to find tables, not for running text,
 * so two-column articles still read column by column.
 */
function rows(lines: Line[]): { line: Line; parts: Line[] }[] {
  const out: { line: Line; parts: Line[] }[] = [];
  for (const l of [...lines].sort((a, b) => a.top - b.top)) {
    const h = l.bottom - l.top;
    const row = out.find((r) => {
      const overlap = Math.min(r.line.bottom, l.bottom) - Math.max(r.line.top, l.top);
      return overlap > 0.5 * Math.min(h, r.line.bottom - r.line.top) && r.parts.every((p) => p.right < l.left || p.left > l.right);
    });
    if (row) { row.parts.push(l); row.line = lineOf([...row.line.words, ...l.words].sort((a, b) => a.left - b.left)); }
    else out.push({ line: l, parts: [l] });
  }
  return out.sort((a, b) => a.line.top - b.line.top);
}

const HAN_KANA = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u;
/** Chinese and Japanese characters and the punctuation written with them. */
const CJK = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\u3000-\u303f\uff00-\uffef“”‘’…—·]/u;
const HANGUL_END = /\p{Script=Hangul}$/u, HANGUL_START = /^\p{Script=Hangul}/u;

/**
 * The gap from which two pieces of Korean on a line are two words, in line heights. The engine takes
 * many syllables for words. Real spaces are clearly wider, but how wide depends on the font, so the
 * line's gaps are split where the two groups are the most even.
 */
function koreanSpace(line: Word[], height: number): number {
  const gaps = line.slice(1).flatMap((w, i) => (HANGUL_START.test(w.text) ? [Math.max(0, (w.left - line[i].right) / height)] : [])).sort((a, b) => a - b);
  const mean = (a: number[]) => a.reduce((n, x) => n + x, 0) / a.length;
  const spread = (a: number[]) => { const m = mean(a); return a.reduce((n, x) => n + (x - m) ** 2, 0); };
  let best = 0.26, least = Infinity;
  for (let i = 1; i < gaps.length; i++) {
    const low = gaps.slice(0, i), high = gaps.slice(i), all = spread(low) + spread(high);
    // Two groups only when they are apart: otherwise the line has one kind of gap, and a usual width decides.
    if (all < least && mean(high) - mean(low) > 0.15 && mean(high) > 0.22) { least = all; best = (low[i - 1] + high[0]) / 2; }
  }
  return Math.min(best, 0.4);
}

/** Words of a line as text. The engine splits Chinese, Japanese and Korean into pieces: those go back together. */
export function joinWords(words: Word[], line = words): string {
  const height = Math.max(...line.map((w) => w.bottom)) - Math.min(...line.map((w) => w.top)) || 1;
  let space: number | undefined;
  return words.reduce((out, w, i) => {
    if (!i) return w.text;
    const before = words[i - 1], a = before.text.at(-1)!, b = w.text[0];
    const cjk = CJK.test(a) && CJK.test(b) && HAN_KANA.test(before.text + w.text + (words[i - 2]?.text ?? '') + (words[i + 1]?.text ?? ''));
    const korean = !cjk && HANGUL_END.test(before.text) && HANGUL_START.test(w.text) && (w.left - before.right) / height < (space ??= koreanSpace(line, height));
    return out + (cjk || korean ? '' : ' ') + w.text;
  }, '');
}

/** A row's cells, split where the space between words is a column gap. */
function cells(line: Line, gap: number): string[] {
  const out: string[] = [];
  let cell: Word[] = [];
  line.words.forEach((w, i) => {
    if (i && w.left - line.words[i - 1].right > gap) { out.push(joinWords(cell, line.words)); cell = []; }
    cell.push(w);
  });
  out.push(joinWords(cell, line.words));
  return out;
}

export interface Table { rows: string[][]; lines: Set<Line>; top: number }

/**
 * A table, when the text looks like one: at least two rows that split into the same number
 * (2+) of cells at wide gaps. Returns the longest such run of rows, or null.
 */
export function findTable(lines: Line[]): Table | null {
  if (lines.length < 2) return null;
  const { gap } = metrics(lines);
  type R = { cells: string[]; parts: Line[]; top: number };
  let best: R[] = [], run: R[] = [];
  for (const r of rows(lines)) {
    const c = cells(r.line, gap);
    const item = { cells: c, parts: r.parts, top: r.line.top };
    if (c.length >= 2 && (!run.length || c.length === run[0].cells.length)) run.push(item);
    else { if (run.length > best.length) best = run; run = c.length >= 2 ? [item] : []; }
  }
  if (run.length > best.length) best = run;
  if (best.length < 2) return null;
  // Table cells are short; two columns of running text (an article) are not a table.
  const cellsAll = best.flatMap((r) => r.cells);
  if (cellsAll.reduce((n, c) => n + countWords(c), 0) / cellsAll.length > 4) return null;
  return { rows: best.map((r) => r.cells), lines: new Set(best.flatMap((r) => r.parts)), top: best[0].top };
}

/** Running text: one line per line, a blank line where the gap to the next line is bigger. */
function plain(lines: Line[]): string {
  const { pitch } = metrics(lines);
  let out = '';
  lines.forEach((l, i) => {
    if (i) out += l.top - lines[i - 1].top > pitch * 1.6 || l.top < lines[i - 1].top ? '\n\n' : '\n';
    out += joinWords(l.words);
  });
  return out.trim();
}

/** Text with a table (if any) written in place as `cell(sep)cell` rows. */
function withTable(lines: Line[], table: (t: Table) => string): string {
  const t = findTable(lines);
  if (!t) return plain(lines) + '\n';
  const rest = lines.filter((l) => !t.lines.has(l));
  const before = rest.filter((l) => l.top < t.top), after = rest.filter((l) => l.top >= t.top);
  return [plain(before), table(t), plain(after)].filter(Boolean).join('\n\n') + '\n';
}

/** Plain text: lines and paragraphs kept, table rows with tab-separated cells. */
export const toText = (lines: Line[]) => withTable(lines, (t) => t.rows.map((r) => r.join('\t')).join('\n'));

export const toCsv = (rows: string[][]) => rows.map((r) => r.map((c) => (/[",\n]/.test(c) ? `"${c.replace(/"/g, '""')}"` : c)).join(',')).join('\n') + '\n';

/** Markdown: paragraphs, with a detected table written as a Markdown table in its place. */
export const toMarkdown = (lines: Line[]) => withTable(lines, (t) => {
  const esc = (c: string) => c.replace(/[\\|]/g, '\\$&');
  return [`| ${t.rows[0].map(esc).join(' | ')} |`, `|${' --- |'.repeat(t.rows[0].length)}`, ...t.rows.slice(1).map((r) => `| ${r.map(esc).join(' | ')} |`)].join('\n');
});

