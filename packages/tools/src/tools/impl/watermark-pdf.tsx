import { useEffect, useState } from 'react';
import type { PDFDocument } from 'pdf-lib';
import Icon from '../../components/Icon';
import { downloadBlob, DropText, Dropzone, Segmented, tu } from '../../components/ui';
import { baseName, loadPdfLib, pdfBlob } from '../../lib/pdf';
import { previewPage } from '../../lib/pdf-stamp';
import { stampWatermark, watermarkPdf, type WatermarkLayout, type WatermarkOpts } from '../../lib/pdf-steps';
import { Button, Checkbox, Fixed, Grid2, Row, Stack } from '../../components/ds';
import { messages } from '../../i18n';
import en from '../../i18n/en/watermark-pdf';

const t = messages('watermark-pdf', en);

type Layout = WatermarkLayout;
type Opts = WatermarkOpts;

export default function WatermarkPdf() {
  const [file, setFile] = useState<File | null>(null);
  const [src, setSrc] = useState<PDFDocument | null>(null);
  const [o, setO] = useState<Opts>(() => ({ text: t('confidential'), size: 60, color: '#d63031', opacity: 0.25, angle: 45, layout: 'center', bold: true }));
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
    const timer = setTimeout(async () => {
      try {
        const url = await previewPage(src, 0, (doc, pages) => stampWatermark(doc, pages, o));
        if (live) { setPreview(url); setError(''); } else URL.revokeObjectURL(url);
      } catch (e) { if (live) setError((e as Error).message); }
    }, 250);
    return () => { live = false; clearTimeout(timer); };
  }, [src, o]);
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);

  const save = async () => {
    if (!file) return;
    setBusy(true); setError('');
    try {
      downloadBlob(pdfBlob(await watermarkPdf(await file.arrayBuffer(), o)), t('fileName', { name: baseName(file.name) }));
    } catch (e) { setError((e as Error).message); }
    setBusy(false);
  };

  return (
    <Stack>
      <Dropzone sample="pdf" accept="application/pdf,.pdf" multiple={false} onFiles={load}>
        <DropText file={file} pdf />
      </Dropzone>
      {error && <p className="error">{error}</p>}
      {src && (
        <Grid2 top>
          <Stack>
            <Row>
              <div><label>{t('text')}</label><input type="text" value={o.text} onChange={(e) => set('text', e.target.value)} maxLength={80} /></div>
            </Row>
            <div className="chips flush">
              {(['confidential', 'draft', 'copy', 'sample', 'doNotCopy'] as const).map((k) => (
                <button key={k} type="button" className="chip" onClick={() => set('text', t(k))}>{t(k)}</button>
              ))}
            </div>
            <Row>
              <Fixed><label>{t('layout')}</label><Segmented<Layout> value={o.layout} onChange={(v) => set('layout', v)} options={[{ value: 'center', label: t('centered') }, { value: 'tile', label: t('tiled') }]} /></Fixed>
              <Fixed><label>{t('angle')}</label><Segmented value={String(o.angle)} onChange={(v) => set('angle', Number(v))} options={[{ value: '0', label: '0°' }, { value: '45', label: '45°' }, { value: '-45', label: '−45°' }, { value: '90', label: '90°' }]} /></Fixed>
            </Row>
            <Row>
              <div><label>{tu('sizePt', { size: o.size })}</label><input type="range" min={12} max={140} value={o.size} onChange={(e) => set('size', Number(e.target.value))} /></div>
              <div><label>{t('opacity', { percent: Math.round(o.opacity * 100) })}</label><input type="range" min={0.05} max={1} step={0.05} value={o.opacity} onChange={(e) => set('opacity', Number(e.target.value))} /></div>
            </Row>
            <Row align="center">
              <label className="check shrink">{tu('color')} <input type="color" value={o.color} onChange={(e) => set('color', e.target.value)} className="color-sm" /></label>
              <Checkbox label={tu('bold')} checked={o.bold} onChange={(e) => set('bold', e.target.checked)} />
            </Row>
            <Button className="u-self-flex-start" variant="primary" disabled={busy || !o.text.trim()} onClick={save}><Icon name="download" size={15} />{busy ? t('saving') : t('save', { n: src.getPageCount() })}</Button>
          </Stack>
          <div className="panel center-text">
            <label>{tu('previewPage', { page: 1 })}</label>
            {preview ? <img className="u-maxw-100pc-maxh-460-shadow-shadow-md" src={preview} alt={t('preview')} /> : <p className="muted">{tu('rendering')}</p>}
          </div>
        </Grid2>
      )}
    </Stack>
  );
}
