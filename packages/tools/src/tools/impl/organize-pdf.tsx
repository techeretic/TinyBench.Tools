import { useRef, useState } from 'react';
import { downloadBlob, Dropzone, formatBytes } from '../../components/ui';
import { baseName, canvasToBlob, loadPdfLib, openPdf, pdfBlob, renderPage } from '../../lib/pdf';
import { Button, Panel, Row, Stack } from '../../components/ds';

interface Page { id: number; src: number; rot: number; sel: boolean }

export default function OrganizePdf() {
  const [file, setFile] = useState<File | null>(null);
  const [pages, setPages] = useState<Page[]>([]);
  const [thumbs, setThumbs] = useState<Record<number, string>>({});
  const [drag, setDrag] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const loadToken = useRef(0);

  const load = async (files: File[]) => {
    const f = files.find((x) => x.type === 'application/pdf' || /\.pdf$/i.test(x.name));
    if (!f) return;
    const token = ++loadToken.current;
    setError(''); setThumbs({}); setPages([]);
    try {
      const data = await f.arrayBuffer();
      await loadPdfLib(data); // fail early on encrypted/broken files
      const doc = await openPdf(data);
      setFile(f);
      setPages(Array.from({ length: doc.numPages }, (_, i) => ({ id: i, src: i, rot: 0, sel: false })));
      for (let i = 1; i <= doc.numPages; i++) {
        if (token !== loadToken.current) break;
        const page = await doc.getPage(i);
        const scale = 160 / page.getViewport({ scale: 1 }).width;
        const url = URL.createObjectURL(await canvasToBlob(await renderPage(doc, i, scale), 'image/jpeg', 0.8));
        setThumbs((t) => ({ ...t, [i - 1]: url }));
      }
      await doc.close();
    } catch (e) { setError((e as Error).message); setFile(null); }
  };

  const update = (id: number, fn: (p: Page) => Page | null) =>
    setPages((cur) => cur.flatMap((p) => (p.id === id ? (fn(p) ? [fn(p)!] : []) : [p])));
  const move = (from: number, to: number) => {
    if (to < 0 || to >= pages.length || from === to) return;
    const next = [...pages];
    const [x] = next.splice(from, 1);
    next.splice(to, 0, x);
    setPages(next);
  };
  const selected = pages.filter((p) => p.sel);

  const save = async (only: Page[], suffix: string) => {
    if (!file) return;
    setBusy(true); setError('');
    try {
      const { PDFDocument, degrees } = await import('pdf-lib');
      const src = await loadPdfLib(await file.arrayBuffer());
      const out = await PDFDocument.create();
      const copied = await out.copyPages(src, only.map((p) => p.src));
      copied.forEach((pg, i) => {
        if (only[i].rot) pg.setRotation(degrees((pg.getRotation().angle + only[i].rot) % 360));
        out.addPage(pg);
      });
      downloadBlob(pdfBlob(await out.save()), `${baseName(file.name)}-${suffix}.pdf`);
    } catch (e) { setError((e as Error).message); }
    setBusy(false);
  };

  return (
    <Stack>
      <Dropzone accept="application/pdf,.pdf" multiple={false} onFiles={load}>
        {file ? <><b>{file.name}</b> · {formatBytes(file.size)} — drop another to replace</> : <>Drop a PDF here, or <u>browse</u></>}
      </Dropzone>
      {error && <p className="error">{error}</p>}
      {pages.length > 0 && (
        <>
          <Row>
            <span className="muted">{pages.length} pages · {selected.length} selected · drag to reorder</span>
            <Button onClick={() => setPages(pages.map((p) => ({ ...p, sel: selected.length < pages.length })))}>{selected.length < pages.length ? 'Select all' : 'Select none'}</Button>
            <Button onClick={() => setPages(pages.map((p) => ((selected.length ? p.sel : true) ? { ...p, rot: (p.rot + 90) % 360 } : p)))}>↻ Rotate {selected.length ? 'selected' : 'all'}</Button>
            <Button disabled={!selected.length || selected.length === pages.length} onClick={() => setPages(pages.filter((p) => !p.sel))}>🗑 Delete selected</Button>
          </Row>
          <div className="u-d-grid-cols-repeat-auto-fill-minmax-190px-1fr-gap-0_75rem">
            {pages.map((p, i) => (
              <Panel
                key={p.id}
                draggable
                onDragStart={() => setDrag(i)}
                onDragOver={(e) => { e.preventDefault(); if (drag !== null && drag !== i) { move(drag, i); setDrag(i); } }}
                onDragEnd={() => setDrag(null)}
                style={{ padding: 8, cursor: 'grab', opacity: drag === i ? 0.4 : 1, outline: p.sel ? '2px solid var(--color-accent)' : undefined, textAlign: 'center' }}
              >
                <div className="u-h-180-d-flex-items-center-justify-center-cur-pointer" onClick={() => update(p.id, (x) => ({ ...x, sel: !x.sel }))}>
                  {thumbs[p.src]
                    ? <img src={thumbs[p.src]} alt={`Page ${p.src + 1}`} draggable={false} style={{ maxWidth: '100%', maxHeight: p.rot % 180 ? 130 : 180, transform: `rotate(${p.rot}deg)`, transition: 'transform .2s', boxShadow: 'var(--shadow-sm)', background: 'var(--color-paper)' }} />
                    : <span className="muted small">Rendering…</span>}
                </div>
                <Row className="u-justify-center-gap-4-mt-6-items-center">
                  <input type="checkbox" className="shrink" checked={p.sel} onChange={() => update(p.id, (x) => ({ ...x, sel: !x.sel }))} aria-label={`Select page ${p.src + 1}`} />
                  <span className="small shrink u-minw-28">{i + 1}</span>
                  <button className="btn ghost shrink compact" onClick={() => move(i, i - 1)} disabled={i === 0} aria-label="Move left">←</button>
                  <button className="btn ghost shrink compact" onClick={() => move(i, i + 1)} disabled={i === pages.length - 1} aria-label="Move right">→</button>
                  <button className="btn ghost shrink compact" onClick={() => update(p.id, (x) => ({ ...x, rot: (x.rot + 90) % 360 }))} aria-label="Rotate">↻</button>
                  <button className="btn ghost shrink compact" onClick={() => pages.length > 1 && update(p.id, () => null)} disabled={pages.length === 1} aria-label="Delete">✕</button>
                </Row>
                {p.src !== i && <div className="small muted">was page {p.src + 1}</div>}
              </Panel>
            ))}
          </div>
          <Row>
            <Button variant="primary" disabled={busy} onClick={() => save(pages, 'organized')}>{busy ? 'Saving…' : 'Save PDF'}</Button>
            <Button disabled={busy || !selected.length} onClick={() => save(selected, 'extracted')}>Extract {selected.length || ''} selected page{selected.length === 1 ? '' : 's'}</Button>
            <Button variant="ghost" onClick={() => setPages(pages.map((p) => ({ ...p, rot: 0, sel: false })).sort((a, b) => a.src - b.src))}>Reset order</Button>
          </Row>
        </>
      )}
    </Stack>
  );
}
