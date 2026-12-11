// Layout of OCR results (TOOL-109): words → lines → text, paragraphs and tables. No browser APIs.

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

/** A row's cells, split where the space between words is a column gap. */
function cells(line: Line, gap: number): string[] {
  const out: string[] = [];
  let cell: string[] = [];
  line.words.forEach((w, i) => {
    if (i && w.left - line.words[i - 1].right > gap) { out.push(cell.join(' ')); cell = []; }
    cell.push(w.text);
  });
  out.push(cell.join(' '));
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
  if (cellsAll.reduce((n, c) => n + c.split(' ').length, 0) / cellsAll.length > 4) return null;
  return { rows: best.map((r) => r.cells), lines: new Set(best.flatMap((r) => r.parts)), top: best[0].top };
}

/** Running text: one line per line, a blank line where the gap to the next line is bigger. */
function plain(lines: Line[]): string {
  const { pitch } = metrics(lines);
  let out = '';
  lines.forEach((l, i) => {
    if (i) out += l.top - lines[i - 1].top > pitch * 1.6 || l.top < lines[i - 1].top ? '\n\n' : '\n';
    out += l.words.map((w) => w.text).join(' ');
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

