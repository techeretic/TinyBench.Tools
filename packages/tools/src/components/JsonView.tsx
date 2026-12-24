import { useMemo, useState, type ReactNode } from 'react';
import { messages } from '../i18n';
import { isRaw } from '../lib/json-exact';
import en from '../i18n/en/data-view';

const t = messages('data-view', en);

/** Foldable JSON tree with search highlighting. Folding uses <details>, so it works with the keyboard. */
export default function JsonView({ value, query = '' }: { value: unknown; query?: string }) {
  const q = query.trim().toLowerCase();
  const matches = useMemo(() => (q ? countMatches(value, q) : 0), [value, q]);
  return (
    <div className="json-view" role="tree" aria-label={t('jsonResponse')}>
      {q && <p className="note json-count" aria-live="polite">{t('matches', { n: matches })}</p>}
      <Node value={value} q={q} depth={0} last />
    </div>
  );
}

function countMatches(v: unknown, q: string): number {
  if (v && typeof v === 'object' && !isRaw(v)) return Object.entries(v).reduce((n, [k, x]) => n + (!Array.isArray(v) && k.toLowerCase().includes(q) ? 1 : 0) + countMatches(x, q), 0);
  return String(JSON.stringify(v)).toLowerCase().includes(q) ? 1 : 0;
}

const contains = (v: unknown, q: string): boolean => !!q && countMatches(v, q) > 0;

function Hl({ text, q }: { text: string; q: string }) {
  if (!q) return <>{text}</>;
  const out: ReactNode[] = [];
  const low = text.toLowerCase();
  let i = 0;
  for (let j = low.indexOf(q); j >= 0; j = low.indexOf(q, i)) {
    out.push(text.slice(i, j), <mark key={j}>{text.slice(j, j + q.length)}</mark>);
    i = j + q.length;
  }
  out.push(text.slice(i));
  return <>{out}</>;
}

const PAGE = 200;

function Node({ k, value, q, depth, last }: { k?: string; value: unknown; q: string; depth: number; last: boolean }) {
  const [shown, setShown] = useState(PAGE);
  const comma = last ? '' : ',';
  const key = k !== undefined ? <><span className="jk"><Hl text={JSON.stringify(k)} q={q} /></span>: </> : null;
  if (value === null || typeof value !== 'object' || isRaw(value)) {
    const kind = value === null ? 'jn' : typeof value === 'string' ? 'js' : typeof value === 'number' || isRaw(value) ? 'jnum' : 'jb';
    return <div className="jrow" role="treeitem">{key}<span className={kind}><Hl text={JSON.stringify(value)} q={q} /></span>{comma}</div>;
  }
  const arr = Array.isArray(value);
  const entries = arr ? (value as unknown[]).map((v, i) => [String(i), v] as const) : Object.entries(value as object);
  const [open, close] = arr ? ['[', ']'] : ['{', '}'];
  if (!entries.length) return <div className="jrow" role="treeitem">{key}{open}{close}{comma}</div>;
  return (
    <details className="jnode" open={depth < 2 || contains(value, q)} role="treeitem">
      <summary>{key}{open}<span className="jsum"> {t(arr ? 'items' : 'keys', { n: entries.length })} {close}{comma}</span></summary>
      <div className="jkids" role="group">
        {entries.slice(0, shown).map(([ck, cv], i) => <Node key={ck} k={arr ? undefined : ck} value={cv} q={q} depth={depth + 1} last={i === entries.length - 1} />)}
        {entries.length > shown && <button type="button" className="btn compact" onClick={() => setShown(shown + PAGE)}>{t('showMore', { more: Math.min(PAGE, entries.length - shown), left: entries.length - shown })}</button>}
      </div>
      <div className="jrow">{close}{comma}</div>
    </details>
  );
}
