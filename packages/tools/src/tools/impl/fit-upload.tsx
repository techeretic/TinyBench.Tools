import { useState } from 'react';
import { Button, Panel, Stack } from '../../components/ds';
import { downloadBlob, Dropzone } from '../../components/ui';
import { encodeCanvas, scaleToCanvas } from '../../lib/image';
import { copyExif, inspect } from '../../lib/metadata';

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
            throw new Error('The exported file did not meet the selected requirements.');
          }
          return { blob, width: decoded.width, height: decoded.height, gps: Boolean(report.gps) };
        } finally { decoded.close(); }
      }
      if (w === 1 && h === 1) throw new Error('Increase the file size limit or remove photo details and try again.');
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
    catch (e) { setError(e instanceof Error ? e.message : 'Could not prepare this photo.'); }
    finally { setBusy(false); }
  }}>
    <fieldset disabled={busy}><legend>JPEG upload requirements</legend><Stack>
      <Dropzone multiple={false} accept="image/*" onFiles={files => { if (!busy && files[0]) { reset(); setFile(files[0]); } }}>
        {file?.name ?? 'Drop a photo here'}, or <u>browse</u>
      </Dropzone>
      <label>Maximum width (px)<input required type="number" min="1" value={width} onChange={e => { reset(); setWidth(e.target.value); }} /></label>
      <label>Maximum height (px, optional)<input type="number" min="1" value={height} onChange={e => { reset(); setHeight(e.target.value); }} /></label>
      <label>File size under (KB, 1 KB = 1000 bytes)<input required type="number" min="0.001" step="0.001" value={kb} onChange={e => { reset(); setKb(e.target.value); }} /></label>
      <label><input type="checkbox" checked={keep} onChange={e => { reset(); setKeep(e.target.checked); }} /> Keep original JPEG EXIF details, including GPS if present</label>
      <Button type="submit" disabled={!file || busy}>{busy ? 'Preparing…' : 'Prepare JPEG'}</Button>
    </Stack></fieldset>
    {error && <p role="alert">{error}</p>}
    {result && file && <Panel><p role="status">{result.width} × {result.height} px · {result.blob.size} bytes · GPS {result.gps ? 'present' : 'absent'}</p>
      <Button type="button" onClick={() => downloadBlob(result.blob, file.name.replace(/\.[^.]+$/, '') + '-upload.jpg')}>Download JPEG</Button>
    </Panel>}
  </form>;
}
