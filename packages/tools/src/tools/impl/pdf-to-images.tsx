import { useEffect, useRef, useState } from 'react';
import { downloadBlob, Dropzone, formatBytes, Segmented } from '../../components/ui';
import { baseName, canvasToBlob, loadPdfLib, openPdf, renderPage, zipFiles } from '../../lib/pdf';
import { Button, Fixed, Panel, Row, Stack } from '../../components/ds';

type Fmt = 'png' | 'jpg';
interface Out { page: number; blob: Blob; url: string; w: number; h: number }

export default function PdfToImages() {
  const [file, setFile] = useState<File | null>(null);
  const [fmt, setFmt] = useState<Fmt>('png');
  const [dpi, setDpi] = useState('150');
  const [outs, setOuts] = useState<Out[]>([]);
  const [progress, setProgress] = useState('');
  const [error, setError] = useState('');
  const token = useRef(0);

  useEffect(() => () => outs.forEach((o) => URL.revokeObjectURL(o.url)), [outs]);

  const pick = (files: File[]) => {
    const f = files.find((x) => x.type === 'application/pdf' || /\.pdf$/i.test(x.name));
    if (f) { setFile(f); setOuts([]); setError(''); }
  };

  const convert = async () => {
    if (!file) return;
    const t = ++token.current;
    setError(''); setOuts([]);
    try {
      const data = await file.arrayBuffer();
      await loadPdfLib(data);
      const doc = await openPdf(data);
      const results: Out[] = [];
      for (let i = 1; i <= doc.numPages; i++) {
        if (t !== token.current) return;
        setProgress(`Rendering page ${i} of ${doc.numPages}…`);
        const c = await renderPage(doc, i, Number(dpi) / 72);
        const blob = await canvasToBlob(c, fmt === 'png' ? 'image/png' : 'image/jpeg', 0.9);
        results.push({ page: i, blob, url: URL.createObjectURL(blob), w: c.width, h: c.height });
        setOuts([...results]);
      }
      await doc.close();
    } catch (e) { setError((e as Error).message); }
    setProgress('');
  };

  const name = (o: Out) => `${baseName(file!.name)}-page-${String(o.page).padStart(3, '0')}.${fmt}`;
  const downloadAll = async () => {
    const files = await Promise.all(outs.map(async (o) => ({ name: name(o), data: new Uint8Array(await o.blob.arrayBuffer()) })));
    downloadBlob(await zipFiles(files), `${baseName(file!.name)}-images.zip`);
  };

  return (
    <Stack>
      <Dropzone accept="application/pdf,.pdf" multiple={false} onFiles={pick}>
        {file ? <><b>{file.name}</b> · {formatBytes(file.size)} — drop another to replace</> : <>Drop a PDF here, or <u>browse</u></>}
      </Dropzone>
      <Row>
        <Fixed><label>Format</label><Segmented value={fmt} onChange={(v) => { setFmt(v); setOuts([]); }} options={[{ value: 'png', label: 'PNG' }, { value: 'jpg', label: 'JPG' }]} /></Fixed>
        <Fixed><label>Resolution</label><Segmented value={dpi} onChange={(v) => { setDpi(v); setOuts([]); }} options={[{ value: '72', label: '72 DPI' }, { value: '150', label: '150 DPI' }, { value: '300', label: '300 DPI' }]} /></Fixed>
        <Button variant="primary" disabled={!file || !!progress} onClick={convert}>{progress || 'Convert'}</Button>
        {outs.length > 1 && !progress && <Button onClick={downloadAll}>Download all (ZIP)</Button>}
      </Row>
      {error && <p className="error">{error}</p>}
      {outs.length > 0 && (
        <div className="u-d-grid-cols-repeat-auto-fill-minmax-160px-1fr-gap-0_75rem">
          {outs.map((o) => (
            <Panel className="u-p-8-ta-center" key={o.page}>
              <img className="u-w-100pc-h-180-fit-contain-bg-color-paper-r-4" src={o.url} alt={`Page ${o.page}`} />
              <div className="small muted">Page {o.page} · {o.w}×{o.h} · {formatBytes(o.blob.size)}</div>
              <Button className="u-mt-6" onClick={() => downloadBlob(o.blob, name(o))}>Download</Button>
            </Panel>
          ))}
        </div>
      )}
    </Stack>
  );
}
