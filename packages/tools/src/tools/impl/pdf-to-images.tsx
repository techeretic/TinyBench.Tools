import { useEffect, useRef, useState } from 'react';
import { downloadBlob, DropText, Dropzone, formatBytes, Segmented, tu } from '../../components/ui';
import { baseName, zipFiles } from '../../lib/pdf';
import { pdfToImages, type ImageFormat } from '../../lib/pdf-steps';
import { Button, Fixed, Panel, Row, Stack } from '../../components/ds';
import { messages } from '../../i18n';
import en from '../../i18n/en/pdf-to-images';

const t = messages('pdf-to-images', en);

type Fmt = ImageFormat;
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
    const run = ++token.current;
    setError(''); setOuts([]);
    try {
      const rendered = await pdfToImages(await file.arrayBuffer(), fmt, Number(dpi), (page, total) => setProgress(t('rendering', { page, total })), () => run !== token.current);
      setOuts(rendered.map((r) => ({ page: r.page, blob: r.blob, url: URL.createObjectURL(r.blob), w: r.width, h: r.height })));
    } catch (e) { setError((e as Error).message); }
    setProgress('');
  };

  const name = (o: Out) => t('pageFile', { name: baseName(file!.name), page: String(o.page).padStart(3, '0'), format: fmt });
  const downloadAll = async () => {
    const files = await Promise.all(outs.map(async (o) => ({ name: name(o), data: new Uint8Array(await o.blob.arrayBuffer()) })));
    downloadBlob(await zipFiles(files), t('zipFile', { name: baseName(file!.name) }));
  };

  return (
    <Stack>
      <Dropzone sample="pdf" accept="application/pdf,.pdf" multiple={false} onFiles={pick}>
        <DropText file={file} pdf />
      </Dropzone>
      <Row>
        <Fixed><label>{tu('format')}</label><Segmented value={fmt} onChange={(v) => { setFmt(v); setOuts([]); }} options={[{ value: 'png', label: 'PNG' }, { value: 'jpg', label: 'JPG' }]} /></Fixed>
        <Fixed><label>{tu('resolution')}</label><Segmented value={dpi} onChange={(v) => { setDpi(v); setOuts([]); }} options={['72', '150', '300'].map((v) => ({ value: v, label: tu('dpi', { dpi: v }) }))} /></Fixed>
        <Button variant="primary" disabled={!file || !!progress} onClick={convert}>{progress || t('convert')}</Button>
        {outs.length > 1 && !progress && <Button onClick={downloadAll}>{tu('downloadZip')}</Button>}
      </Row>
      {error && <p className="error">{error}</p>}
      {outs.length > 0 && (
        <div className="u-d-grid-cols-repeat-auto-fill-minmax-160px-1fr-gap-0_75rem">
          {outs.map((o) => (
            <Panel className="u-p-8-ta-center" key={o.page}>
              <img className="u-w-100pc-h-180-fit-contain-bg-color-paper-r-4" src={o.url} alt={tu('page', { page: o.page })} />
              <div className="small muted">{tu('page', { page: o.page })} · {o.w}×{o.h} · {formatBytes(o.blob.size)}</div>
              <Button className="u-mt-6" onClick={() => downloadBlob(o.blob, name(o))}>{tu('download')}</Button>
            </Panel>
          ))}
        </div>
      )}
    </Stack>
  );
}
