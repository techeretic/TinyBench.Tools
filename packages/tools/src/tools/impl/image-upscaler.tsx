import { useEffect, useRef, useState } from 'react';
import ModelPanel from '../../components/ModelPanel';
import { Button, Dropzone, ErrorText, Meter, Note, Panel, Row, Segmented, Slider, Stack, downloadBlob, formatBytes } from '../../components/ds';
import { MARKS, tu } from '../../components/ui';
import { messages } from '../../i18n';
import en from '../../i18n/en/image-upscaler';
import modelEn from '../../i18n/en/ai-model';
import { ModelSession, useModel } from '../../lib/ai-runtime';
import { encodeCanvas, EXT, renameExt, type OutType } from '../../lib/image';
import { fixed } from '../../lib/bytes';
import { handOffFiles } from '../../lib/handoff';
import { toolsConfig } from '../../config';
import { Stopped } from '../../lib/stopped';
import { UPSCALE_MODELS, memoryMessage, plan, upscale, type UpscaleKind } from '../../lib/upscale';

const t = messages('image-upscaler', en);
const tm = messages('ai-model', modelEn);

type Scale = '2' | '4';
type View = 'fit' | 'actual';
interface Source { file: File; bitmap: ImageBitmap; url: string }
interface Result { canvas: HTMLCanvasElement; url: string; seconds: number; capped: boolean; gpu: boolean }

export default function ImageUpscaler() {
  const [kind, setKind] = useState<UpscaleKind>('photo');
  const model = useModel(UPSCALE_MODELS[kind].id);
  const [scale, setScale] = useState<Scale>('4');
  const [src, setSrc] = useState<Source | null>(null);
  const [busy, setBusy] = useState('');
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState('');
  const [result, setResult] = useState<Result | null>(null);
  const [compare, setCompare] = useState(50);
  const [view, setView] = useState<View>('fit');
  const [fmt, setFmt] = useState<OutType>('image/png');
  const stop = useRef(false);
  const session = useRef<{ id: string; s: ModelSession } | null>(null);

  useEffect(() => () => { session.current?.s.close(); }, []);
  useEffect(() => () => { if (src) { URL.revokeObjectURL(src.url); src.bitmap.close(); } }, [src]);
  useEffect(() => () => { if (result) URL.revokeObjectURL(result.url); }, [result]);

  const load = async (files: File[]) => {
    const f = files.find((x) => x.type.startsWith('image/') || /\.(avif|heic|bmp|gif|webp|png|jpe?g)$/i.test(x.name));
    if (!f) { setError(t('notAnImage')); return; }
    setError(''); setResult(null);
    try {
      const bitmap = await createImageBitmap(f, { imageOrientation: 'from-image' });
      setSrc({ file: f, bitmap, url: URL.createObjectURL(f) });
      setFmt(f.type === 'image/jpeg' ? 'image/jpeg' : f.type === 'image/webp' ? 'image/webp' : 'image/png');
    } catch { setError(t('unreadable')); }
  };

  const p = src ? plan(src.bitmap.width, src.bitmap.height, Number(scale)) : null;

  const run = async () => {
    if (!src || !p) return;
    setError(''); setResult(null); stop.current = false; setProgress(0); setRunning(true);
    const t0 = performance.now();
    try {
      setBusy(tm('starting'));
      if (session.current?.id !== model.spec.id) {
        session.current?.s.close(); session.current = null;
        session.current = { id: model.spec.id, s: await ModelSession.open(model.spec, model.backend!) };
      }
      const s = session.current.s;
      setBusy(t('enlarging', { part: 1, total: p.tiles }));
      const canvas = await upscale(src.bitmap, p, s, (done, total) => {
        setProgress(done / total);
        setBusy(t('enlarging', { part: Math.min(done + 1, total), total }));
      }, () => stop.current);
      const blob = await encodeCanvas(canvas, 'image/png');
      setResult({ canvas, url: URL.createObjectURL(blob), seconds: (performance.now() - t0) / 1000, capped: p.capped, gpu: s.backend === 'webgpu' });
    } catch (e) {
      if (!(e instanceof Stopped)) setError(memoryMessage(e));
      // A failed run can leave the model in a bad state: start fresh next time.
      session.current?.s.close(); session.current = null;
    }
    setBusy(''); setRunning(false);
  };

  const outName = src ? renameExt(src.file.name.replace(/(\.[^.]+)$/, `-${scale}x$1`), EXT[fmt]) : '';
  const save = async () => { if (result) downloadBlob(await encodeCanvas(result.canvas, fmt), outName); };
  const send = async () => {
    if (!result) return;
    setBusy(tu('saving'));
    try {
      await handOffFiles('image-compressor', [new File([await encodeCanvas(result.canvas, fmt)], outName, { type: fmt })]);
      location.href = toolsConfig().href({ tool: 'image-compressor' });
    } catch (e) { setError((e as Error).message); setBusy(''); }
  };

  return (
    <Stack>
      <Panel className="stack">
        <Segmented<UpscaleKind> label={t('kind')} value={kind} onChange={(k) => { setKind(k); setResult(null); }} options={[{ value: 'photo', label: t('photo') }, { value: 'art', label: t('art') }]} />
        <Note>{kind === 'photo'
          ? t('photoNote')
          : t('artNote')}</Note>
        <ModelPanel model={model} />
      </Panel>

      <Dropzone accept="image/*" multiple={false} onFiles={load} sample="small-photo">
        {src ? t.rich('dropAnother', MARKS, { name: src.file.name, w: String(src.bitmap.width), h: String(src.bitmap.height), size: formatBytes(src.file.size) }) : t.rich('drop', MARKS)}
      </Dropzone>
      {error && <ErrorText>{error}</ErrorText>}

      {src && p && (
        <Panel className="stack">
          <Segmented<Scale> label={t('enlargeBy')} value={scale} onChange={(v) => { setScale(v); setResult(null); }} options={[{ value: '2', label: '2×' }, { value: '4', label: '4×' }]} />
          <Note>
            {t.rich('size', MARKS, { w: String(src.bitmap.width), h: String(src.bitmap.height), newW: String(p.outW), newH: String(p.outH), megapixels: fixed((p.outW * p.outH) / 1e6, 1) })}
            {p.capped && ` ${t('capped', { scale })}`}
          </Note>
          <Row spaced>
            <Button variant="primary" icon="ai" disabled={!!busy || model.status !== 'ready'} onClick={run}>{t('run', { scale })}</Button>
            {running && <Button onClick={() => { stop.current = true; }}>{t('stop')}</Button>}
          </Row>
          {model.status !== 'ready' && <Note>{tm('needed')}</Note>}
          {busy && (
            <div className="stack" data-testid="up-progress">
              <Meter value={progress} label={t('progress')} />
              <Note aria-live="polite">{busy}</Note>
            </div>
          )}
        </Panel>
      )}

      {result && src && (
        <Panel result className="stack" data-testid="up-result">
          <Note className="muted small">
            {t(result.gpu ? 'madeGpu' : 'madeCpu', { w: String(result.canvas.width), h: String(result.canvas.height), seconds: fixed(result.seconds, 1) })}
          </Note>
          <Row>
            <Segmented<View> label={t('previewSize')} value={view} onChange={setView} options={[{ value: 'fit', label: t('fit') }, { value: 'actual', label: t('actual') }]} />
          </Row>
          <div className={'up-stage' + (view === 'actual' ? ' up-actual' : '')} tabIndex={view === 'actual' ? 0 : undefined} aria-label={view === 'actual' ? t('scroll') : undefined} role={view === 'actual' ? 'region' : undefined}>
            <div className="up-layers">
              <img className="up-img" src={result.url} alt={t('enlarged', { name: src.file.name })} data-testid="up-preview" />
              <img className="up-img up-before" src={src.url} alt="" aria-hidden="true" style={{ clipPath: `inset(0 ${100 - compare}% 0 0)` }} />
            </div>
          </div>
          <Slider id="up-compare" label={t('compare')} shown={t('originalShare', { percent: compare })} min={0} max={100} value={compare} onValue={setCompare} />
          <Row>
            <Segmented<OutType> label={t('fileFormat')} value={fmt} onChange={setFmt} options={[{ value: 'image/png', label: 'PNG' }, { value: 'image/jpeg', label: 'JPEG' }, { value: 'image/webp', label: 'WebP' }]} />
          </Row>
          <Row>
            <Button variant="primary" icon="download" onClick={save}>{tu('downloadAs', { format: EXT[fmt].toUpperCase() })}</Button>
            <Button icon="arrowRight" disabled={!!busy} onClick={send}>{t('compress')}</Button>
          </Row>
        </Panel>
      )}
    </Stack>
  );
}
