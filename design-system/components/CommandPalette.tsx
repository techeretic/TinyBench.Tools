import { useEffect, useMemo, useRef, useState } from 'react';
import { toolsConfig } from '@pshetye/tools/config';
import { prefixOf } from '@pshetye/tools/i18n/languages.js';
import { allTools, categoryName } from './catalog';
import { link, toolPath, POPULAR } from './links';
import { searchTools, searchWords, type SearchItem, type SearchList } from './search';
import { getRecent } from './personal';
import { t as say } from './text';

let list: Promise<SearchList> | undefined;
/** The page's search list, loaded when search is first about to open. Until then, and if it fails, only names are searched. */
export function loadSearch(): Promise<SearchList> {
  return (list ??= fetch(`${prefixOf(toolsConfig().language)}/search.json`).then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status))))).catch((e) => { list = undefined; throw e; }));
}
const byName = (): SearchItem[] => allTools().map((t) => ({ ...t, summary: '', keywords: [] }));

/**
 * Command palette: ⌘K / Ctrl+K or "/" opens it; ↑↓ move; Enter opens; Esc closes.
 * B's interaction in C's look (see components.css .tb-palette).
 */
export default function CommandPalette({ href, popular = POPULAR, request }: { href?: (slug: string) => string; popular?: string[]; request?: { url: string; note: string } }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [q, setQ] = useState('');
  const [sel, setSel] = useState(0);
  // Before anything is typed: recently used tools first, then popular ones.
  const [recent, setRecent] = useState<string[]>([]);
  const start = useMemo(() => [...new Set([...recent, ...popular])].slice(0, 8), [recent, popular]);
  const [items, setItems] = useState(byName);
  const [words, setWords] = useState(() => searchWords('', ''));
  const results = useMemo(() => searchTools(items, q, start, words), [items, q, start, words]);
  const [mac, setMac] = useState(true);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = e.target instanceof HTMLElement && e.target.closest('input, textarea, select, [contenteditable]');
      if ((e.key === 'k' && (e.metaKey || e.ctrlKey)) || (e.key === '/' && !typing)) {
        e.preventDefault();
        open();
      }
    };
    const open = () => { setMac(document.documentElement.dataset.keys !== 'ctrl'); setRecent(getRecent()); ref.current?.showModal(); loadSearch().then((l) => { setItems(l.items); setWords(searchWords(l.skip, l.same)); }, () => { /* names only */ }); };
    const onOpen = open;
    window.addEventListener('keydown', onKey);
    window.addEventListener('tb:search', onOpen);
    return () => { window.removeEventListener('keydown', onKey); window.removeEventListener('tb:search', onOpen); };
  }, []);

  useEffect(() => setSel(0), [q]);

  const to = (slug: string) => (href ? { href: href(slug) } : link(toolPath(slug)));
  const go = (t?: SearchItem) => { if (t) location.href = to(t.slug).href; };
  const onInputKey = (e: React.KeyboardEvent) => {
    if (e.nativeEvent.isComposing) return; // Enter picks a word in Chinese, Japanese and Korean input
    if (e.key === 'ArrowDown') { e.preventDefault(); setSel((i) => Math.min(i + 1, results.length - 1)); }
    if (e.key === 'ArrowUp') { e.preventDefault(); setSel((i) => Math.max(i - 1, 0)); }
    if (e.key === 'Enter') { e.preventDefault(); go(results[sel]); }
  };

  return (
    <dialog ref={ref} className="tb-palette" aria-label={say('searchTools')} onClick={(e) => e.target === ref.current && ref.current?.close()}>
      <div className="tb-palette-input">
        <label htmlFor="tb-q" className="tb-eyebrow">{say('find')}</label>
        <input id="tb-q" autoFocus value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={onInputKey}
          placeholder={say('searchHint')} role="combobox" aria-expanded="true" aria-controls="tb-results"
          aria-activedescendant={results[sel] ? `tb-r-${results[sel].slug}` : undefined} autoComplete="off" spellCheck={false} />
        <button type="button" className="tb-palette-close" aria-label={say('close')} onClick={() => ref.current?.close()}>
          <span className="kbd" aria-hidden="true">esc</span>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.25" aria-hidden="true"><path d="M5 5l14 14M19 5L5 19" /></svg>
        </button>
      </div>
      <ul id="tb-results" className="tb-palette-list" role="listbox">
        {results.map((t, i) => (
          <li key={t.slug} id={`tb-r-${t.slug}`} role="option" aria-selected={i === sel}
            className={`tb-palette-item cat-${t.category}`} onMouseEnter={() => setSel(i)} onClick={() => go(t)}>
            <span className="tb-swatch" aria-hidden="true" />
            <span><b>{t.name}{'hrefLang' in to(t.slug) && <span className="tb-in-english"> {say('inEnglish')}</span>}</b><small>{t.summary}</small></span>
            <span className="tb-cat-name">{categoryName(t.category)}</span>
          </li>
        ))}
        {!results.length && (
          <li className="tb-palette-item">
            <span>{say('noMatch', { q })}{request && <> <a href={request.url} target="_blank" rel="noopener noreferrer" data-testid="request-tool">{say('requestTool')}</a><small>{request.note}</small></>}</span>
          </li>
        )}
      </ul>
      <div className="tb-palette-foot"><span>{say('keyMove')}</span><span>{say('keyOpen')}</span><span>{say('keyClose')}</span><span>{mac ? say('keySearch') : say('keySearch').replace('⌘K', 'Ctrl K')}</span></div>
    </dialog>
  );
}

/** A button that opens the palette (header or side panel). */
export function SearchButton({ label = say('findTool') }: { label?: string }) {
  return (
    <button type="button" className="tb-search" onPointerEnter={() => { loadSearch().catch(() => {}); }} onClick={() => window.dispatchEvent(new Event('tb:search'))}>
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
      <span className="tb-search-label">{label}</span><span className="kbd tb-key-mac">⌘K</span><span className="kbd tb-key-ctrl">Ctrl K</span>
    </button>
  );
}
