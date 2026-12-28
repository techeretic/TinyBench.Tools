import { useMemo, useState } from 'react';
import { CopyButton, Segmented } from '../../components/ui';
import { Button, Checkbox, Fixed, Grid2, Note, Row, Stack } from '../../components/ds';
import { openInTool } from '../../lib/handoff';
import { toolsConfig } from '../../config';
import { messages } from '../../i18n';
import en from '../../i18n/en/json-to-typescript';
import { jsonProblem } from '../../lib/json-error';

const t = messages('json-to-typescript', en);

type T =
  | { k: 'prim'; n: 'string' | 'number' | 'boolean' | 'null' }
  | { k: 'arr'; of: T | null }
  | { k: 'obj'; f: Map<string, { t: T; opt: boolean }> }
  | { k: 'union'; ts: T[] };

function infer(v: unknown): T {
  if (v === null) return { k: 'prim', n: 'null' };
  if (Array.isArray(v)) return { k: 'arr', of: v.length ? v.map(infer).reduce(merge) : null };
  if (typeof v === 'object') return { k: 'obj', f: new Map(Object.entries(v as object).map(([k, x]) => [k, { t: infer(x), opt: false }])) };
  return { k: 'prim', n: typeof v as 'string' | 'number' | 'boolean' };
}

const flat = (t: T): T[] => (t.k === 'union' ? t.ts : [t]);
function merge(a: T, b: T): T {
  if (a.k === 'obj' && b.k === 'obj') {
    const f = new Map<string, { t: T; opt: boolean }>();
    for (const [k, x] of a.f) { const y = b.f.get(k); f.set(k, y ? { t: merge(x.t, y.t), opt: x.opt || y.opt } : { ...x, opt: true }); }
    for (const [k, y] of b.f) if (!a.f.has(k)) f.set(k, { ...y, opt: true });
    return { k: 'obj', f };
  }
  if (a.k === 'arr' && b.k === 'arr') return { k: 'arr', of: a.of && b.of ? merge(a.of, b.of) : a.of ?? b.of };
  if (a.k === 'prim' && b.k === 'prim' && a.n === b.n) return a;
  // Union: merge members of the same kind (two object shapes become one with optional keys).
  const ts: T[] = [];
  for (const t of [...flat(a), ...flat(b)]) {
    const i = ts.findIndex((x) => x.k === t.k && (x.k !== 'prim' || (t.k === 'prim' && x.n === t.n)));
    if (i < 0) ts.push(t); else if (t.k !== 'prim') ts[i] = merge(ts[i], t);
  }
  return ts.length === 1 ? ts[0] : { k: 'union', ts };
}

/** "dirección" is a name in TypeScript too, so letters of every language stay. */
const pascal = (s: string) => (s.normalize('NFC').replace(/[^\p{L}\p{M}\p{Nd}]+(.)?/gu, (_, c) => (c ? c.toUpperCase() : '')).replace(/^./u, (c) => c.toUpperCase()).replace(/^(\p{Nd})/u, '_$1') || 'Item');
const singular = (s: string) => (/ies$/i.test(s) ? s.slice(0, -3) + 'y' : /(ss|us)$/i.test(s) ? s : /s$/i.test(s) ? s.slice(0, -1) : s + 'Item');
const key = (k: string) => (/^[A-Za-z_$][\w$]*$/.test(k) ? k : JSON.stringify(k));

function generate(root: T, rootName: string, style: 'interface' | 'type', readonly: boolean, nullOpt: boolean) {
  const decls: string[] = [];
  const bySig = new Map<string, string>();
  // The root gets the name the person typed, also when a field has the same one.
  const main = pascal(rootName);
  const used = new Set<string>([root.k === 'arr' ? `${main}List` : main]);
  const ro = readonly ? 'readonly ' : '';
  const emit = (t: T | null, hint: string, isRoot = false): string => {
    if (!t) return 'unknown';
    if (t.k === 'prim') return t.n;
    if (t.k === 'arr') { const inner = emit(t.of, singular(hint)); return /[|&]/.test(inner) ? `(${inner})[]` : `${inner}[]`; }
    if (t.k === 'union') return t.ts.map((x) => emit(x, hint)).join(' | ');
    const lines = [...t.f].map(([k, { t: ft, opt }]) => {
      let typ = emit(ft, pascal(k));
      let o = opt;
      if (nullOpt && ft.k === 'union' && ft.ts.some((x) => x.k === 'prim' && x.n === 'null')) { o = true; }
      if (nullOpt && ft.k === 'prim' && ft.n === 'null') { o = true; typ = 'unknown'; }
      return `  ${ro}${key(k)}${o ? '?' : ''}: ${typ};`;
    });
    const body = lines.join('\n');
    const known = bySig.get(body);
    if (known && !isRoot) return known;
    let name = pascal(hint);
    if (!isRoot) for (let i = 2; used.has(name); i++) name = pascal(hint) + i;
    used.add(name);
    bySig.set(body, name);
    decls.push(style === 'interface' ? `export interface ${name} {\n${body}\n}` : `export type ${name} = {\n${body}\n};`);
    return name;
  };
  const top = emit(root, rootName, root.k === 'obj');
  if (root.k !== 'obj') decls.push(`export type ${main}${root.k === 'arr' ? 'List' : ''} = ${top};`);
  return decls.reverse().join('\n\n');
}

const SAMPLE = `{
  "id": 42,
  "name": "Ada Lovelace",
  "email": "ada@example.com",
  "active": true,
  "tags": ["admin", "beta"],
  "address": { "city": "London", "postcode": "W1" },
  "orders": [
    { "id": "A1", "total": 19.5, "items": [{ "sku": "X", "qty": 1 }] },
    { "id": "A2", "total": 7, "coupon": "SPRING", "items": [] }
  ],
  "manager": null
}`;

export default function JsonToTypescript() {
  const [input, setInput] = useState(SAMPLE);
  const [name, setName] = useState('User');
  const [style, setStyle] = useState<'interface' | 'type'>('interface');
  const [readonly, setReadonly] = useState(false);
  const [nullOpt, setNullOpt] = useState(false);
  const { out, error } = useMemo(() => {
    if (!input.trim()) return { out: '', error: '' };
    try { return { out: generate(infer(JSON.parse(input)), name || 'Root', style, readonly, nullOpt), error: '' }; }
    catch (e) { return { out: '', error: jsonProblem(input, (e as Error).message) }; }
  }, [input, name, style, readonly, nullOpt]);

  return (
    <Stack>
      <Row align="center">
        <Fixed width={160}><input type="text" value={name} onChange={(e) => setName(e.target.value)} aria-label={t('rootName')} placeholder={t('rootName')} /></Fixed>
        <Segmented value={style} onChange={setStyle} options={[{ value: 'interface', label: 'interface' }, { value: 'type', label: 'type' }]} /> {/* text-ok: keywords */}
        <Checkbox label="readonly" checked={readonly} onChange={(e) => setReadonly(e.target.checked)} /> {/* text-ok: a keyword */}
        <Checkbox label={t('nullOptional')} checked={nullOpt} onChange={(e) => setNullOpt(e.target.checked)} />
        <span className="shrink push"><Row><Button compact disabled={!!error || !input.trim()} onClick={() => openInTool('json-schema-validator', toolsConfig().href({ tool: 'json-schema-validator' }), [new File([input], 'samples.json', { type: 'application/json' })])}>{t('makeSchema')}</Button><CopyButton text={out} /></Row></span>
      </Row>
      <Grid2>
        <div><label htmlFor="j2t-in">JSON</label><textarea className="u-minh-400" id="j2t-in" value={input} onChange={(e) => setInput(e.target.value)} spellCheck={false} /></div>
        <div><label htmlFor="j2t-out">{'TypeScript' /* text-ok: a name */}</label>{error ? <p className="error output">{error}</p> : <textarea className="u-minh-400" id="j2t-out" readOnly value={out} spellCheck={false} />}</div>
      </Grid2>
      <Note>{t('note')}</Note>
    </Stack>
  );
}
