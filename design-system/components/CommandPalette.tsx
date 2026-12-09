import { useEffect, useMemo, useRef, useState } from 'react';
import { tools, categoryById, type ToolMeta } from '@pshetye/tools';
import { toolHref, POPULAR } from './links';
import { getRecent } from './personal';

/** Rank tools for a query: name prefix > name contains > keyword > summary. Empty query = popular first. */
export function searchTools(q: string, popular: string[] = []): ToolMeta[] {
  const s = q.trim().toLowerCase();
  if (!s) return popular.map((slug) => tools.find((t) => t.slug === slug)).filter((t): t is ToolMeta => !!t);
  const score = (t: ToolMeta) => {
    const n = t.name.toLowerCase();
    if (n.startsWith(s)) return 0;
    if (n.includes(s)) return 1;
    if (t.keywords?.some((k) => k.toLowerCase().startsWith(s))) return 2;
    if (t.summary.toLowerCase().includes(s)) return 3;
    return 9;
  };
  return tools.map((t) => [score(t), t] as const).filter(([sc]) => sc < 9).sort((a, b) => a[0] - b[0]).map(([, t]) => t).slice(0, 8);
}

/**
 * Command palette: ⌘K / Ctrl+K or "/" opens it; ↑↓ move; Enter opens; Esc closes.
 * B's interaction in C's look (see components.css .tb-palette).
 */
export default function CommandPalette({ href = toolHref, popular = POPULAR, request }: { href?: (slug: string) => string; popular?: string[]; request?: { url: string; note: string } }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [q, setQ] = useState('');
  const [sel, setSel] = useState(0);
  // Before anything is typed: recently used tools first, then popular ones.
  const [recent, setRecent] = useState<string[]>([]);
  const start = useMemo(() => [...new Set([...recent, ...popular])].slice(0, 8), [recent, popular]);
  const results = useMemo(() => searchTools(q, start), [q, start]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = e.target instanceof HTMLElement && e.target.closest('input, textarea, select, [contenteditable]');
      if ((e.key === 'k' && (e.metaKey || e.ctrlKey)) || (e.key === '/' && !typing)) {
        e.preventDefault();
        open();
      }
    };
    const open = () => { setRecent(getRecent()); ref.current?.showModal(); };
    const onOpen = open;
    window.addEventListener('keydown', onKey);
    window.addEventListener('tb:search', onOpen);
    return () => { window.removeEventListener('keydown', onKey); window.removeEventListener('tb:search', onOpen); };
  }, []);

  useEffect(() => setSel(0), [q]);

  const go = (t?: ToolMeta) => { if (t) location.href = href(t.slug); };
  const onInputKey = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setSel((i) => Math.min(i + 1, results.length - 1)); }
    if (e.key === 'ArrowUp') { e.preventDefault(); setSel((i) => Math.max(i - 1, 0)); }
    if (e.key === 'Enter') { e.preventDefault(); go(results[sel]); }
  };

  return (
    <dialog ref={ref} className="tb-palette" aria-label="Search tools" onClick={(e) => e.target === ref.current && ref.current?.close()}>
      <div className="tb-palette-input">
        <label htmlFor="tb-q" className="tb-eyebrow">Find</label>
        <input id="tb-q" autoFocus value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={onInputKey}
          placeholder="What do you need to do?" role="combobox" aria-expanded="true" aria-controls="tb-results"
          aria-activedescendant={results[sel] ? `tb-r-${results[sel].slug}` : undefined} autoComplete="off" spellCheck={false} />
        <span className="kbd">esc</span>
      </div>
      <ul id="tb-results" className="tb-palette-list" role="listbox">
        {results.map((t, i) => (
          <li key={t.slug} id={`tb-r-${t.slug}`} role="option" aria-selected={i === sel}
            className={`tb-palette-item cat-${t.category}`} onMouseEnter={() => setSel(i)} onClick={() => go(t)}>
            <span className="tb-swatch" aria-hidden="true" />
            <span><b>{t.name}</b><small>{t.summary}</small></span>
            <span className="tb-cat-name">{categoryById.get(t.category)?.name}</span>
          </li>
        ))}
        {!results.length && (
          <li className="tb-palette-item">
            <span>No tool matches “{q}”.{request && <> <a href={request.url} target="_blank" rel="noopener noreferrer" data-testid="request-tool">Request a tool</a><small>{request.note}</small></>}</span>
          </li>
        )}
      </ul>
      <div className="tb-palette-foot"><span>↑↓ move</span><span>↵ open</span><span>esc close</span><span>/ or ⌘K opens this</span></div>
    </dialog>
  );
}

/** A button that opens the palette (header or side panel). */
export function SearchButton({ label = 'Find a tool' }: { label?: string }) {
  return (
    <button type="button" className="tb-search" onClick={() => window.dispatchEvent(new Event('tb:search'))}>
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
      {label}<span className="kbd">⌘K</span>
    </button>
  );
}
