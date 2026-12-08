/// <reference lib="webworker" />
// Fake Data Generator (TOOL-132): generates and renders off the main thread, so 100,000 rows
// don't freeze the page.
import { generateRows, render, type Format, type Shape, type Value } from './fake-data';

self.onmessage = (e: MessageEvent) => {
  const { id, shape, format, createTable } = e.data as { id: number; shape: Shape; format: Format; createTable: boolean };
  try {
    const t0 = performance.now();
    const all = generateRows(shape);
    const tables = shape.tables.map((t) => {
      const rows = all.get(t.name) ?? [];
      return { name: t.name, count: rows.length, text: render(t, rows, format, { createTable, tables: shape.tables }), header: t.fields.map((f) => f.name), preview: rows.slice(0, 20) as Value[][] };
    });
    (self as unknown as Worker).postMessage({ id, tables, ms: performance.now() - t0 });
  } catch (err) {
    (self as unknown as Worker).postMessage({ id, error: (err as Error).message });
  }
};
