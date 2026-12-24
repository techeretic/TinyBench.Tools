import { useState } from 'react';
import { Button, Panel, Stack } from '../../components/ds';
import { downloadBlob, Dropzone, MARKS } from '../../components/ui';
import { encodeCanvas, scaleToCanvas } from '../../lib/image';
import { copyExif, inspect } from '../../lib/metadata';
import { messages } from '../../i18n';
import en from '../../i18n/en/fit-upload';

const t = messages('fit-upload', en);

async function fitPhoto(file: File, width: number, height: number, bytes: number, keepExif: boolean) {
  const image = await createImageBitmap(file, { imageOrientation: 'from-image' });
  try {
    const original = keepExif ? await file.arrayBuffer() : null;
    let scale = Math.min(1, width / image.width, height / image.height);
    while (true) {
      const w = Math.max(1, Math.floor(image.width * scale));
      const h = Math.max(1, Math.floor(image.height * scale));
      const canvas = scaleToCanvas(image, w, h);
      for (const quality of [0.92, 0.82, 0.7, 0.55]) {
        let blob = await encodeCanvas(canvas, 'image/jpeg', quality);
        if (blob.size >= bytes) continue;
        if (original) {
          const data = copyExif(original, new Uint8Array(await blob.arrayBuffer()));
          blob = new Blob([new Uint8Array(data)], { type: 'image/jpeg' });
        }
        if (blob.size >= bytes) continue;
        const report = inspect(await blob.arrayBuffer());
        const decoded = await createImageBitmap(blob);
        try {
          if (report.format !== 'JPEG' || decoded.width > width || decoded.height > height || (!keepExif && report.gps)) {
            throw new Error(t('notMet'));
          }
          return { blob, width: decoded.width, height: decoded.height, gps: Boolean(report.gps) };
        } finally { decoded.close(); }
      }
      if (w === 1 && h === 1) throw new Error(t('tooStrict'));
      scale *= 0.7;
    }
  } finally { image.close(); }
}

export default function FitUpload() {
  const [file, setFile] = useState<File>();
  const [width, setWidth] = useState('1200');
  const [height, setHeight] = useState('');
  const [kb, setKb] = useState('500');
  const [keep, setKeep] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<Awaited<ReturnType<typeof fitPhoto>>>();
  function reset() { setResult(undefined); setError(''); }

  return <form onSubmit={async event => {
    event.preventDefault();
    if (!file || busy) return;
    reset(); setBusy(true);
    try { setResult(await fitPhoto(file, Number(width), height ? Number(height) : Infinity, Number(kb) * 1000, keep)); }
    catch (e) { setError(e instanceof Error ? e.message : t('failed')); }
    finally { setBusy(false); }
  }}>
    <fieldset disabled={busy}><legend>{t('requirements')}</legend><Stack>
      <Dropzone sample="photo" multiple={false} accept="image/*" onFiles={files => { if (!busy && files[0]) { reset(); setFile(files[0]); } }}>
        {file ? t.rich('dropAnother', MARKS, { name: file.name }) : t.rich('drop', MARKS)}
      </Dropzone>
      <label>{t('maxWidth')}<input required type="number" min="1" value={width} onChange={e => { reset(); setWidth(e.target.value); }} /></label>
      <label>{t('maxHeight')}<input type="number" min="1" value={height} onChange={e => { reset(); setHeight(e.target.value); }} /></label>
      <label>{t('maxSize')}<input required type="number" min="0.001" step="0.001" value={kb} onChange={e => { reset(); setKb(e.target.value); }} /></label>
      <label><input type="checkbox" checked={keep} onChange={e => { reset(); setKeep(e.target.checked); }} /> {t('keepExif')}</label>
      <Button type="submit" disabled={!file || busy}>{t(busy ? 'preparing' : 'prepare')}</Button>
    </Stack></fieldset>
    {error && <p role="alert">{error}</p>}
    {result && file && <Panel><p role="status">{t(result.gps ? 'withGps' : 'withoutGps', { w: String(result.width), h: String(result.height), bytes: String(result.blob.size) })}</p>
      <Button type="button" onClick={() => downloadBlob(result.blob, t('file', { name: file.name.replace(/\.[^.]+$/, '') }))}>{t('download')}</Button>
    </Panel>}
  </form>;
}
