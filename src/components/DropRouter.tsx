import { useEffect, useRef, useState } from 'react';
import { pickTools, type ToolName } from '../../design-system/components/catalog';
import { clearKeptFiles, handOffTo, keepFiles, keptFiles } from '@pshetye/tools/lib/handoff';
import { FIRST, routeFor, type Kind } from '../lib/file-tools';
import { link, toolPath } from '../../design-system/components/links';
import { messages } from '@pshetye/tools/i18n';
import en from '../i18n/en/drop';

const t = messages('drop', en);
/**
 * "Drop a file": suggests the tools that take it. The dropped files are kept in this browser for
 * 10 minutes (@pshetye/tools lib/handoff, IndexedDB, never uploaded): choosing a tool opens them
 * there, and coming back here within the 10 minutes offers them again for another tool. After
 * that they're deleted, and this says so.
 */
type Hit = { name: string; kind: Kind; items: ToolName[]; files: File[]; expiresAt: number };

function describe(files: File[], expiresAt: number): Hit {
  const f = files[0];
  const r = routeFor(f);
  return { name: files.length > 1 ? t('files', { n: files.length }) : f.name, kind: r.kind, items: pickTools(r.slugs), files, expiresAt };
}

const kept = (ms: number) => { const n = Math.ceil(ms / 60000); return n <= 1 ? t('keptBriefly') : t('kept', { n }); };

export default function DropRouter() {
  const [over, setOver] = useState(false);
  const [hit, setHit] = useState<Hit | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [all, setAll] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  // Coming back within 10 minutes: offer the kept files again.
  useEffect(() => { keptFiles().then((k) => k && setHit(describe(k.files, k.expiresAt))); }, []);

  // Countdown, and deletion right on time while this page is open.
  useEffect(() => {
    if (!hit) return;
    const tick = setInterval(() => setNow(Date.now()), 15_000);
    const end = setTimeout(async () => {
      await clearKeptFiles();
      setHit(null);
      setNote(t('timeUp', { name: hit.name }));
    }, Math.max(0, hit.expiresAt - Date.now()));
    return () => { clearInterval(tick); clearTimeout(end); };
  }, [hit]);

  const route = async (list?: FileList | null) => {
    const files = [...(list ?? [])];
    if (!files.length) return;
    setNote(null);
    try { await keepFiles(files); } catch { /* tools then open empty */ }
    // One clock reading: two could differ by a millisecond, and 10 minutes + 1 ms reads as 11.
    const start = Date.now();
    setNow(start);
    setAll(false);
    setHit(describe(files, start + 10 * 60 * 1000));
  };
  // Hand the kept files to the chosen tool, then go there. A new tab or window gets them too.
  const open = async (e: React.MouseEvent<HTMLAnchorElement>, slug: string) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) { void handOffTo(slug); return; }
    e.preventDefault();
    const href = e.currentTarget.href;
    await handOffTo(slug);
    location.href = href;
  };
  const forget = async (msg: string | null) => { await clearKeptFiles(); setHit(null); setNote(msg); };

  return (
    <div className="tb-drop" data-over={over || undefined}
      onDragOver={(e) => { e.preventDefault(); setOver(true); }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => { e.preventDefault(); setOver(false); route(e.dataTransfer.files); }}>
      {!hit ? (
        <>
          <button type="button" className="tb-drop-btn" onClick={() => input.current?.click()}>
            <b>{t('drop')}</b>
            <span>{t('dropHint')}</span>
          </button>
          {note && <p className="tb-drop-note" role="status">{note}</p>}
        </>
      ) : (
        <div className="tb-drop-hit" aria-live="polite">
          <p>{t.rich(`${hit.files.length > 1 ? 'many' : 'one'}${hit.kind}`, { b: (c) => <b>{c}</b> }, { name: hit.name })}</p>
          <div className="tb-drop-list">
            {(all ? hit.items : hit.items.slice(0, FIRST)).map((x) => <a key={x.slug} className={`tb-drop-tool cat-${x.category}`} {...link(toolPath(x.slug))} onClick={(e) => open(e, x.slug)}><span className="tb-swatch" aria-hidden="true" />{x.name}</a>)}
            {!all && hit.items.length > FIRST && <button type="button" className="btn ghost tb-drop-more" onClick={() => setAll(true)}>{t('more', { n: hit.items.length - FIRST })}</button>}
          </div>
          <p className="tb-drop-note">{kept(hit.expiresAt - now)}</p>
          <div className="row">
            <button type="button" className="btn ghost" onClick={() => forget(null)}>{t('another')}</button>
            <button type="button" className="btn ghost" onClick={() => forget(t('removed', { name: hit.name }))}>{t('forget')}</button>
          </div>
        </div>
      )}
      <input ref={input} type="file" hidden multiple onChange={(e) => route(e.target.files)} />
    </div>
  );
}
