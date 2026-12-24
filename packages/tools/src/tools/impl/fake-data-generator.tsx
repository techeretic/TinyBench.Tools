// Fake Data Generator (TOOL-132). See lib/fake-data.ts; generation runs in fake-data.worker.ts.
import { useEffect, useRef, useState } from 'react';
import { CopyButton, downloadBlob, formatBytes, Segmented } from '../../components/ui';
import { Button, Checkbox, ErrorText, Field, Fixed, IconButton, Note, NumberInput, OkText, OptionalNumberInput, Panel, Row, Stack } from '../../components/ds';
import { zipFiles } from '../../lib/pdf';
import { openInTool } from '../../lib/handoff';
import { toolsConfig } from '../../config';
import { DEFAULT_SHAPE, EXT, fromJsonSchema, fromTypeScript, KINDS, LOCALES, MAX_ROWS, MIME, target, type Field as F, type Format, type Kind, type Shape, type Table, type Value } from '../../lib/fake-data';
import { number } from '../../i18n';

interface Out { name: string; count: number; text: string; size: number; header: string[]; preview: Value[][] }
type Result = { tables: Out[]; ms: number; format: Format };

const newSeed = () => Math.random().toString(36).slice(2, 10);
const KIND_LABEL = new Map(KINDS.map((k) => [k.id, k.label]));

function Options({ f, set, refs, id }: { f: F; set: (p: Partial<F>) => void; refs: string[]; id: string }) {
  const num = (k: 'min' | 'max' | 'decimals', label: string, placeholder?: string) => (
    <Fixed width={92}><Field label={label} htmlFor={`${id}-${k}`}><OptionalNumberInput id={`${id}-${k}`} placeholder={placeholder} value={f[k]} onValue={(v) => set({ [k]: v })} {...(k === 'decimals' ? { whole: true, min: 0, max: 10 } : { whole: f.kind !== 'decimal', ...(f.kind === 'words' && { min: 0, max: 1000 }) })} /></Field></Fixed>
  );
  switch (f.kind) {
    case 'integer': return <>{num('min', 'From')}{num('max', 'To')}</>;
    case 'decimal': return <>{num('min', 'From')}{num('max', 'To')}{num('decimals', 'Decimals')}</>;
    case 'words': return <>{num('min', 'Fewest')}{num('max', 'Most')}</>;
    case 'id': return <>{num('min', 'Start at', '1')}</>;
    case 'date': case 'datetime': return (<>
      <Fixed width={150}><Field label="From" htmlFor={`${id}-from`}><input id={`${id}-from`} type="date" value={f.from ?? ''} onChange={(e) => set({ from: e.target.value })} /></Field></Fixed>
      <Fixed width={150}><Field label="To" htmlFor={`${id}-to`}><input id={`${id}-to`} type="date" value={f.to ?? ''} onChange={(e) => set({ to: e.target.value })} /></Field></Fixed>
    </>);
    case 'enum': return <Field className="fd-grow" label="Values (comma-separated)" htmlFor={`${id}-values`}><input id={`${id}-values`} value={(f.values ?? []).join(', ')} onChange={(e) => set({ values: e.target.value.split(',').map((v) => v.trim()) })} /></Field>;
    case 'constant': return <Field className="fd-grow" label="Value" htmlFor={`${id}-value`}><input id={`${id}-value`} value={f.value ?? ''} onChange={(e) => set({ value: e.target.value })} /></Field>;
    case 'boolean': return <Fixed width={110}><Field label="% true" htmlFor={`${id}-chance`}><NumberInput id={`${id}-chance`} whole min={0} max={100} value={Math.round((f.chance ?? 0.5) * 100)} onValue={(v) => set({ chance: v / 100 })} /></Field></Fixed>;
    case 'ref': return (
      <Field className="fd-grow" label="Refers to" htmlFor={`${id}-ref`}>
        <select id={`${id}-ref`} value={f.ref ?? ''} onChange={(e) => set({ ref: e.target.value })}>
          <option value="">Choose a field…</option>
          {refs.map((r) => <option key={r} value={r}>{r}</option>)}
        </select>
      </Field>
    );
    default: return null;
  }
}

export default function FakeDataGenerator() {
  const [shape, setShape] = useState<Shape>(DEFAULT_SHAPE);
  const [format, setFormat] = useState<Format>('json');
  const [createTable, setCreateTable] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<Result | null>(null);
  const [view, setView] = useState(0);
  const [importText, setImportText] = useState('');
  const [importError, setImportError] = useState('');
  const worker = useRef<Worker | null>(null);
  const job = useRef(0);
  useEffect(() => () => worker.current?.terminate(), []);

  const setTable = (i: number, p: Partial<Table>) => { setResult(null); setShape((s) => ({ ...s, tables: s.tables.map((t, k) => (k === i ? { ...t, ...p } : t)) })); };
  const setField = (i: number, j: number, p: Partial<F>) => setTable(i, { fields: shape.tables[i].fields.map((f, k) => (k === j ? { ...f, ...p } : f)) });
  /** References follow a table or a field that gets another name. */
  const rename = (i: number, p: { table: string } | { j: number; field: string }) => {
    setResult(null);
    setShape((s) => {
      const t = s.tables[i], only = s.tables.filter((x) => x.name === t.name).length === 1 && ('table' in p || t.fields.filter((f) => f.name === t.fields[p.j].name).length === 1);
      const to = (name: string) => ('table' in p ? `${p.table}.${name}` : name === t.fields[p.j].name ? `${t.name}.${p.field}` : `${t.name}.${name}`);
      const refs = new Map(only ? t.fields.map((f) => [`${t.name}.${f.name}`, to(f.name)]) : []);
      return { ...s, tables: s.tables.map((x, k) => ({
        ...x, name: k === i && 'table' in p ? p.table : x.name,
        fields: x.fields.map((f, l) => ({ ...f, ...(f.ref !== undefined && refs.has(f.ref) && { ref: refs.get(f.ref) }), ...(k === i && 'field' in p && l === p.j && { name: p.field }) })),
      })) };
    });
  };
  const refsFor = (i: number) => shape.tables.filter((_, k) => k !== i).flatMap((t) => t.fields.filter((f) => f.kind !== 'ref').map((f) => `${t.name}.${f.name}`));

  const run = () => {
    setError(''); setResult(null);
    const twice = (names: string[]) => names.some((n) => !n) || new Set(names).size !== names.length;
    if (twice(shape.tables.map((t) => t.name))) { setError('Every table needs its own name.'); return; }
    for (const t of shape.tables) {
      if (twice(t.fields.map((f) => f.name))) { setError(`Every field in ${t.name} needs its own name.`); return; }
      const lost = t.fields.find((f) => f.kind === 'ref' && !target(f.ref, shape.tables));
      if (lost) { setError(`Choose the field that ${lost.name} in ${t.name} refers to.`); return; }
    }
    setBusy(true);
    worker.current ??= new Worker(new URL('../../lib/fake-data.worker.ts', import.meta.url), { type: 'module' });
    const id = ++job.current;
    worker.current.onmessage = (e) => {
      if (e.data.id !== job.current) return;
      setBusy(false);
      if (e.data.error) setError(e.data.error); else { setResult({ tables: e.data.tables, ms: e.data.ms, format }); setView(0); }
    };
    worker.current.postMessage({ id, shape, format, createTable });
  };

  const files = () => (result?.tables ?? []).map((t) => ({ name: `${t.name}.${EXT[result!.format]}`, text: t.text }));
  const download = async () => {
    const fs = files();
    if (fs.length === 1) downloadBlob(new Blob([fs[0].text], { type: MIME[result!.format] }), fs[0].name);
    else downloadBlob(await zipFiles(fs.map((f) => ({ name: f.name, data: new TextEncoder().encode(f.text) }))), 'fake-data.zip');
  };
  const total = (result?.tables ?? []).reduce((s, t) => s + t.size, 0);

  const doImport = (how: 'schema' | 'ts') => {
    setImportError('');
    try {
      const t = how === 'schema' ? fromJsonSchema(importText) : fromTypeScript(importText);
      let name = t.name; let n = 2;
      while (shape.tables.some((x) => x.name === name)) name = `${t.name}_${n++}`;
      setResult(null);
      setShape((s) => ({ ...s, tables: [...s.tables, { name, rows: 100, fields: t.fields }] }));
    } catch (e) { setImportError(how === 'schema' && e instanceof SyntaxError ? `That isn’t valid JSON: ${e.message}` : (e as Error).message); }
  };

  const shown = result?.tables[view];

  return (
    <Stack>
      <Row>
        <Fixed width={180}><Field label="Seed" htmlFor="fd-seed" hint="Same seed, same data."><input id="fd-seed" value={shape.seed} onChange={(e) => { setResult(null); setShape({ ...shape, seed: e.target.value }); }} /></Field></Fixed>
        <Button onClick={() => { setResult(null); setShape({ ...shape, seed: newSeed() }); }}>New seed</Button>
        <Fixed width={200}><Field label="Locale" htmlFor="fd-locale">
          <select id="fd-locale" value={shape.locale} onChange={(e) => { setResult(null); setShape({ ...shape, locale: e.target.value }); }}>
            {LOCALES.map((l) => <option key={l.id} value={l.id}>{l.label}</option>)}
          </select>
        </Field></Fixed>
      </Row>

      {shape.tables.map((t, i) => (
        <Panel key={i} className="stack fd-table" aria-label={`Table ${t.name}`} role="group">
          <Row>
            <Fixed width={200}><Field label="Table name" htmlFor={`fd-t${i}-name`}><input id={`fd-t${i}-name`} value={t.name} onChange={(e) => rename(i, { table: e.target.value.replace(/\s+/g, '_') })} /></Field></Fixed>
            <Fixed width={140}><Field label="Rows" htmlFor={`fd-t${i}-rows`}><NumberInput id={`fd-t${i}-rows`} whole min={1} max={MAX_ROWS} value={t.rows} onValue={(v) => setTable(i, { rows: v })} /></Field></Fixed>
            <Fixed push><Button variant="ghost" compact disabled={shape.tables.length === 1} onClick={() => { setResult(null); setShape({ ...shape, tables: shape.tables.filter((_, k) => k !== i) }); }}>Remove table</Button></Fixed>
          </Row>
          <ul className="fd-fields">
            {t.fields.map((f, j) => {
              const id = `fd-t${i}-f${j}`;
              return (
                <li key={j}>
                  <Fixed width={160}><Field label="Field" htmlFor={`${id}-name`}><input id={`${id}-name`} value={f.name} onChange={(e) => rename(i, { j, field: e.target.value })} /></Field></Fixed>
                  <Fixed width={200}><Field label="Type" htmlFor={`${id}-kind`}>
                    <select id={`${id}-kind`} value={f.kind} onChange={(e) => setField(i, j, { kind: e.target.value as Kind })}>
                      {KINDS.map((k) => <option key={k.id} value={k.id}>{k.label}</option>)}
                    </select>
                  </Field></Fixed>
                  <Options f={f} id={id} refs={refsFor(i)} set={(p) => setField(i, j, p)} />
                  {f.kind !== 'id' && <Fixed width={90}><Field label="% empty" htmlFor={`${id}-nulls`}><NumberInput id={`${id}-nulls`} whole min={0} max={100} value={Math.round((f.nulls ?? 0) * 100)} onValue={(v) => setField(i, j, { nulls: v / 100 })} /></Field></Fixed>}
                  <IconButton icon="trash" label={`Remove field ${f.name || KIND_LABEL.get(f.kind)}`} onClick={() => setTable(i, { fields: t.fields.filter((_, k) => k !== j) })} />
                </li>
              );
            })}
          </ul>
          <Row><Button compact onClick={() => setTable(i, { fields: [...t.fields, { name: `field_${t.fields.length + 1}`, kind: 'words', min: 2, max: 4 }] })}>Add field</Button></Row>
        </Panel>
      ))}
      <Row>
        <Button onClick={() => { setResult(null); let n = shape.tables.length + 1; while (shape.tables.some((t) => t.name === `table_${n}`)) n++; setShape({ ...shape, tables: [...shape.tables, { name: `table_${n}`, rows: 100, fields: [{ name: 'id', kind: 'id' }] }] }); }}>Add table</Button>
      </Row>
      <details className="fd-import">
        <summary>Start from a JSON Schema or a TypeScript type</summary>
        <Stack>
          <Field label="Schema or type" htmlFor="fd-import"><textarea id="fd-import" className="mono" spellCheck={false} value={importText} onChange={(e) => setImportText(e.target.value)} placeholder={'interface User {\n  id: number;\n  email: string;\n  role: "admin" | "user";\n}'} /></Field>
          <Row>
            <Button compact disabled={!importText.trim()} onClick={() => doImport('schema')}>Add from JSON Schema</Button>
            <Button compact disabled={!importText.trim()} onClick={() => doImport('ts')}>Add from TypeScript</Button>
          </Row>
          {importError && <ErrorText>{importError}</ErrorText>}
        </Stack>
      </details>

      <Panel className="stack">
        <Row>
          <Fixed><Field label="Format"><Segmented<Format> label="Format" value={format} onChange={(v) => { setFormat(v); setResult(null); }} options={[{ value: 'json', label: 'JSON' }, { value: 'csv', label: 'CSV' }, { value: 'ndjson', label: 'NDJSON' }, { value: 'sql', label: 'SQL' }]} /></Field></Fixed>
          {format === 'sql' && <Checkbox label="Include CREATE TABLE" checked={createTable} onChange={(e) => { setCreateTable(e.target.checked); setResult(null); }} />}
          <Button variant="primary" disabled={busy} onClick={run}>{busy ? 'Generating…' : 'Generate'}</Button>
        </Row>
        {error && <ErrorText>{error}</ErrorText>}
        {result && (
          <>
            <OkText><span role="status" data-testid="fd-summary">{result.tables.map((t) => `${number(t.count)} ${t.name}`).join(', ')} · {formatBytes(total)} in {(result.ms / 1000).toFixed(2)} s</span></OkText>
            <Row>
              <Button variant="primary" onClick={download}>{result.tables.length === 1 ? `Download ${result.tables[0].name}.${EXT[result.format]}` : 'Download all (ZIP)'}</Button>
              {total < 1_000_000 && <CopyButton text={result.tables.map((t) => t.text).join('\n')} />}
              {result.format !== 'sql' && <Button onClick={() => { const t = result.tables[view]; void openInTool('csv-viewer', toolsConfig().href({ tool: 'csv-viewer' }), [new File([result.format === 'csv' ? t.text : toCsv(t)], `${t.name}.csv`, { type: 'text/csv' })]); }}>Open in CSV Viewer</Button>}
            </Row>
            {result.tables.length > 1 && <Segmented<string> label="Table" value={String(view)} onChange={(v) => setView(Number(v))} options={result.tables.map((t, k) => ({ value: String(k), label: t.name }))} />}
            {shown && (
              <div className="fd-preview" tabIndex={0} role="region" aria-label={`First rows of ${shown.name}`}>
                <table className="list" data-testid="fd-preview">
                  <thead><tr>{shown.header.map((h) => <th key={h} scope="col">{h}</th>)}</tr></thead>
                  <tbody>{shown.preview.map((row, r) => <tr key={r}>{row.map((v, c) => <td key={c}>{v === null ? <span className="muted">null</span> : String(v)}</td>)}</tr>)}</tbody>
                </table>
              </div>
            )}
            <Note>The preview shows the first {Math.min(20, shown?.count ?? 0)} rows.</Note>
          </>
        )}
      </Panel>
    </Stack>
  );
}

/** CSV of a table generated as JSON or NDJSON, for the CSV Viewer hand-off. */
function toCsv(t: Out): string {
  const cell = (v: Value) => { if (v === null) return ''; const s = String(v); return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const rows: Record<string, Value>[] = t.text.trimStart().startsWith('[') ? JSON.parse(t.text) : t.text.split('\n').filter(Boolean).map((l) => JSON.parse(l));
  return [t.header.map(cell).join(','), ...rows.map((r) => t.header.map((h) => cell(r[h] ?? null)).join(','))].join('\r\n') + '\r\n';
}
