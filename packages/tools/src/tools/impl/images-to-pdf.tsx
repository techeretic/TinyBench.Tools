import { useEffect, useState } from 'react';
import SortableList from '../../components/SortableList';
import { downloadBlob, Dropzone, formatBytes, Segmented } from '../../components/ui';
import { canvasToBlob, pdfBlob } from '../../lib/pdf';
import { Button, Fixed, Row, Stack } from '../../components/ds';

interface Item { id: number; file: File; url: string }
type Size = 'fit' | 'a4' | 'letter';
type Orient = 'auto' | 'portrait' | 'landscape';
const SIZES: Record<Exclude<Size, 'fit'>, [number, number]> = { a4: [595.28, 841.89], letter: [612, 792] };
let nextId = 1;

/** Returns JPEG or PNG bytes pdf-lib can embed, converting other formats via canvas. */
async function toEmbeddable(file: File): Promise<{ bytes: ArrayBuffer; kind: 'jpg' | 'png' }> {
  if (file.type === 'image/jpeg') return { bytes: await file.arrayBuffer(), kind: 'jpg' };
  if (file.type === 'image/png') return { bytes: await file.arrayBuffer(), kind: 'png' };
  const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
  const c = document.createElement('canvas');
  c.width = bmp.width; c.height = bmp.height;
  c.getContext('2d')!.drawImage(bmp, 0, 0);
  bmp.close();
  return { bytes: await (await canvasToBlob(c, 'image/jpeg', 0.92)).arrayBuffer(), kind: 'jpg' };
}

export default function ImagesToPdf() {
  const [items, setItems] = useState<Item[]>([]);
  const [size, setSize] = useState<Size>('a4');
  const [orient, setOrient] = useState<Orient>('auto');
  const [margin, setMargin] = useState(24);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => () => items.forEach((i) => URL.revokeObjectURL(i.url)), []); // eslint-disable-line react-hooks/exhaustive-deps

  const add = (files: File[]) => {
    const imgs = files.filter((f) => f.type.startsWith('image/'));
    setItems((cur) => [...cur, ...imgs.map((file) => ({ id: nextId++, file, url: URL.createObjectURL(file) }))]);
  };

  const create = async () => {
    setBusy(true); setError('');
    try {
      const { PDFDocument } = await import('pdf-lib');
      const doc = await PDFDocument.create();
      for (const it of items) {
        const { bytes, kind } = await toEmbeddable(it.file);
        const img = kind === 'jpg' ? await doc.embedJpg(bytes) : await doc.embedPng(bytes);
        const landscape = orient === 'landscape' || (orient === 'auto' && img.width > img.height);
        let pw: number, ph: number;
        if (size === 'fit') { pw = img.width + margin * 2; ph = img.height + margin * 2; }
        else { const [a, b] = SIZES[size]; [pw, ph] = landscape ? [b, a] : [a, b]; }
        const k = Math.min((pw - margin * 2) / img.width, (ph - margin * 2) / img.height, size === 'fit' ? 1 : Infinity);
        const w = img.width * k, h = img.height * k;
        doc.addPage([pw, ph]).drawImage(img, { x: (pw - w) / 2, y: (ph - h) / 2, width: w, height: h });
      }
      downloadBlob(pdfBlob(await doc.save()), 'images.pdf');
    } catch (e) {
      setError('Could not read one of the images: ' + (e as Error).message);
    }
    setBusy(false);
  };

  return (
    <Stack>
      <Dropzone accept="image/*" onFiles={add}>Drop JPG, PNG, or WebP images here, or <u>browse</u></Dropzone>
      {items.length > 0 && (
        <>
          <SortableList items={items} onChange={setItems} getKey={(i) => i.id} render={(it, i) => (
            <div className="u-d-flex-items-center-gap-0_75rem">
              <img className="u-w-44-h-44-fit-cover-r-6" src={it.url} alt="" />
              <div className="u-minw-0">
                <div className="break"><span className="muted">{i + 1}.</span> {it.file.name}</div>
                <div className="small muted">{formatBytes(it.file.size)}</div>
              </div>
            </div>
          )} />
          <Row>
            <Fixed><label>Page size</label><Segmented value={size} onChange={setSize} options={[{ value: 'a4', label: 'A4' }, { value: 'letter', label: 'Letter' }, { value: 'fit', label: 'Fit image' }]} /></Fixed>
            {size !== 'fit' && <Fixed><label>Orientation</label><Segmented value={orient} onChange={setOrient} options={[{ value: 'auto', label: 'Auto' }, { value: 'portrait', label: 'Portrait' }, { value: 'landscape', label: 'Landscape' }]} /></Fixed>}
            <Fixed><label>Margin</label><Segmented value={String(margin)} onChange={(v) => setMargin(Number(v))} options={[{ value: '0', label: 'None' }, { value: '24', label: 'Small' }, { value: '56', label: 'Large' }]} /></Fixed>
          </Row>
          {error && <p className="error">{error}</p>}
          <Row>
            <span className="muted">{items.length} image{items.length > 1 ? 's' : ''} → {items.length} page{items.length > 1 ? 's' : ''}</span>
            <Button variant="primary" disabled={busy} onClick={create}>{busy ? 'Creating…' : 'Create PDF'}</Button>
            <Button onClick={() => setItems([])}>Clear</Button>
          </Row>
        </>
      )}
    </Stack>
  );
}
