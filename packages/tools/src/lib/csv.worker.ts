/// <reference lib="webworker" />
// Parses CSV/TSV (Papa Parse) or JSON off the main thread, so big files don't freeze the page.
// In:  { source: File | string, delimiter: string ('' = detect) }
// Out: { ok: true, rows: string[][], delimiter, errors: { row?, message }[], errorCount, json } | { ok: false, error: ErrorReply }
import Papa from 'papaparse';
import { CodedError, errorReply } from '../i18n/errors';
import { readText } from './decode-text';
import { asText, isRaw, parseExact } from './json-exact';

const cellText = (v: unknown) => (v === null || v === undefined ? '' : typeof v === 'object' && !isRaw(v) ? JSON.stringify(v) : asText(v));

/** Flatten nested objects to dot keys (a.b.c). Arrays and other values become JSON text. */
function flatten(obj: Record<string, unknown>, prefix = '', out: Record<string, string> = Object.create(null)) {
  for (const [k, v] of Object.entries(obj)) {
    const key = prefix ? `${prefix}.${k}` : k;
    if (v && typeof v === 'object' && !Array.isArray(v) && !isRaw(v) && Object.keys(v).length) flatten(v as Record<string, unknown>, key, out);
    else out[key] = cellText(v);
  }
  return out;
}

/**
 * JSON to rows with a header row. Accepts an array of objects (keys become columns, in
 * first-seen order), an array of arrays, or a single object (one row).
 */
function jsonToRows(data: unknown): string[][] {
  const list = Array.isArray(data) ? data : data && typeof data === 'object' ? [data] : null;
  if (!list || !list.length) throw new CodedError('jsonNotList');
  if (list.every(Array.isArray)) return (list as unknown[][]).map((r) => r.map(cellText));
  if (!list.every((r) => r && typeof r === 'object' && !Array.isArray(r))) throw new CodedError('jsonMixedList');
  const flat = (list as Record<string, unknown>[]).map((r) => flatten(r));
  const keys: string[] = [];
  const seen = new Set<string>();
  for (const r of flat) for (const k of Object.keys(r)) if (!seen.has(k)) { seen.add(k); keys.push(k); }
  return [keys, ...flat.map((r) => keys.map((k) => r[k] ?? ''))];
}

interface Req { source: File | string; delimiter: string }

self.onmessage = async (e: MessageEvent<Req>) => {
  const { source, delimiter } = e.data;
  try {
    const text = typeof source === 'string' ? source : await readText(source);
    const isJson = typeof source !== 'string' && /\.json$/i.test(source.name);
    if (isJson || /^\s*[[{]/.test(text.slice(0, 200))) {
      let value: unknown;
      // A CSV file can start with "[" too, but one called .json has to be JSON.
      try { value = parseExact(text); } catch { if (isJson) throw new CodedError('jsonBroken'); }
      if (value !== undefined) {
        self.postMessage({ ok: true, rows: jsonToRows(value), delimiter: ',', errors: [], json: true });
        return;
      }
    }
    const res = Papa.parse<string[]>(text, {
      delimiter,
      delimitersToGuess: [',', '\t', ';', '|'],
      skipEmptyLines: 'greedy',
    });
    // A file with one column has no delimiter to find: nothing is wrong with it.
    const wrong = res.errors.filter((x) => x.code !== 'UndetectableDelimiter');
    const errors = wrong.slice(0, 20).map((x) => ({ row: x.row === undefined ? undefined : x.row + 1, message: x.message }));
    self.postMessage({ ok: true, rows: res.data, delimiter: res.meta.delimiter, errors, errorCount: wrong.length, json: false });
  } catch (err) {
    self.postMessage({ ok: false, error: errorReply(err) });
  }
};
