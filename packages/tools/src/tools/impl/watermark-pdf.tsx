import { useEffect, useState } from 'react';
import type { PDFDocument, PDFPage } from 'pdf-lib';
import Icon from '../../components/Icon';
import { downloadBlob, Dropzone, formatBytes, Segmented } from '../../components/ui';
import { baseName, loadPdfLib, pdfBlob } from '../../lib/pdf';
import { drawTextVisual, hexToRgb, previewPage, visualSize } from '../../lib/pdf-stamp';
import { prepareText } from '../../lib/pdf-fonts';
import { Button, Checkbox, Fixed, Grid2, Row, Stack } from '../../components/ds';

type Layout = 'center' | 'tile';
interface Opts { text: string; size: number; color: string; opacity: number; angle: number; layout: Layout; bold: boolean }

async function stamp(doc: PDFDocument, pages: PDFPage[], o: Opts) {
  if (!o.text.trim()) return;
  const text = await prepareText(doc, o.text, { bold: o.bold });
  const tw = text.width(o.size);
  const th = o.size * 0.7; // approx. cap height
  const a = (o.angle * Math.PI) / 180;
  // Offset from the text's centre to its baseline start, rotated with the text.
  const ox = -tw / 2 * Math.cos(a) + th / 2 * Math.sin(a);
  const oy = -tw / 2 * Math.sin(a) - th / 2 * Math.cos(a);
  for (const page of pages) {
    const { w, h } = visualSize(page);
    const centres: [number, number][] = [];
    if (o.layout === 'center') centres.push([w / 2, h / 2]);
    else {
      const stepX = Math.max(tw * Math.abs(Math.cos(a)) + o.size * 2, o.size * 4);
      const stepY = Math.max(tw * Math.abs(Math.sin(a)) + o.size * 2.5, o.size * 3);
      for (let y = stepY / 2, row = 0; y < h + stepY; y += stepY, row++)
        for (let x = (row % 2 ? stepX / 2 : 0); x < w + stepX; x += stepX) centres.push([x, y]);
    }
    for (const [cx, cy] of centres) {
      await drawTextVisual(page, text, { x: cx + ox, y: cy + oy, size: o.size, color: hexToRgb(o.color), opacity: o.opacity, angle: o.angle });
    }
  }
}

export default function WatermarkPdf() {
  const [file, setFile] = useState<File | null>(null);
  const [src, setSrc] = useState<PDFDocument | null>(null);
  const [o, setO] = useState<Opts>({ text: 'CONFIDENTIAL', size: 60, color: '#d63031', opacity: 0.25, angle: 45, layout: 'center', bold: true });
  const [preview, setPreview] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const set = <K extends keyof Opts>(k: K, v: Opts[K]) => setO((cur) => ({ ...cur, [k]: v }));

  const load = async (files: File[]) => {
    const f = files.find((x) => x.type === 'application/pdf' || /\.pdf$/i.test(x.name));
    if (!f) return;
    setError('');
    try { setSrc(await loadPdfLib(await f.arrayBuffer())); setFile(f); } catch (e) { setError((e as Error).message); }
  };

  useEffect(() => {
    if (!src) return;
    let live = true;
    const t = setTimeout(async () => {
      try {
        const url = await previewPage(src, 0, (doc, pages) => stamp(doc, pages, o));
        if (live) { setPreview(url); setError(''); } else URL.revokeObjectURL(url);
      } catch (e) { if (live) setError((e as Error).message); }
    }, 250);
    return () => { live = false; clearTimeout(t); };
  }, [src, o]);
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);

  const save = async () => {
    if (!file) return;
    setBusy(true); setError('');
    try {
      const doc = await loadPdfLib(await file.arrayBuffer());
      await stamp(doc, doc.getPages(), o);
      downloadBlob(pdfBlob(await doc.save()), `${baseName(file.name)}-watermarked.pdf`);
    } catch (e) { setError((e as Error).message); }
    setBusy(false);
  };

  return (
    <Stack>
      <Dropzone accept="application/pdf,.pdf" multiple={false} onFiles={load}>
        {file ? <><b>{file.name}</b> · {formatBytes(file.size)} — drop another to replace</> : <>Drop a PDF here, or <u>browse</u></>}
      </Dropzone>
      {error && <p className="error">{error}</p>}
      {src && (
        <Grid2 top>
          <Stack>
            <Row>
              <div><label>Watermark text</label><input type="text" value={o.text} onChange={(e) => set('text', e.target.value)} maxLength={80} /></div>
            </Row>
            <div className="chips flush">
              {['CONFIDENTIAL', 'DRAFT', 'COPY', 'SAMPLE', 'DO NOT COPY'].map((t) => (
                <button key={t} type="button" className="chip" onClick={() => set('text', t)}>{t}</button>
              ))}
            </div>
            <Row>
              <Fixed><label>Layout</label><Segmented<Layout> value={o.layout} onChange={(v) => set('layout', v)} options={[{ value: 'center', label: 'Centered' }, { value: 'tile', label: 'Tiled' }]} /></Fixed>
              <Fixed><label>Angle</label><Segmented value={String(o.angle)} onChange={(v) => set('angle', Number(v))} options={[{ value: '0', label: '0°' }, { value: '45', label: '45°' }, { value: '-45', label: '−45°' }, { value: '90', label: '90°' }]} /></Fixed>
            </Row>
            <Row>
              <div><label>Size: {o.size}pt</label><input type="range" min={12} max={140} value={o.size} onChange={(e) => set('size', Number(e.target.value))} /></div>
              <div><label>Opacity: {Math.round(o.opacity * 100)}%</label><input type="range" min={0.05} max={1} step={0.05} value={o.opacity} onChange={(e) => set('opacity', Number(e.target.value))} /></div>
            </Row>
            <Row align="center">
              <label className="check shrink">Color <input type="color" value={o.color} onChange={(e) => set('color', e.target.value)} className="color-sm" /></label>
              <Checkbox label="Bold" checked={o.bold} onChange={(e) => set('bold', e.target.checked)} />
            </Row>
            <Button className="u-self-flex-start" variant="primary" disabled={busy || !o.text.trim()} onClick={save}><Icon name="download" size={15} />{busy ? 'Stamping…' : `Watermark ${src.getPageCount()} pages`}</Button>
          </Stack>
          <div className="panel center-text">
            <label>Preview · page 1</label>
            {preview ? <img className="u-maxw-100pc-maxh-460-shadow-shadow-md" src={preview} alt="Preview of the watermarked page" /> : <p className="muted">Rendering…</p>}
          </div>
        </Grid2>
      )}
    </Stack>
  );
}
