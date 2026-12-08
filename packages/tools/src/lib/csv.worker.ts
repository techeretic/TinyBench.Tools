/// <reference lib="webworker" />
// Parses CSV/TSV (Papa Parse) or JSON off the main thread, so big files don't freeze the page.
// In:  { source: File | string, delimiter: string ('' = detect), kind: 'auto' | 'csv' | 'json' }
// Out: { ok: true, rows: string[][], delimiter, errors, json } | { ok: false, error }
import Papa from 'papaparse';
import { jsonToRows } from './csv';

interface Req { source: File | string; delimiter: string; kind: 'auto' | 'csv' | 'json' }

self.onmessage = async (e: MessageEvent<Req>) => {
  const { source, delimiter, kind } = e.data;
  try {
    const text = typeof source === 'string' ? source : await source.text();
    const name = typeof source === 'string' ? '' : source.name;
    const looksJson = kind === 'json' || (kind === 'auto' && (/\.json$/i.test(name) || /^\s*[[{]/.test(text.slice(0, 200))));
    if (looksJson) {
      try {
        const rows = jsonToRows(JSON.parse(text));
        self.postMessage({ ok: true, rows, delimiter: ',', errors: [], json: true });
        return;
      } catch (err) {
        if (kind === 'json') throw err;
        // Not JSON after all (e.g. a CSV whose first cell starts with "["): parse as CSV.
      }
    }
    const res = Papa.parse<string[]>(text, {
      delimiter,
      delimitersToGuess: [',', '\t', ';', '|'],
      skipEmptyLines: 'greedy',
    });
    const errors = res.errors.slice(0, 20).map((x) => `${x.row !== undefined ? `Row ${x.row + 1}: ` : ''}${x.message}`);
    self.postMessage({ ok: true, rows: res.data, delimiter: res.meta.delimiter, errors, errorCount: res.errors.length, json: false });
  } catch (err) {
    self.postMessage({ ok: false, error: (err as Error).message });
  }
};
