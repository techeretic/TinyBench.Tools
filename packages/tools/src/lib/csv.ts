// Pure helpers for the CSV Viewer: sorting, column stats, exports.
// Rows are string[][]; the header (if any) is kept separately.
import { locale } from '../i18n';

/** Header names: a blank one gets `unnamed(3)` ("Column 3"), a repeated one "name (2)", so every column is addressable. */
export function headerNames(first: string[] | undefined, width: number, useFirst: boolean, unnamed: (place: number) => string): string[] {
  const own = Array.from({ length: width }, (_, i) => (useFirst && first?.[i]?.trim()) || unnamed(i + 1));
  const taken = new Set(own), seen = new Set<string>();
  return own.map((base) => {
    let name = base;
    // Not a name that another column has: in JSON, one would replace the other.
    for (let n = 2; seen.has(name) || (name !== base && taken.has(name)); n++) name = `${base} (${n})`;
    seen.add(name);
    return name;
  });
}

const NUM = /^[-+]?(\d{1,3}(,\d{3})+|\d+)?(\.\d+)?(e[-+]?\d+)?$/i;
/** The same with a decimal comma: "1.234,5", "12,50". */
const NUM_COMMA = /^[-+]?(\d{1,3}(\.\d{3})+|\d+)?(,\d+)?(e[-+]?\d+)?$/i;
/** Parse "1,234.5", "-3e2", "42" (or "1.234,5" with a decimal comma); null when not a plain number. */
export function toNumber(s: string, comma = false): number | null {
  const t = s.trim();
  if (!t || !(comma ? NUM_COMMA : NUM).test(t) || !/\d/.test(t)) return null;
  const n = Number(comma ? t.replace(/\./g, '').replace(',', '.') : t.replace(/,/g, ''));
  return Number.isFinite(n) ? n : null;
}

/**
 * Does a column write numbers with a decimal comma? "12,50" can only mean that and "12.50" only the
 * other, and the clearer kind wins. "1,234" can be either: in a file with semicolons, the comma is
 * most likely the decimal sign, which is why it doesn't separate the columns.
 */
export function decimalComma(values: string[], delimiter: string): boolean {
  let comma = 0, point = 0, either = 0;
  for (const v of values) {
    const a = toNumber(v, true), b = toNumber(v);
    if (a !== null && b === null) comma++;
    else if (b !== null && a === null) point++;
    else if (a !== b && v.includes(',')) either++;
  }
  return comma > point || (comma === point && either > 0 && delimiter === ';');
}

const collators = new Map<string, Intl.Collator>();
const collate = (a: string, b: string) => {
  const l = locale();
  if (!collators.has(l)) collators.set(l, new Intl.Collator(l, { numeric: true, sensitivity: 'base' }));
  return collators.get(l)!.compare(a, b);
};
/** Numbers compare as numbers, everything else naturally ("item 2" < "item 10"); blanks last. */
export function compareCells(a: string, b: string, comma = false): number {
  if (a === b) return 0;
  if (!a) return 1;
  if (!b) return -1;
  const x = toNumber(a, comma), y = toNumber(b, comma);
  if (x !== null && y !== null) return x - y;
  return collate(a, b);
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}([ T]\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?)?$/;
const BOOL = /^(true|false|yes|no)$/i;

export interface ColumnStats {
  type: 'number' | 'date' | 'boolean' | 'text' | 'empty';
  count: number;
  empty: number;
  unique: number;
  min?: string; max?: string; mean?: number; median?: number; sum?: number;
  /** In a column of numbers: filled cells that aren't one, so they are in none of the figures. */
  notNumbers?: number;
  top: [string, number][];
}

export function columnStats(values: string[], comma = false): ColumnStats {
  const filled = values.filter((v) => v.trim() !== '');
  const counts = new Map<string, number>();
  for (const v of filled) counts.set(v, (counts.get(v) ?? 0) + 1);
  const top = [...counts].sort((a, b) => b[1] - a[1] || collate(a[0], b[0])).slice(0, 5);
  const base = { count: values.length, empty: values.length - filled.length, unique: counts.size, top };
  if (!filled.length) return { ...base, type: 'empty' };

  const nums = filled.map((v) => toNumber(v, comma));
  if (nums.filter((n) => n !== null).length >= filled.length * 0.9) {
    const ns = (nums.filter((n) => n !== null) as number[]).sort((a, b) => a - b);
    const sum = ns.reduce((s, n) => s + n, 0);
    const mid = ns.length >> 1;
    return { ...base, type: 'number', notNumbers: filled.length - ns.length, min: String(ns[0]), max: String(ns[ns.length - 1]), sum, mean: sum / ns.length, median: ns.length % 2 ? ns[mid] : (ns[mid - 1] + ns[mid]) / 2 };
  }
  if (filled.every((v) => ISO_DATE.test(v.trim()))) {
    const sorted = filled.map((v) => v.trim()).sort();
    return { ...base, type: 'date', min: sorted[0], max: sorted[sorted.length - 1] };
  }
  if (filled.every((v) => BOOL.test(v.trim()))) return { ...base, type: 'boolean' };
  return { ...base, type: 'text' };
}

export type ExportFormat = 'csv' | 'tsv' | 'json' | 'markdown';

/** Values that spreadsheets would run as formulas; prefixed with ' on CSV export when asked. */
const FORMULA = /^[=+\-@\t\r]/;

export async function exportRows(header: string[], rows: string[][], fmt: ExportFormat, opts: { hasHeader: boolean; guardFormulas?: boolean }): Promise<string> {
  if (fmt === 'json') {
    if (!opts.hasHeader) return JSON.stringify(rows, null, 2);
    return JSON.stringify(rows.map((r) => Object.fromEntries(header.map((h, i) => [h, r[i] ?? '']))), null, 2);
  }
  if (fmt === 'markdown') {
    const esc = (s: string) => s.replace(/\\/g, '\\\\').replace(/\|/g, '\\|').replace(/\r?\n/g, '<br>');
    const line = (cells: string[]) => `| ${cells.map(esc).join(' | ')} |`;
    return [line(header), line(header.map(() => '---')), ...rows.map((r) => line(header.map((_, i) => r[i] ?? '')))].join('\n');
  }
  const { default: Papa } = await import('papaparse');
  const guard = (r: string[]) => (opts.guardFormulas ? r.map((v) => (FORMULA.test(v) && toNumber(v) === null && toNumber(v, true) === null ? `'${v}` : v)) : r);
  const data = (opts.hasHeader ? [header, ...rows] : rows).map(guard);
  return Papa.unparse(data, { delimiter: fmt === 'tsv' ? '\t' : ',', newline: '\r\n' });
}
