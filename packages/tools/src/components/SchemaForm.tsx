import { useState, type ReactNode } from 'react';
import Icon from './Icon';
import { OptionalNumberInput } from './ds';
import { tu } from './ui';
import { messages } from '../i18n';
import en from '../i18n/en/data-view';

const tr = messages('data-view', en);

/** The subset of JSON Schema that tool inputs use. */
export interface Schema {
  type?: string | string[];
  title?: string;
  description?: string;
  properties?: Record<string, Schema>;
  required?: string[];
  items?: Schema;
  enum?: unknown[];
  const?: unknown;
  default?: unknown;
  minimum?: number;
  maximum?: number;
  anyOf?: Schema[];
  oneOf?: Schema[];
  format?: string;
}

const typeOf = (s: Schema): string => {
  if (s.enum) return 'enum';
  const t = Array.isArray(s.type) ? s.type.find((x) => x !== 'null') : s.type;
  if (t) return t;
  if (s.properties) return 'object';
  if (s.items) return 'array';
  // anyOf [X, null] is the common "optional X" pattern
  const alts = (s.anyOf ?? s.oneOf ?? []).filter((a) => a.type !== 'null');
  if (alts.length === 1) return typeOf(alts[0]);
  return 'json';
};
const unwrap = (s: Schema): Schema => {
  const alts = (s.anyOf ?? s.oneOf ?? []).filter((a) => a.type !== 'null');
  return !s.type && !s.properties && alts.length === 1 ? { ...alts[0], description: s.description ?? alts[0].description, default: s.default ?? alts[0].default } : s;
};

/** A starting value: defaults where given; objects filled in, everything else empty. */
export function initialValue(schema: Schema): unknown {
  const s = unwrap(schema);
  if (s.default !== undefined) return s.default;
  if (s.const !== undefined) return s.const;
  const t = typeOf(s);
  if (t === 'object') return Object.fromEntries(Object.entries(s.properties ?? {}).map(([k, p]) => [k, initialValue(p)]).filter(([, v]) => v !== undefined));
  if (t === 'array') return [];
  if (t === 'boolean') return undefined;
  return undefined;
}

/** Drop empty optional values so the arguments only contain what was filled in. */
export function clean(schema: Schema, v: unknown): unknown {
  const s = unwrap(schema);
  if (typeOf(s) === 'object' && v && typeof v === 'object' && !Array.isArray(v)) {
    const req = new Set(s.required ?? []);
    const out: Record<string, unknown> = {};
    for (const [k, x] of Object.entries(v)) {
      const c = clean(s.properties?.[k] ?? {}, x);
      const empty = c === '' || (Array.isArray(c) && !c.length) || (c && typeof c === 'object' && !Array.isArray(c) && !Object.keys(c).length);
      if (c === undefined || (empty && !req.has(k))) continue;
      out[k] = c;
    }
    return out;
  }
  if (Array.isArray(v)) return v.map((x) => clean(s.items ?? {}, x)).filter((x) => x !== undefined);
  return v;
}

/** Required fields that are still empty, as dotted paths. */
export function missingRequired(schema: Schema, v: unknown, path = ''): string[] {
  const s = unwrap(schema);
  if (typeOf(s) !== 'object') return [];
  const obj = (v ?? {}) as Record<string, unknown>;
  return [
    ...(s.required ?? []).filter((k) => obj[k] === undefined || obj[k] === '').map((k) => path + k),
    ...Object.entries(s.properties ?? {}).flatMap(([k, p]) => (obj[k] !== undefined ? missingRequired(p, obj[k], `${path}${k}.`) : [])),
  ];
}

let uid = 0;

export default function SchemaForm({ schema, value, onChange, idPrefix }: { schema: Schema; value: unknown; onChange: (v: unknown) => void; idPrefix: string }) {
  const s = unwrap(schema);
  if (typeOf(s) !== 'object' || !s.properties || !Object.keys(s.properties).length) {
    return <p className="note">{tr('noArguments')}</p>;
  }
  return <ObjectFields schema={s} value={(value ?? {}) as Record<string, unknown>} onChange={onChange} idPrefix={idPrefix} />;
}

function ObjectFields({ schema, value, onChange, idPrefix }: { schema: Schema; value: Record<string, unknown>; onChange: (v: unknown) => void; idPrefix: string }) {
  const req = new Set(schema.required ?? []);
  return (
    <div className="sf-fields">
      {Object.entries(schema.properties ?? {}).map(([k, p]) => (
        <Field key={k} name={k} schema={p} required={req.has(k)} value={value[k]} id={`${idPrefix}-${k}`}
          onChange={(v) => onChange({ ...value, [k]: v })} />
      ))}
    </div>
  );
}

function Field({ name, schema, required, value, onChange, id }: { name: string; schema: Schema; required: boolean; value: unknown; onChange: (v: unknown) => void; id: string }) {
  const s = unwrap(schema);
  const t = typeOf(s);
  const label = <>{s.title || name}{required && <span className="sf-req" aria-hidden="true"> *</span>}</>;
  const hint = s.description ? <p className="note sf-hint" id={`${id}-d`}>{s.description}</p> : null;
  const described = s.description ? `${id}-d` : undefined;

  if (t === 'boolean') {
    return (
      <div className="sf-field">
        <label className="check"><input id={id} type="checkbox" checked={value === true} aria-describedby={described} onChange={(e) => onChange(e.target.checked)} /> {label}</label>
        {hint}
      </div>
    );
  }
  if (t === 'object') {
    return (
      <fieldset className="sf-object">
        <legend>{label}</legend>
        {hint}
        <ObjectFields schema={s} value={(value ?? {}) as Record<string, unknown>} onChange={onChange} idPrefix={id} />
      </fieldset>
    );
  }
  if (t === 'array') return <ArrayField name={name} schema={s} label={label} hint={hint} value={Array.isArray(value) ? value : []} onChange={onChange} id={id} />;

  let control;
  if (t === 'enum') {
    control = (
      <select id={id} required={required} aria-describedby={described} value={value === undefined ? '' : JSON.stringify(value)} onChange={(e) => onChange(e.target.value === '' ? undefined : JSON.parse(e.target.value))}>
        {!required || value === undefined ? <option value="">—</option> : null}
        {s.enum!.map((o) => <option key={JSON.stringify(o)} value={JSON.stringify(o)}>{String(o)}</option>)}
      </select>
    );
  } else if (t === 'number' || t === 'integer') {
    // The schema's own limits are not enforced: how a server answers a number outside them is worth testing.
    control = <OptionalNumberInput id={id} required={required} aria-describedby={described} whole={t === 'integer'} value={value === undefined || value === '' ? undefined : Number(value)} onValue={onChange} />;
  } else if (t === 'string') {
    control = <input id={id} type="text" required={required} aria-describedby={described} value={(value as string) ?? ''} onChange={(e) => onChange(e.target.value)} />;
  } else {
    control = <JsonField id={id} value={value} onChange={onChange} described={described} />;
  }
  return (
    <div className="sf-field">
      <label htmlFor={id}>{label}{t === 'json' && <span className="note"> (JSON)</span>}</label>
      {control}
      {hint}
    </div>
  );
}

function JsonField({ id, value, onChange, described }: { id: string; value: unknown; onChange: (v: unknown) => void; described?: string }) {
  const [text, setText] = useState(value === undefined ? '' : JSON.stringify(value, null, 2));
  const [bad, setBad] = useState(false);
  return (
    <>
      <textarea id={id} className="mono sf-json" aria-describedby={described} aria-invalid={bad} value={text} onChange={(e) => {
        setText(e.target.value);
        if (!e.target.value.trim()) { setBad(false); onChange(undefined); return; }
        try { onChange(JSON.parse(e.target.value)); setBad(false); } catch { setBad(true); }
      }} />
      {bad && <p className="error">{tr('badJson')}</p>}
    </>
  );
}

function ArrayField({ name, schema, label, hint, value, onChange, id }: { name: string; schema: Schema; label: ReactNode; hint: ReactNode; value: unknown[]; onChange: (v: unknown) => void; id: string }) {
  const item = schema.items ?? {};
  const [keys] = useState(() => new Map<number, number>());
  const key = (i: number) => { if (!keys.has(i)) keys.set(i, ++uid); return keys.get(i)!; };
  return (
    <fieldset className="sf-object">
      <legend>{label}</legend>
      {hint}
      {value.map((v, i) => (
        <div key={key(i)} className="sf-item">
          <Field name={`${name} ${i + 1}`} schema={item} required={false} value={v} id={`${id}-${i}`} onChange={(x) => onChange(value.map((y, j) => (j === i ? x : y)))} />
          <button type="button" className="btn ghost compact" aria-label={tu('removeItem', { item: `${name} ${i + 1}` })} title={tu('remove')} onClick={() => onChange(value.filter((_, j) => j !== i))}><Icon name="trash" size={15} /></button>
        </div>
      ))}
      <button type="button" className="btn compact" onClick={() => onChange([...value, initialValue(item) ?? (typeOf(item) === 'string' ? '' : undefined)])}>{tr('addItem', { name })}</button>
    </fieldset>
  );
}
