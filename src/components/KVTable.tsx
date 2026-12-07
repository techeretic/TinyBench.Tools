import type { ReactNode } from 'react';
import type { KV } from '../lib/api-request';
import Icon from './Icon';

/** Editable key/value rows with an on/off switch each. Always shows one empty row to type into. */
export default function KVTable({ rows, onChange, label, keyPlaceholder = 'Name', valuePlaceholder = 'Value', note, toggles = true, secret }: {
  rows: KV[];
  onChange: (rows: KV[]) => void;
  label: string;
  keyPlaceholder?: string;
  valuePlaceholder?: string;
  /** Extra text under a row (e.g. a warning). */
  note?: (row: KV) => ReactNode;
  toggles?: boolean;
  /** Render the value as a password field when this returns true. */
  secret?: (row: KV) => boolean;
}) {
  const all = [...rows, { on: true, k: '', v: '' }];
  const set = (i: number, patch: Partial<KV>) => {
    const next = all.map((r, j) => (j === i ? { ...r, ...patch } : r));
    onChange(next.filter((r, j) => j < next.length - 1 || r.k || r.v));
  };
  return (
    <div className="kvt" role="table" aria-label={label}>
      {all.map((r, i) => {
        const extra = i < rows.length ? note?.(r) : null;
        const n = i + 1;
        return (
          <div key={i} className={`kvt-row${r.on ? '' : ' off'}`} role="row">
            {toggles && <input type="checkbox" aria-label={`${label} row ${n} on`} checked={r.on} disabled={i === rows.length} onChange={(e) => set(i, { on: e.target.checked })} />}
            <input aria-label={`${label} row ${n} name`} placeholder={keyPlaceholder} value={r.k} spellCheck={false} onChange={(e) => set(i, { k: e.target.value })} />
            <input aria-label={`${label} row ${n} value`} placeholder={valuePlaceholder} value={r.v} spellCheck={false} type={secret?.(r) ? 'password' : 'text'} autoComplete="off" onChange={(e) => set(i, { v: e.target.value })} />
            {i < rows.length
              ? <button type="button" className="btn ghost compact" aria-label={`Remove ${label} row ${n}`} title="Remove" onClick={() => onChange(rows.filter((_, j) => j !== i))}><Icon name="trash" size={15} /></button>
              : <span />}
            {extra && <div className="kvt-note">{extra}</div>}
          </div>
        );
      })}
    </div>
  );
}
