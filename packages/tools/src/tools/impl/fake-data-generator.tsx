// Fake Data Generator (TOOL-132). See lib/fake-data.ts; generation runs in fake-data.worker.ts.
import { useEffect, useRef, useState } from 'react';
import { CopyButton, downloadBlob, formatBytes, Segmented, tu } from '../../components/ui';
import { Button, Checkbox, ErrorText, Field, Fixed, IconButton, Note, NumberInput, OkText, OptionalNumberInput, Panel, Row, Stack } from '../../components/ds';
import { zipFiles } from '../../lib/pdf';
import { openInTool } from '../../lib/handoff';
import { toolsConfig } from '../../config';
import { DEFAULT_SHAPE, EXT, fromJsonSchema, fromTypeScript, KINDS, LOCALES, MAX_ROWS, MIME, target, type Field as F, type Format, type Kind, type Shape, type Table, type Value } from '../../lib/fake-data';
import { commas, messages, number } from '../../i18n';
import { errorReply } from '../../i18n/errors';
import { errorText } from '../../i18n/error-text';
import { jsonProblem } from '../../lib/json-error';
import en from '../../i18n/en/fake-data-generator';

const t = messages('fake-data-generator', en);

interface Out { name: string; count: number; text: string; size: number; header: string[]; preview: Value[][] }
type Result = { tables: Out[]; ms: number; format: Format };

const TYPE_HINT = 'interface User {\n  id: number;\n  email: string;\n  role: "admin" | "user";\n}';
const newSeed = () => Math.random().toString(36).slice(2, 10);
const kindName = (k: Kind) => t(`kind_${k}`);

function Options({ f, set, refs, id }: { f: F; set: (p: Partial<F>) => void; refs: string[]; id: string }) {
  const num = (k: 'min' | 'max' | 'decimals', label: string, placeholder?: string) => (
    <Fixed width={92}><Field label={label} htmlFor={`${id}-${k}`}><OptionalNumberInput id={`${id}-${k}`} placeholder={placeholder} value={f[k]} onValue={(v) => set({ [k]: v })} {...(k === 'decimals' ? { whole: true, min: 0, max: 10 } : { whole: f.kind !== 'decimal', ...(f.kind === 'words' && { min: 0, max: 1000 }) })} /></Field></Fixed>
  );
  switch (f.kind) {
    case 'integer': return <>{num('min', t('from'))}{num('max', t('to'))}</>;
    case 'decimal': return <>{num('min', t('from'))}{num('max', t('to'))}{num('decimals', t('decimals'))}</>;
    case 'words': return <>{num('min', t('fewest'))}{num('max', t('most'))}</>;
    case 'id': return <>{num('min', t('startAt'), '1')}</>;
    case 'date': case 'datetime': return (<>
      <Fixed width={150}><Field label={t('from')} htmlFor={`${id}-from`}><input id={`${id}-from`} type="date" value={f.from ?? ''} onChange={(e) => set({ from: e.target.value })} /></Field></Fixed>
      <Fixed width={150}><Field label={t('to')} htmlFor={`${id}-to`}><input id={`${id}-to`} type="date" value={f.to ?? ''} onChange={(e) => set({ to: e.target.value })} /></Field></Fixed>
    </>);
    case 'enum': return <Field className="fd-grow" label={t('values')} htmlFor={`${id}-values`}><input id={`${id}-values`} value={(f.values ?? []).join(', ')} onChange={(e) => set({ values: e.target.value.split(',').map((v) => v.trim()) })} /></Field>;
    case 'constant': return <Field className="fd-grow" label={t('value')} htmlFor={`${id}-value`}><input id={`${id}-value`} value={f.value ?? ''} onChange={(e) => set({ value: e.target.value })} /></Field>;
    case 'boolean': return <Fixed width={110}><Field label={t('percentTrue')} htmlFor={`${id}-chance`}><NumberInput id={`${id}-chance`} whole min={0} max={100} value={Math.round((f.chance ?? 0.5) * 100)} onValue={(v) => set({ chance: v / 100 })} /></Field></Fixed>;
    case 'ref': return (
      <Field className="fd-grow" label={t('refersTo')} htmlFor={`${id}-ref`}>
        <select id={`${id}-ref`} value={f.ref ?? ''} onChange={(e) => set({ ref: e.target.value })}>
          <option value="">{t('chooseField')}</option>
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
    if (twice(shape.tables.map((t) => t.name))) { setError(t('tableNames')); return; }
    for (const x of shape.tables) {
      if (twice(x.fields.map((f) => f.name))) { setError(t('fieldNames', { table: x.name })); return; }
      const lost = x.fields.find((f) => f.kind === 'ref' && !target(f.ref, shape.tables));
      if (lost) { setError(t('noReference', { field: lost.name, table: x.name })); return; }
    }
    setBusy(true);
    worker.current ??= new Worker(new URL('../../lib/fake-data.worker.ts', import.meta.url), { type: 'module' });
    const id = ++job.current;
    worker.current.onmessage = (e) => {
      if (e.data.id !== job.current) return;
      setBusy(false);
      if (e.data.error) setError(errorText(e.data.error)); else { setResult({ tables: e.data.tables, ms: e.data.ms, format }); setView(0); }
    };
    worker.current.postMessage({ id, shape, format, createTable });
  };

  const files = () => (result?.tables ?? []).map((t) => ({ name: `${t.name}.${EXT[result!.format]}`, text: t.text }));
  const download = async () => {
    const fs = files();
    if (fs.length === 1) downloadBlob(new Blob([fs[0].text], { type: MIME[result!.format] }), fs[0].name);
    else downloadBlob(await zipFiles(fs.map((f) => ({ name: f.name, data: new TextEncoder().encode(f.text) }))), `${t('zipFile')}.zip`);
  };
  const total = (result?.tables ?? []).reduce((s, t) => s + t.size, 0);

  const doImport = (how: 'schema' | 'ts') => {
    setImportError('');
    try {
      const made = how === 'schema' ? fromJsonSchema(importText) : fromTypeScript(importText);
      let name = made.name; let n = 2;
      while (shape.tables.some((x) => x.name === name)) name = `${made.name}_${n++}`;
      setResult(null);
      setShape((s) => ({ ...s, tables: [...s.tables, { name, rows: 100, fields: made.fields }] }));
    } catch (e) { setImportError(e instanceof SyntaxError ? t('badJson', { reason: jsonProblem(importText, e.message) }) : errorText(errorReply(e))); }
  };

  const shown = result?.tables[view];

  return (
    <Stack>
      <Row>
        <Fixed width={180}><Field label={t('seed')} htmlFor="fd-seed" hint={t('seedHint')}><input id="fd-seed" value={shape.seed} onChange={(e) => { setResult(null); setShape({ ...shape, seed: e.target.value }); }} /></Field></Fixed>
        <Button onClick={() => { setResult(null); setShape({ ...shape, seed: newSeed() }); }}>{t('newSeed')}</Button>
        <Fixed width={200}><Field label={t('locale')} htmlFor="fd-locale">
          <select id="fd-locale" value={shape.locale} onChange={(e) => { setResult(null); setShape({ ...shape, locale: e.target.value }); }}>
            {LOCALES.map((l) => <option key={l.id} value={l.id}>{l.label}</option>)}
          </select>
        </Field></Fixed>
      </Row>

      {shape.tables.map((table, i) => (
        <Panel key={i} className="stack fd-table" aria-label={t('table', { name: table.name })} role="group">
          <Row>
            <Fixed width={200}><Field label={t('tableName')} htmlFor={`fd-t${i}-name`}><input id={`fd-t${i}-name`} value={table.name} onChange={(e) => rename(i, { table: e.target.value.replace(/\s+/g, '_') })} /></Field></Fixed>
            <Fixed width={140}><Field label={t('rows')} htmlFor={`fd-t${i}-rows`}><NumberInput id={`fd-t${i}-rows`} whole min={1} max={MAX_ROWS} value={table.rows} onValue={(v) => setTable(i, { rows: v })} /></Field></Fixed>
            <Fixed push><Button variant="ghost" compact disabled={shape.tables.length === 1} onClick={() => { setResult(null); setShape({ ...shape, tables: shape.tables.filter((_, k) => k !== i) }); }}>{t('removeTable')}</Button></Fixed>
          </Row>
          <ul className="fd-fields">
            {table.fields.map((f, j) => {
              const id = `fd-t${i}-f${j}`;
              return (
                <li key={j}>
                  <Fixed width={160}><Field label={t('field')} htmlFor={`${id}-name`}><input id={`${id}-name`} value={f.name} onChange={(e) => rename(i, { j, field: e.target.value })} /></Field></Fixed>
                  <Fixed width={200}><Field label={t('type')} htmlFor={`${id}-kind`}>
                    <select id={`${id}-kind`} value={f.kind} onChange={(e) => setField(i, j, { kind: e.target.value as Kind })}>
                      {KINDS.map((k) => <option key={k} value={k}>{kindName(k)}</option>)}
                    </select>
                  </Field></Fixed>
                  <Options f={f} id={id} refs={refsFor(i)} set={(p) => setField(i, j, p)} />
                  {f.kind !== 'id' && <Fixed width={90}><Field label={t('percentEmpty')} htmlFor={`${id}-nulls`}><NumberInput id={`${id}-nulls`} whole min={0} max={100} value={Math.round((f.nulls ?? 0) * 100)} onValue={(v) => setField(i, j, { nulls: v / 100 })} /></Field></Fixed>}
                  <IconButton icon="trash" label={t('removeField', { name: f.name || kindName(f.kind) })} onClick={() => setTable(i, { fields: table.fields.filter((_, k) => k !== j) })} />
                </li>
              );
            })}
          </ul>
          <Row><Button compact onClick={() => setTable(i, { fields: [...table.fields, { name: `field_${table.fields.length + 1}`, kind: 'words', min: 2, max: 4 }] })}>{t('addField')}</Button></Row>
        </Panel>
      ))}
      <Row>
        <Button onClick={() => { setResult(null); let n = shape.tables.length + 1; while (shape.tables.some((t) => t.name === `table_${n}`)) n++; setShape({ ...shape, tables: [...shape.tables, { name: `table_${n}`, rows: 100, fields: [{ name: 'id', kind: 'id' }] }] }); }}>{t('addTable')}</Button>
      </Row>
      <details className="fd-import">
        <summary>{t('startFrom')}</summary>
        <Stack>
          <Field label={t('schemaOrType')} htmlFor="fd-import"><textarea id="fd-import" className="mono" spellCheck={false} value={importText} onChange={(e) => setImportText(e.target.value)} placeholder={TYPE_HINT} /></Field>
          <Row>
            <Button compact disabled={!importText.trim()} onClick={() => doImport('schema')}>{t('fromSchema')}</Button>
            <Button compact disabled={!importText.trim()} onClick={() => doImport('ts')}>{t('fromTypeScript')}</Button>
          </Row>
          {importError && <ErrorText>{importError}</ErrorText>}
        </Stack>
      </details>

      <Panel className="stack">
        <Row>
          <Fixed><Field label={tu('format')}><Segmented<Format> label={tu('format')} value={format} onChange={(v) => { setFormat(v); setResult(null); }} options={[{ value: 'json', label: 'JSON' }, { value: 'csv', label: 'CSV' }, { value: 'ndjson', label: 'NDJSON' }, { value: 'sql', label: 'SQL' }] /* text-ok: names of formats */} /></Field></Fixed>
          {format === 'sql' && <Checkbox label={t('createTable', { statement: 'CREATE TABLE' })} checked={createTable} onChange={(e) => { setCreateTable(e.target.checked); setResult(null); }} />}
          <Button variant="primary" disabled={busy} onClick={run}>{t(busy ? 'generating' : 'generate')}</Button>
        </Row>
        {error && <ErrorText>{error}</ErrorText>}
        {result && (
          <>
            <OkText><span role="status" data-testid="fd-summary">{t('summary', { tables: commas(result.tables.map((x) => t('rowsOf', { rows: x.count, table: x.name }))), size: formatBytes(total), seconds: number(result.ms / 1000, { minimumFractionDigits: 2, maximumFractionDigits: 2 }) })}</span></OkText>
            <Row>
              <Button variant="primary" onClick={download}>{result.tables.length === 1 ? tu('downloadAs', { format: `${result.tables[0].name}.${EXT[result.format]}` }) : tu('downloadZip')}</Button>
              {total < 1_000_000 && <CopyButton text={result.tables.map((t) => t.text).join('\n')} />}
              {result.format !== 'sql' && <Button onClick={() => { const x = result.tables[view]; void openInTool('csv-viewer', toolsConfig().href({ tool: 'csv-viewer' }), [new File([result.format === 'csv' ? x.text : toCsv(x)], `${x.name}.csv`, { type: 'text/csv' })]); }}>{t('openCsv')}</Button>}
            </Row>
            {result.tables.length > 1 && <Segmented<string> label={t('tables')} value={String(view)} onChange={(v) => setView(Number(v))} options={result.tables.map((t, k) => ({ value: String(k), label: t.name }))} />}
            {shown && (
              <div className="fd-preview" tabIndex={0} role="region" aria-label={t('firstRows', { table: shown.name })}>
                <table className="list" data-testid="fd-preview">
                  <thead><tr>{shown.header.map((h) => <th key={h} scope="col">{h}</th>)}</tr></thead>
                  <tbody>{shown.preview.map((row, r) => <tr key={r}>{row.map((v, c) => <td key={c}>{v === null ? <span className="muted">null</span> /* text-ok: the value in the data */ : String(v)}</td>)}</tr>)}</tbody>
                </table>
              </div>
            )}
            <Note>{t('preview', { n: Math.min(20, shown?.count ?? 0) })}</Note>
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
