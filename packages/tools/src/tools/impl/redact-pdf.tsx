import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent as RPointerEvent } from 'react';
import { Button, Dropzone, ErrorText, Fixed, IconButton, Note, OkText, Panel, Row, Stack, downloadBlob, formatBytes } from '../../components/ds';
import { baseName, openPdf, pdfBlob, renderPage, type PdfHandle } from '../../lib/pdf';
import { DropText, tu } from '../../components/ui';
import { messages } from '../../i18n';
import en from '../../i18n/en/redact-pdf';
import pdfEn from '../../i18n/en/pdf';
import { boxId, findMatches, redact, type Box } from '../../lib/redact';

const t = messages('redact-pdf', en);
const pdfText = messages('pdf', pdfEn);

const QUALITY = [[150, 'standard'], [220, 'high'], [300, 'print']] as const;
const MIN = 0.004; // smallest box side, as a page fraction

export default function RedactPdf() {
  const [file, setFile] = useState<{ name: string; data: ArrayBuffer } | null>(null);
  const [doc, setDoc] = useState<PdfHandle | null>(null);
  const [pageNo, setPageNo] = useState(1);
  const [img, setImg] = useState<{ url: string; w: number; h: number } | null>(null);
  const [boxes, setBoxes] = useState<Map<number, Box[]>>(new Map());
  const [sel, setSel] = useState<number | null>(null);
  const [query, setQuery] = useState('');
  const [found, setFound] = useState<string>('');
  const [dpi, setDpi] = useState(150);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [result, setResult] = useState<{ size: number; pages: number } | null>(null);
  const stage = useRef<HTMLDivElement>(null);

  /**
   * Opens the first PDF. Another tool (Find Personal Info) can send a box list with it: a
   * `.redact.json` file of { pages: { [page]: [{ x, y, w, h }] } }, placed for review.
   */
  const openFiles = async (fs: File[]) => {
    const pdf = fs.find((f) => f.type === 'application/pdf' || /\.pdf$/i.test(f.name));
    const list = fs.find((f) => /\.redact\.json$/i.test(f.name));
    if (!pdf) { setError(tu('choosePdf')); return; }
    let placed: Map<number, Box[]> | null = null;
    if (list) {
      try {
        const j = JSON.parse(await list.text()) as { pages?: Record<string, { x: number; y: number; w: number; h: number }[]> };
        placed = new Map(Object.entries(j.pages ?? {}).map(([p, bs]) => [Number(p), bs.map((b) => ({ id: boxId(), x: +b.x, y: +b.y, w: +b.w, h: +b.h }))] as [number, Box[]]).filter(([p, bs]) => p > 0 && bs.length));
      } catch { placed = null; }
    }
    await load(pdf, placed);
  };

  const load = async (f: File, placed: Map<number, Box[]> | null = null) => {
    setError(''); setResult(null);
    try {
      const data = await f.arrayBuffer();
      const d = await openPdf(data);
      await doc?.close();
      const n = placed ? [...placed.values()].reduce((k, l) => k + l.length, 0) : 0;
      const first = placed && placed.size ? Math.min(...placed.keys()) : 1;
      setFile({ name: f.name, data }); setDoc(d); setPageNo(first); setBoxes(placed ?? new Map()); setSel(null);
      setFound(n ? t('fromFindPersonalInfo', { n }) : '');
    } catch (e) {
      const msg = String((e as Error).message);
      setError(pdfText(/password/i.test(msg) ? 'locked' : 'damaged'));
    }
  };
  useEffect(() => () => { void doc?.close(); }, [doc]);

  // Render the current page for display.
  useEffect(() => {
    if (!doc) return;
    let cancel = false;
    (async () => {
      const c = await renderPage(doc, pageNo, 1.6);
      if (cancel) return;
      setImg({ url: c.toDataURL('image/png'), w: c.width, h: c.height });
    })();
    return () => { cancel = true; };
  }, [doc, pageNo]);

  const here = boxes.get(pageNo) ?? [];
  const setHere = (list: Box[], p = pageNo) => setBoxes((m) => { const n = new Map(m); if (list.length) n.set(p, list); else n.delete(p); return n; });
  const update = (id: number, patch: Partial<Box>) => setHere(here.map((b) => (b.id === id ? { ...b, ...patch } : b)));
  const remove = (id: number) => { setHere(here.filter((b) => b.id !== id)); setSel(null); };
  const total = [...boxes.values()].reduce((n, l) => n + l.length, 0);
  const pagesWithBoxes = [...boxes.keys()].sort((a, b) => a - b);

  const frac = (e: { clientX: number; clientY: number }) => {
    const r = stage.current!.getBoundingClientRect();
    return { x: Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), y: Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)) };
  };

  /* Draw a new box by dragging on the page */
  const startDraw = (e: RPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    const s = frac(e);
    const id = boxId();
    let cur: Box = { id, x: s.x, y: s.y, w: 0, h: 0 };
    const base = here;
    const el = e.currentTarget;
    el.setPointerCapture(e.pointerId);
    setSel(id);
    const move = (ev: PointerEvent) => {
      const p = frac(ev);
      cur = { id, x: Math.min(s.x, p.x), y: Math.min(s.y, p.y), w: Math.abs(p.x - s.x), h: Math.abs(p.y - s.y) };
      setHere([...base, cur]);
    };
    const up = () => {
      el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', up);
      if (cur.w < MIN || cur.h < MIN) { setHere(base); setSel(null); }
    };
    el.addEventListener('pointermove', move); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
  };

  /* Move a box by dragging it, resize by its corner handle */
  const drag = (e: RPointerEvent<HTMLElement>, b: Box, resize: boolean) => {
    e.stopPropagation(); e.preventDefault();
    setSel(b.id);
    const s = frac(e);
    const el = e.currentTarget;
    el.setPointerCapture(e.pointerId);
    const move = (ev: PointerEvent) => {
      const p = frac(ev);
      const dx = p.x - s.x, dy = p.y - s.y;
      if (resize) update(b.id, { w: Math.max(MIN, Math.min(1 - b.x, b.w + dx)), h: Math.max(MIN, Math.min(1 - b.y, b.h + dy)) });
      else update(b.id, { x: Math.max(0, Math.min(1 - b.w, b.x + dx)), y: Math.max(0, Math.min(1 - b.h, b.y + dy)) });
    };
    const up = () => { el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', up); };
    el.addEventListener('pointermove', move); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
  };

  const onBoxKey = (e: KeyboardEvent<HTMLDivElement>, b: Box) => {
    const step = e.shiftKey ? 0.02 : 0.004;
    const mv: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
    if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); remove(b.id); }
    else if (mv[e.key]) {
      e.preventDefault();
      const [dx, dy] = mv[e.key];
      if (e.altKey) update(b.id, { w: Math.max(MIN, Math.min(1 - b.x, b.w + dx)), h: Math.max(MIN, Math.min(1 - b.y, b.h + dy)) });
      else update(b.id, { x: Math.max(0, Math.min(1 - b.w, b.x + dx)), y: Math.max(0, Math.min(1 - b.h, b.y + dy)) });
    }
  };

  const boxMatches = async () => {
    if (!doc || !query.trim()) return;
    setBusy(t('searching'));
    try {
      const next = new Map(boxes);
      let count = 0;
      const pages: number[] = [];
      for (let p = 1; p <= doc.numPages; p++) {
        const m = await findMatches(doc, p, query);
        if (m.length) { next.set(p, [...(next.get(p) ?? []), ...m]); count += m.length; pages.push(p); }
      }
      setBoxes(next);
      setFound(!count ? t('noMatches') : pages.length === 1 ? t('boxedOnPage', { n: count, page: pages[0] }) : t('boxedOnPages', { n: count, pages: pages.join(', ') }));
      if (pages.length && !pages.includes(pageNo)) setPageNo(pages[0]);
    } finally { setBusy(''); }
  };

  const save = async () => {
    if (!doc || !file) return;
    setBusy(t('preparing')); setError(''); setResult(null);
    try {
      const bytes = await redact(file.data, doc, boxes, dpi, (d, n) => setBusy(t('savingPage', { page: d, total: n })));
      downloadBlob(pdfBlob(bytes), t('fileName', { name: baseName(file.name) }));
      setResult({ size: bytes.length, pages: pagesWithBoxes.length });
    } catch (e) {
      setError((e as Error).message || t('saveFailed'));
    } finally { setBusy(''); }
  };

  if (!doc || !file) {
    return (
      <Stack>
        <Dropzone sample="pdf" accept="application/pdf" multiple onFiles={openFiles}><DropText pdf /></Dropzone>
        {error && <ErrorText>{error}</ErrorText>}
        <Note>{t('intro')}</Note>
      </Stack>
    );
  }

  return (
    <Stack>
      <Panel>
        <Row align="end">
          <div className="u-flex-1">
            <label htmlFor="rd-q">{t('find')}</label>
            <input id="rd-q" type="text" value={query} onChange={(e) => setQuery(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && boxMatches()} placeholder={t('findExample')} />
          </div>
          <Button onClick={boxMatches} disabled={!query.trim() || !!busy}>{t('boxAll')}</Button>
        </Row>
        {found && <p className="note u-mt-6" role="status">{found}</p>}
      </Panel>

      <Row align="center" bar>
        <IconButton icon="chevron-left" label={tu('previousPage')} disabled={pageNo <= 1} onClick={() => { setPageNo(pageNo - 1); setSel(null); }} />
        <span className="shrink" data-testid="rd-page">{tu('pageOf', { page: pageNo, total: doc.numPages })}</span>
        <IconButton icon="chevron-right" label={tu('nextPage')} disabled={pageNo >= doc.numPages} onClick={() => { setPageNo(pageNo + 1); setSel(null); }} />
        <span className="muted shrink">{t('boxes', { n: here.length, total })}</span>
        {here.length > 0 && <Button className="push" onClick={() => { setHere([]); setSel(null); }}>{t('clearPage')}</Button>}
      </Row>

      <div className="rd-wrap">
        <div ref={stage} className="rd-stage" onPointerDown={startDraw} data-testid="rd-stage" aria-label={t('pageLabel', { page: pageNo })}>
          {img && <img src={img.url} alt={tu('page', { page: pageNo })} draggable={false} />}
          {here.map((b) => (
            <div
              key={b.id}
              className={b.id === sel ? 'rd-box sel' : 'rd-box'}
              style={{ left: `${b.x * 100}%`, top: `${b.y * 100}%`, width: `${b.w * 100}%`, height: `${b.h * 100}%` }}
              tabIndex={0}
              role="button"
              aria-label={t('boxLabel')}
              onPointerDown={(e) => drag(e, b, false)}
              onFocus={() => setSel(b.id)}
              onKeyDown={(e) => onBoxKey(e, b)}
            >
              <span className="rd-handle" aria-hidden onPointerDown={(e) => drag(e, b, true)} />
              <button type="button" className="rd-del" aria-label={t('removeBox')} onPointerDown={(e) => e.stopPropagation()} onClick={() => remove(b.id)}>×</button>
            </div>
          ))}
        </div>
      </div>

      {pagesWithBoxes.length > 0 && (
        <Row align="center">
          <span className="muted shrink">{t('pagesWithBoxes')}</span>
          <span className="chips flush shrink">
            {pagesWithBoxes.map((p) => <button key={p} type="button" className="chip" aria-pressed={p === pageNo} aria-label={tu('page', { page: p })} onClick={() => { setPageNo(p); setSel(null); }}>{p}</button>)}
          </span>
        </Row>
      )}

      <Panel result>
        <Row align="end">
          <Fixed width={200}>
            <label htmlFor="rd-dpi">{t('quality')}</label>
            <select id="rd-dpi" value={dpi} onChange={(e) => setDpi(Number(e.target.value))}>
              {QUALITY.map(([v, l]) => <option key={v} value={v}>{t(l, { dpi: v })}</option>)}
            </select>
          </Fixed>
          <Button variant="primary" icon="download" onClick={save} disabled={!total || !!busy}>{busy || t('save')}</Button>
          <Button className="push" onClick={() => { void doc.close(); setDoc(null); setFile(null); setImg(null); }}>{t('another')}</Button>
        </Row>
        <Note>{t('note')}</Note>
        {result && <OkText>{t('saved', { n: result.pages, size: formatBytes(result.size) })}</OkText>}
        {error && <ErrorText>{error}</ErrorText>}
      </Panel>
    </Stack>
  );
}
