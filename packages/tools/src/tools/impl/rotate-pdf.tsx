import { useRef, useState } from 'react';
import Icon from '../../components/Icon';
import { downloadBlob, DropText, Dropzone, tu } from '../../components/ui';
import { baseName, canvasToBlob, loadPdfLib, openPdf, pdfBlob, renderPage } from '../../lib/pdf';
import { rotatePages } from '../../lib/pdf-steps';
import { Button, Row, Stack } from '../../components/ds';
import { messages } from '../../i18n';
import en from '../../i18n/en/rotate-pdf';

const t = messages('rotate-pdf', en);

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
    const run = ++token.current;
    setError(''); setThumbs({}); setRots([]);
    try {
      const data = await f.arrayBuffer();
      await loadPdfLib(data);
      const doc = await openPdf(data);
      setFile(f);
      setRots(Array(doc.numPages).fill(0));
      for (let i = 1; i <= doc.numPages && run === token.current; i++) {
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
      const doc = await loadPdfLib(await file.arrayBuffer());
      await rotatePages(doc, rots);
      downloadBlob(pdfBlob(await doc.save()), t('fileName', { name: baseName(file.name) }));
    } catch (e) { setError((e as Error).message); }
    setBusy(false);
  };

  return (
    <Stack>
      <Dropzone sample="pdf" accept="application/pdf,.pdf" multiple={false} onFiles={load}>
        <DropText file={file} pdf />
      </Dropzone>
      {error && <p className="error">{error}</p>}
      {rots.length > 0 && (
        <>
          <Row align="center">
            <Button onClick={() => all(-90)}>↺ {t('allLeft')}</Button>
            <Button onClick={() => all(90)}>↻ {t('allRight')}</Button>
            <Button onClick={() => all(180)}>{t('flipAll')}</Button>
            <Button variant="ghost" disabled={!changed} onClick={() => setRots(rots.map(() => 0))}>{tu('reset')}</Button>
            <span className="muted small">{t('hint')} {t('rotated', { changed, total: rots.length })}</span>
            <Button className="u-ml-auto" variant="primary" disabled={!changed || busy} onClick={save}><Icon name="download" size={15} />{busy ? tu('saving') : t('save')}</Button>
          </Row>
          <div className="page-grid">
            {rots.map((r, i) => (
              <button key={i} type="button" className={'page-thumb' + (r ? ' turned' : '')} onClick={() => turn(i, 90)}
                onContextMenu={(e) => { e.preventDefault(); turn(i, -90); }} aria-label={t('pageLabel', { page: i + 1, degrees: r })}>
                <span className="frame">{thumbs[i] ? <img src={thumbs[i]} alt="" style={{ transform: `rotate(${r}deg)` }} /> : <span className="muted">…</span>}</span>
                <span>{tu('page', { page: i + 1 })}{r ? ` · ${r}°` : ''}</span>
              </button>
            ))}
          </div>
        </>
      )}
    </Stack>
  );
}
