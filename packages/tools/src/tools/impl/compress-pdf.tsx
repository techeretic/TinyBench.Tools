import { useState } from 'react';
import Icon from '../../components/Icon';
import { downloadBlob, Dropzone, formatBytes, SizeResult } from '../../components/ui';
import { baseName, canvasToBlob, loadPdfLib, openPdf, pdfBlob, renderPage } from '../../lib/pdf';
import { Button, Row, Stack } from '../../components/ds';
import { toolsConfig } from '../../config';

type Level = 'lossless' | 'balanced' | 'strong' | 'extreme';
const LEVELS: { id: Level; name: string; note: string; dpi?: number; q?: number }[] = [
  { id: 'lossless', name: 'Lossless', note: 'Rewrites the file structure. Text stays selectable. Small savings.' },
  { id: 'balanced', name: 'Balanced', note: 'Pages become 150 DPI images. Good for scans and photos.', dpi: 150, q: 0.72 },
  { id: 'strong', name: 'Strong', note: '110 DPI images. Smaller, still readable on screen.', dpi: 110, q: 0.6 },
  { id: 'extreme', name: 'Extreme', note: '72 DPI images. Smallest; text may get fuzzy.', dpi: 72, q: 0.5 },
];

export default function CompressPdf() {
  const [file, setFile] = useState<File | null>(null);
  const [level, setLevel] = useState<Level>('balanced');
  const [gray, setGray] = useState(false);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [result, setResult] = useState<{ blob: Blob; level: Level } | null>(null);

  const pick = (files: File[]) => {
    const f = files.find((x) => x.type === 'application/pdf' || /\.pdf$/i.test(x.name));
    if (f) { setFile(f); setResult(null); setError(''); }
  };

  const run = async () => {
    if (!file) return;
    setError(''); setResult(null);
    const cfg = LEVELS.find((l) => l.id === level)!;
    try {
      const data = await file.arrayBuffer();
      const src = await loadPdfLib(data);
      let bytes: Uint8Array;
      if (!cfg.dpi) {
        setBusy('Rewriting…');
        src.setProducer(toolsConfig().siteName);
        bytes = await src.save({ useObjectStreams: true });
      } else {
        const { PDFDocument } = await import('pdf-lib');
        const doc = await openPdf(data);
        const out = await PDFDocument.create();
        for (let i = 1; i <= doc.numPages; i++) {
          setBusy(`Compressing page ${i} of ${doc.numPages}…`);
          const page = await doc.getPage(i);
          const vp = page.getViewport({ scale: 1, rotation: page.rotate });
          const canvas = await renderPage(doc, i, cfg.dpi / 72);
          if (gray) {
            const ctx = canvas.getContext('2d')!;
            ctx.globalCompositeOperation = 'saturation';
            ctx.fillStyle = '#000';
            ctx.fillRect(0, 0, canvas.width, canvas.height);
          }
          const jpg = await out.embedJpg(await (await canvasToBlob(canvas, 'image/jpeg', cfg.q)).arrayBuffer());
          out.addPage([vp.width, vp.height]).drawImage(jpg, { x: 0, y: 0, width: vp.width, height: vp.height });
        }
        await doc.close();
        bytes = await out.save({ useObjectStreams: true });
      }
      setResult({ blob: pdfBlob(bytes), level });
    } catch (e) { setError((e as Error).message); }
    setBusy('');
  };

  const saved = result && file ? 1 - result.blob.size / file.size : 0;

  return (
    <Stack>
      <Dropzone accept="application/pdf,.pdf" multiple={false} onFiles={pick}>
        {file ? <><b>{file.name}</b> · {formatBytes(file.size)} — drop another to replace</> : <>Drop a PDF here, or <u>browse</u></>}
      </Dropzone>
      <div className="u-d-grid-cols-repeat-auto-fit-minmax-200px-1fr-gap-0_75rem">
        {LEVELS.map((l) => (
          <button key={l.id} type="button" className={'panel' + (level === l.id ? ' active' : '')} onClick={() => { setLevel(l.id); setResult(null); }}
            style={{ textAlign: 'left', cursor: 'pointer', font: 'inherit', color: 'inherit', outline: level === l.id ? '2px solid var(--cat)' : undefined, padding: '0.6rem 0.75rem' }}>
            <b>{l.name}</b>
            <div className="small muted">{l.note}</div>
          </button>
        ))}
      </div>
      {level !== 'lossless' && (
        <>
          <label className="check"><input type="checkbox" checked={gray} onChange={(e) => { setGray(e.target.checked); setResult(null); }} /> Convert to grayscale (even smaller)</label>
          <p className="muted small">Note: image-based levels make text unselectable and remove links and form fields.</p>
        </>
      )}
      <Row>
        <Button variant="primary" disabled={!file || !!busy} onClick={run}>{busy || 'Compress PDF'}</Button>
      </Row>
      {error && <p className="error">{error}</p>}
      {result && file && (
        <>
          <SizeResult key={result.blob.size + result.level} before={file.size} after={result.blob.size}>
            <Button variant="primary" onClick={() => downloadBlob(result.blob, `${baseName(file.name)}-compressed.pdf`)}><Icon name="download" size={15} />Download</Button>
          </SizeResult>
          {saved <= 0.02 && <p className="muted small">This PDF is already well optimized at this level. {result.level === 'lossless' ? 'Try Balanced or Strong.' : 'Try a stronger level, or keep the original.'}</p>}
        </>
      )}
    </Stack>
  );
}
