import { useEffect, useState } from 'react';
import type { PDFDocument } from 'pdf-lib';
import Icon from '../../components/Icon';
import { downloadBlob, DropText, Dropzone, formatBytes, Segmented, tu } from '../../components/ui';
import { baseName, loadPdfLib, pdfBlob } from '../../lib/pdf';
import { previewPage } from '../../lib/pdf-stamp';
import { PAGE_NUMBER_FORMATS, pageNumberFormat, pageNumbersPdf, stampPageNumbers, type PageNumberH, type PageNumberV, type PageNumbersOpts } from '../../lib/pdf-steps';
import { Button, Checkbox, Fixed, Grid2, Row, Stack } from '../../components/ds';
import { messages } from '../../i18n';
import en from '../../i18n/en/pdf-page-numbers';

const t = messages('pdf-page-numbers', en);

type V = PageNumberV;
type H = PageNumberH;
type Opts = PageNumbersOpts;

export default function PdfPageNumbers() {
  const [file, setFile] = useState<File | null>(null);
  const [src, setSrc] = useState<PDFDocument | null>(null);
  const [o, setO] = useState<Opts>(() => ({ v: 'bottom', h: 'center', format: pageNumberFormat('Page {n} of {total}'), start: 1, size: 11, margin: 28, skipFirst: false, color: '#333333', bold: false }));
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
    const timer = setTimeout(async () => {
      try {
        url = await previewPage(src, previewIdx, (doc, pages) => stampPageNumbers(doc, pages, o, previewIdx, total));
        if (live) { setPreview(url); setError(''); } else URL.revokeObjectURL(url);
      } catch (e) { if (live) setError((e as Error).message); }
    }, 250);
    return () => { live = false; clearTimeout(timer); };
  }, [src, o, previewIdx, total]);
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);

  const save = async () => {
    if (!file) return;
    setBusy(true); setError('');
    try {
      downloadBlob(pdfBlob(await pageNumbersPdf(await file.arrayBuffer(), o)), t('fileName', { name: baseName(file.name) }));
    } catch (e) { setError((e as Error).message); }
    setBusy(false);
  };

  return (
    <Stack>
      <Dropzone sample="pdf" accept="application/pdf,.pdf" multiple={false} onFiles={load}>
        <DropText file={file} pdf about={file ? `${formatBytes(file.size)} · ${tu('pages', { n: total })}` : undefined} />
      </Dropzone>
      {error && <p className="error">{error}</p>}
      {src && (
        <Grid2 top>
          <Stack>
            <Row>
              <Fixed><label>{t('position')}</label><Segmented<V> value={o.v} onChange={(v) => set('v', v)} options={[{ value: 'top', label: t('top') }, { value: 'bottom', label: t('bottom') }]} /></Fixed>
              <Fixed><label>&nbsp;</label><Segmented<H> value={o.h} onChange={(v) => set('h', v)} options={[{ value: 'left', label: t('left') }, { value: 'center', label: t('center') }, { value: 'right', label: t('right') }]} /></Fixed>
            </Row>
            <div>
              <label htmlFor="pn-format">{tu('format')}</label>
              <select id="pn-format" value={custom ? 'custom' : o.format} onChange={(e) => { const c = e.target.value === 'custom'; setCustom(c); if (!c) set('format', e.target.value); }}>
                {PAGE_NUMBER_FORMATS.map(pageNumberFormat).map((f) => <option key={f} value={f}>{f.replace('{n}', '3').replace('{total}', '12')}</option>)}
                <option value="custom">{t('custom')}</option>
              </select>
            </div>
            {custom && (
              <div>
                <label htmlFor="pn-custom">{t('customLabel', { n: '{n}', total: '{total}' })}</label>
                <input id="pn-custom" type="text" value={o.format} onChange={(e) => set('format', e.target.value)} placeholder="पृष्ठ {n} / {total}" />{/* text-ok: an example in another script, the same in every language */}
              </div>
            )}
            <Row>
              <div><label>{t('start')}</label><input type="number" min={0} value={o.start} onChange={(e) => set('start', Number(e.target.value) || 0)} /></div>
              <div><label>{tu('sizePt', { size: o.size })}</label><input type="range" min={6} max={24} value={o.size} onChange={(e) => set('size', Number(e.target.value))} /></div>
              <div><label>{t('margin', { size: o.margin })}</label><input type="range" min={8} max={72} value={o.margin} onChange={(e) => set('margin', Number(e.target.value))} /></div>
            </Row>
            <Row align="center">
              <Checkbox label={t('skipFirst')} checked={o.skipFirst} onChange={(e) => set('skipFirst', e.target.checked)} />
              <Checkbox label={tu('bold')} checked={o.bold} onChange={(e) => set('bold', e.target.checked)} />
              <label className="check shrink">{tu('color')} <input type="color" value={o.color} onChange={(e) => set('color', e.target.value)} className="color-sm" /></label>
            </Row>
            <Button className="u-self-flex-start" variant="primary" disabled={busy} onClick={save}><Icon name="download" size={15} />{busy ? t('saving') : t('save', { n: total })}</Button>
          </Stack>
          <div className="panel center-text">
            <label>{tu('previewPage', { page: previewIdx + 1 })}</label>
            {preview ? <img className="u-maxw-100pc-maxh-460-shadow-shadow-md" src={preview} alt={t('preview')} /> : <p className="muted">{tu('rendering')}</p>}
          </div>
        </Grid2>
      )}
    </Stack>
  );
}
