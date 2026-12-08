import { useRef, useState } from 'react';
import Icon from '../../components/Icon';
import { downloadBlob, Dropzone, formatBytes } from '../../components/ui';
import { baseName, canvasToBlob, loadPdfLib, openPdf, pdfBlob, renderPage } from '../../lib/pdf';
import { Button, Row, Stack } from '../../components/ds';

export default function RotatePdf() {
  const [file, setFile] = useState<File | null>(null);
  const [rots, setRots] = useState<number[]>([]);
  const [thumbs, setThumbs] = useState<Record<number, string>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const token = useRef(0);

  const load = async (files: File[]) => {
    const f = files.find((x) => x.type === 'application/pdf' || /\.pdf$/i.test(x.name));
    if (!f) return;
    const t = ++token.current;
    setError(''); setThumbs({}); setRots([]);
    try {
      const data = await f.arrayBuffer();
      await loadPdfLib(data);
      const doc = await openPdf(data);
      setFile(f);
      setRots(Array(doc.numPages).fill(0));
      for (let i = 1; i <= doc.numPages && t === token.current; i++) {
        const page = await doc.getPage(i);
        const scale = 140 / Math.max(page.getViewport({ scale: 1 }).width, page.getViewport({ scale: 1 }).height);
        const url = URL.createObjectURL(await canvasToBlob(await renderPage(doc, i, scale), 'image/jpeg', 0.8));
        setThumbs((m) => ({ ...m, [i - 1]: url }));
      }
      await doc.close();
    } catch (e) { setError((e as Error).message); setFile(null); }
  };

  const turn = (i: number, by: number) => setRots((r) => r.map((v, j) => (j === i ? (v + by + 360) % 360 : v)));
  const all = (by: number) => setRots((r) => r.map((v) => (v + by + 360) % 360));
  const changed = rots.filter(Boolean).length;

  const save = async () => {
    if (!file) return;
    setBusy(true); setError('');
    try {
      const { degrees } = await import('pdf-lib');
      const doc = await loadPdfLib(await file.arrayBuffer());
      doc.getPages().forEach((p, i) => { if (rots[i]) p.setRotation(degrees((p.getRotation().angle + rots[i]) % 360)); });
      downloadBlob(pdfBlob(await doc.save()), `${baseName(file.name)}-rotated.pdf`);
    } catch (e) { setError((e as Error).message); }
    setBusy(false);
  };

  return (
    <Stack>
      <Dropzone accept="application/pdf,.pdf" multiple={false} onFiles={load}>
        {file ? <><b>{file.name}</b> · {formatBytes(file.size)} — drop another to replace</> : <>Drop a PDF here, or <u>browse</u></>}
      </Dropzone>
      {error && <p className="error">{error}</p>}
      {rots.length > 0 && (
        <>
          <Row align="center">
            <Button onClick={() => all(-90)}>↺ All left</Button>
            <Button onClick={() => all(90)}>↻ All right</Button>
            <Button onClick={() => all(180)}>Flip all 180°</Button>
            <Button variant="ghost" disabled={!changed} onClick={() => setRots(rots.map(() => 0))}>Reset</Button>
            <span className="muted small">Click a page to turn it 90°. {changed} of {rots.length} pages rotated.</span>
            <Button className="u-ml-auto" variant="primary" disabled={!changed || busy} onClick={save}><Icon name="download" size={15} />{busy ? 'Saving…' : 'Save rotated PDF'}</Button>
          </Row>
          <div className="page-grid">
            {rots.map((r, i) => (
              <button key={i} type="button" className={'page-thumb' + (r ? ' turned' : '')} onClick={() => turn(i, 90)}
                onContextMenu={(e) => { e.preventDefault(); turn(i, -90); }} aria-label={`Page ${i + 1}, rotated ${r} degrees. Click to rotate.`}>
                <span className="frame">{thumbs[i] ? <img src={thumbs[i]} alt="" style={{ transform: `rotate(${r}deg)` }} /> : <span className="muted">…</span>}</span>
                <span>Page {i + 1}{r ? ` · ${r}°` : ''}</span>
              </button>
            ))}
          </div>
        </>
      )}
    </Stack>
  );
}
