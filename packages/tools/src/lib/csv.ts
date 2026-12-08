// Pure helpers for the CSV Viewer: JSON <-> rows, sorting, column stats, exports.
// Rows are string[][]; the header (if any) is kept separately.

/** Flatten nested objects to dot keys (a.b.c). Arrays and other values become JSON text. */
function flatten(obj: Record<string, unknown>, prefix = '', out: Record<string, string> = {}) {
  for (const [k, v] of Object.entries(obj)) {
    const key = prefix ? `${prefix}.${k}` : k;
    if (v && typeof v === 'object' && !Array.isArray(v)) flatten(v as Record<string, unknown>, key, out);
    else out[key] = v === null || v === undefined ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v);
  }
  return out;
}

/**
 * JSON to rows with a header row. Accepts an array of objects (keys become columns, in
 * first-seen order), an array of arrays, or a single object (one row).
 */
export function jsonToRows(data: unknown): string[][] {
  const list = Array.isArray(data) ? data : data && typeof data === 'object' ? [data] : null;
  if (!list || !list.length) throw new Error('Expected a JSON array of objects (or arrays).');
  if (list.every(Array.isArray)) return (list as unknown[][]).map((r) => r.map((v) => (v === null || v === undefined ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v))));
  if (!list.every((r) => r && typeof r === 'object' && !Array.isArray(r))) throw new Error('Expected every item to be an object (or every item to be an array).');
  const flat = (list as Record<string, unknown>[]).map((r) => flatten(r));
  const keys: string[] = [];
  const seen = new Set<string>();
  for (const r of flat) for (const k of Object.keys(r)) if (!seen.has(k)) { seen.add(k); keys.push(k); }
  return [keys, ...flat.map((r) => keys.map((k) => r[k] ?? ''))];
}

/** Header names: blank or repeated names get "Column N" / "name (2)" so every column is addressable. */
export function headerNames(first: string[] | undefined, width: number, useFirst: boolean): string[] {
  const seen = new Map<string, number>();
  return Array.from({ length: width }, (_, i) => {
    let name = (useFirst && first?.[i]?.trim()) || `Column ${i + 1}`;
    const n = (seen.get(name) ?? 0) + 1;
    seen.set(name, n);
    if (n > 1) name = `${name} (${n})`;
    return name;
  });
}

const NUM = /^[-+]?(\d{1,3}(,\d{3})+|\d+)?(\.\d+)?(e[-+]?\d+)?$/i;
/** Parse "1,234.5", "-3e2", "42"; null when not a plain number. */
export function toNumber(s: string): number | null {
  const t = s.trim();
  if (!t || !NUM.test(t) || !/\d/.test(t)) return null;
  const n = Number(t.replace(/,/g, ''));
  return Number.isFinite(n) ? n : null;
}

const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });
/** Numbers compare as numbers, everything else naturally ("item 2" < "item 10"); blanks last. */
export function compareCells(a: string, b: string): number {
  if (a === b) return 0;
  if (!a) return 1;
  if (!b) return -1;
  const x = toNumber(a), y = toNumber(b);
  if (x !== null && y !== null) return x - y;
  return collator.compare(a, b);
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}([ T]\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?)?$/;
const BOOL = /^(true|false|yes|no)$/i;

export interface ColumnStats {
  type: 'number' | 'date' | 'boolean' | 'text' | 'empty';
  count: number;
  empty: number;
  unique: number;
  min?: string; max?: string; mean?: number; median?: number; sum?: number;
  top: [string, number][];
}

export function columnStats(values: string[]): ColumnStats {
  const filled = values.filter((v) => v.trim() !== '');
  const counts = new Map<string, number>();
  for (const v of filled) counts.set(v, (counts.get(v) ?? 0) + 1);
  const top = [...counts].sort((a, b) => b[1] - a[1] || collator.compare(a[0], b[0])).slice(0, 5);
  const base = { count: values.length, empty: values.length - filled.length, unique: counts.size, top };
  if (!filled.length) return { ...base, type: 'empty' };

  const nums = filled.map(toNumber);
  if (nums.filter((n) => n !== null).length >= filled.length * 0.9) {
    const ns = (nums.filter((n) => n !== null) as number[]).sort((a, b) => a - b);
    const sum = ns.reduce((s, n) => s + n, 0);
    const mid = ns.length >> 1;
    return { ...base, type: 'number', min: String(ns[0]), max: String(ns[ns.length - 1]), sum, mean: sum / ns.length, median: ns.length % 2 ? ns[mid] : (ns[mid - 1] + ns[mid]) / 2 };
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
  const guard = (r: string[]) => (opts.guardFormulas ? r.map((v) => (FORMULA.test(v) && toNumber(v) === null ? `'${v}` : v)) : r);
  const data = (opts.hasHeader ? [header, ...rows] : rows).map(guard);
  return Papa.unparse(data, { delimiter: fmt === 'tsv' ? '\t' : ',', newline: '\r\n' });
}
