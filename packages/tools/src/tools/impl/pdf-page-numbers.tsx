import { useEffect, useState } from 'react';
import type { PDFDocument, PDFPage } from 'pdf-lib';
import Icon from '../../components/Icon';
import { downloadBlob, Dropzone, formatBytes, Segmented } from '../../components/ui';
import { baseName, loadPdfLib, pdfBlob } from '../../lib/pdf';
import { drawTextVisual, hexToRgb, previewPage, visualSize } from '../../lib/pdf-stamp';
import { prepareText } from '../../lib/pdf-fonts';
import { Button, Checkbox, Fixed, Grid2, Row, Stack } from '../../components/ds';

type V = 'top' | 'bottom';
type H = 'left' | 'center' | 'right';
const FORMATS = ['{n}', 'Page {n}', 'Page {n} of {total}', '{n} / {total}', '- {n} -'];

interface Opts { v: V; h: H; format: string; start: number; size: number; margin: number; skipFirst: boolean; color: string; bold: boolean }

async function stamp(doc: PDFDocument, pages: PDFPage[], o: Opts, firstIndex: number, total: number) {
  const numbered = total - (o.skipFirst ? 1 : 0);
  for (let k = 0; k < pages.length; k++) {
    const idx = firstIndex + k;
    if (o.skipFirst && idx === 0) continue;
    const n = o.start + idx - (o.skipFirst ? 1 : 0);
    const text = o.format.replaceAll('{n}', String(n)).replaceAll('{total}', String(o.start + numbered - 1));
    const prepared = await prepareText(doc, text, { bold: o.bold });
    const { w, h } = visualSize(pages[k]);
    const tw = prepared.width(o.size);
    const x = o.h === 'left' ? o.margin : o.h === 'right' ? w - o.margin - tw : (w - tw) / 2;
    const y = o.v === 'bottom' ? o.margin : h - o.margin - o.size * 0.75;
    await drawTextVisual(pages[k], prepared, { x, y, size: o.size, color: hexToRgb(o.color) });
  }
}

export default function PdfPageNumbers() {
  const [file, setFile] = useState<File | null>(null);
  const [src, setSrc] = useState<PDFDocument | null>(null);
  const [o, setO] = useState<Opts>({ v: 'bottom', h: 'center', format: 'Page {n} of {total}', start: 1, size: 11, margin: 28, skipFirst: false, color: '#333333', bold: false });
  const [custom, setCustom] = useState(false);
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

  const total = src?.getPageCount() ?? 0;
  const previewIdx = o.skipFirst && total > 1 ? 1 : 0;

  useEffect(() => {
    if (!src) return;
    let url = '';
    let live = true;
    const t = setTimeout(async () => {
      try {
        url = await previewPage(src, previewIdx, (doc, pages) => stamp(doc, pages, o, previewIdx, total));
        if (live) { setPreview(url); setError(''); } else URL.revokeObjectURL(url);
      } catch (e) { if (live) setError((e as Error).message); }
    }, 250);
    return () => { live = false; clearTimeout(t); };
  }, [src, o, previewIdx, total]);
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);

  const save = async () => {
    if (!file) return;
    setBusy(true); setError('');
    try {
      const doc = await loadPdfLib(await file.arrayBuffer());
      await stamp(doc, doc.getPages(), o, 0, doc.getPageCount());
      downloadBlob(pdfBlob(await doc.save()), `${baseName(file.name)}-numbered.pdf`);
    } catch (e) { setError((e as Error).message); }
    setBusy(false);
  };

  return (
    <Stack>
      <Dropzone accept="application/pdf,.pdf" multiple={false} onFiles={load}>
        {file ? <><b>{file.name}</b> · {formatBytes(file.size)} · {total} pages — drop another to replace</> : <>Drop a PDF here, or <u>browse</u></>}
      </Dropzone>
      {error && <p className="error">{error}</p>}
      {src && (
        <Grid2 top>
          <Stack>
            <Row>
              <Fixed><label>Position</label><Segmented<V> value={o.v} onChange={(v) => set('v', v)} options={[{ value: 'top', label: 'Top' }, { value: 'bottom', label: 'Bottom' }]} /></Fixed>
              <Fixed><label>&nbsp;</label><Segmented<H> value={o.h} onChange={(v) => set('h', v)} options={[{ value: 'left', label: 'Left' }, { value: 'center', label: 'Center' }, { value: 'right', label: 'Right' }]} /></Fixed>
            </Row>
            <div>
              <label htmlFor="pn-format">Format</label>
              <select id="pn-format" value={custom ? 'custom' : o.format} onChange={(e) => { const c = e.target.value === 'custom'; setCustom(c); if (!c) set('format', e.target.value); }}>
                {FORMATS.map((f) => <option key={f} value={f}>{f.replace('{n}', '3').replace('{total}', '12')}</option>)}
                <option value="custom">Custom…</option>
              </select>
            </div>
            {custom && (
              <div>
                <label htmlFor="pn-custom">Custom format: {'{n}'} is the page number, {'{total}'} the last one</label>
                <input id="pn-custom" type="text" value={o.format} onChange={(e) => set('format', e.target.value)} placeholder="पृष्ठ {n} / {total}" />
              </div>
            )}
            <Row>
              <div><label>Start at</label><input type="number" min={0} value={o.start} onChange={(e) => set('start', Number(e.target.value) || 0)} /></div>
              <div><label>Size: {o.size}pt</label><input type="range" min={6} max={24} value={o.size} onChange={(e) => set('size', Number(e.target.value))} /></div>
              <div><label>Margin: {o.margin}pt</label><input type="range" min={8} max={72} value={o.margin} onChange={(e) => set('margin', Number(e.target.value))} /></div>
            </Row>
            <Row align="center">
              <Checkbox label="Skip the first page (cover)" checked={o.skipFirst} onChange={(e) => set('skipFirst', e.target.checked)} />
              <Checkbox label="Bold" checked={o.bold} onChange={(e) => set('bold', e.target.checked)} />
              <label className="check shrink">Color <input type="color" value={o.color} onChange={(e) => set('color', e.target.value)} className="color-sm" /></label>
            </Row>
            <Button className="u-self-flex-start" variant="primary" disabled={busy} onClick={save}><Icon name="download" size={15} />{busy ? 'Numbering…' : `Number ${total} pages`}</Button>
          </Stack>
          <div className="panel center-text">
            <label>Preview · page {previewIdx + 1}</label>
            {preview ? <img className="u-maxw-100pc-maxh-460-shadow-shadow-md" src={preview} alt="Preview of the numbered page" /> : <p className="muted">Rendering…</p>}
          </div>
        </Grid2>
      )}
    </Stack>
  );
}
