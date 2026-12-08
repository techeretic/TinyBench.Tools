import { useEffect, useRef, useState } from 'react';
import ModelPanel from '../../components/ModelPanel';
import { Button, Dropzone, ErrorText, Meter, Note, Panel, Row, Segmented, Slider, Stack, downloadBlob, formatBytes } from '../../components/ds';
import { ModelSession, useModel } from '../../lib/ai-runtime';
import { encodeCanvas, EXT, renameExt, type OutType } from '../../lib/image';
import { handOffFiles } from '../../lib/handoff';
import { toolsConfig } from '../../config';
import { UPSCALE_MODELS, memoryMessage, plan, upscale, type UpscaleKind } from '../../lib/upscale';

type Scale = '2' | '4';
type View = 'fit' | 'actual';
interface Source { file: File; bitmap: ImageBitmap; url: string }
interface Result { canvas: HTMLCanvasElement; url: string; seconds: number; capped: boolean; backend: string }

const mp = (w: number, h: number) => `${((w * h) / 1e6).toFixed(1)} MP`;

export default function ImageUpscaler() {
  const [kind, setKind] = useState<UpscaleKind>('photo');
  const model = useModel(UPSCALE_MODELS[kind].id);
  const [scale, setScale] = useState<Scale>('4');
  const [src, setSrc] = useState<Source | null>(null);
  const [busy, setBusy] = useState('');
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
    if (!f) { setError('Choose an image file.'); return; }
    setError(''); setResult(null);
    try {
      const bitmap = await createImageBitmap(f, { imageOrientation: 'from-image' });
      setSrc({ file: f, bitmap, url: URL.createObjectURL(f) });
      setFmt(f.type === 'image/jpeg' ? 'image/jpeg' : f.type === 'image/webp' ? 'image/webp' : 'image/png');
    } catch { setError('Couldn’t read that image.'); }
  };

  const p = src ? plan(src.bitmap.width, src.bitmap.height, Number(scale)) : null;

  const run = async () => {
    if (!src || !p) return;
    setError(''); setResult(null); stop.current = false; setProgress(0);
    const t0 = performance.now();
    try {
      setBusy('Starting the model…');
      if (session.current?.id !== model.spec.id) {
        session.current?.s.close(); session.current = null;
        session.current = { id: model.spec.id, s: await ModelSession.open(model.spec, model.backend!) };
      }
      const s = session.current.s;
      setBusy(`Enlarging: part 1 of ${p.tiles}…`);
      const canvas = await upscale(src.bitmap, p, s, (done, total) => {
        setProgress(done / total);
        setBusy(`Enlarging: part ${Math.min(done + 1, total)} of ${total}…`);
      }, () => stop.current);
      const blob = await encodeCanvas(canvas, 'image/png');
      setResult({ canvas, url: URL.createObjectURL(blob), seconds: (performance.now() - t0) / 1000, capped: p.capped, backend: s.backend === 'webgpu' ? 'the graphics chip (WebGPU)' : 'the processor (WebAssembly)' });
    } catch (e) {
      if ((e as Error).message !== 'Stopped.') setError(memoryMessage(e));
      // A failed run can leave the model in a bad state: start fresh next time.
      session.current?.s.close(); session.current = null;
    }
    setBusy('');
  };

  const outName = src ? renameExt(src.file.name.replace(/(\.[^.]+)$/, `-${scale}x$1`), EXT[fmt]) : 'upscaled.png';
  const save = async () => { if (result) downloadBlob(await encodeCanvas(result.canvas, fmt), outName); };
  const send = async () => {
    if (!result) return;
    setBusy('Saving…');
    try {
      await handOffFiles('image-compressor', [new File([await encodeCanvas(result.canvas, fmt)], outName, { type: fmt })]);
      location.href = toolsConfig().href({ tool: 'image-compressor' });
    } catch (e) { setError((e as Error).message); setBusy(''); }
  };

  return (
    <Stack>
      <Panel className="stack">
        <Segmented<UpscaleKind> label="Kind of image" value={kind} onChange={(k) => { setKind(k); setResult(null); }} options={[{ value: 'photo', label: 'Photo' }, { value: 'art', label: 'Illustration or anime' }]} />
        <Note>{kind === 'photo'
          ? 'For photos and screenshots: sharpens detail and cleans up blur, noise and compression blocks.'
          : 'For drawings, anime, cartoons and pixel-clean art: keeps lines crisp and flat colors clean.'}</Note>
        <ModelPanel model={model} />
      </Panel>

      <Dropzone accept="image/*" multiple={false} onFiles={load}>
        {src ? <>{src.file.name} ({src.bitmap.width} × {src.bitmap.height}, {formatBytes(src.file.size)}): drop another, or <u>browse</u></> : <>Drop an image, or <u>browse</u></>}
      </Dropzone>
      {error && <ErrorText>{error}</ErrorText>}

      {src && p && (
        <Panel className="stack">
          <Segmented<Scale> label="Enlarge by" value={scale} onChange={(v) => { setScale(v); setResult(null); }} options={[{ value: '2', label: '2×' }, { value: '4', label: '4×' }]} />
          <Note>
            {src.bitmap.width} × {src.bitmap.height} → <b>{p.outW} × {p.outH}</b> ({mp(p.outW, p.outH)}).
            {p.capped && ` That’s as large as browsers can reliably hold (about 16 MP), so the result is a bit smaller than ${scale}×.`}
          </Note>
          <Row spaced>
            <Button variant="primary" icon="ai" disabled={!!busy || model.status !== 'ready'} onClick={run}>Upscale {scale}×</Button>
            {busy && busy !== 'Saving…' && <Button onClick={() => { stop.current = true; }}>Stop</Button>}
          </Row>
          {model.status !== 'ready' && <Note>Download the model above first.</Note>}
          {busy && (
            <div className="stack" data-testid="up-progress">
              <Meter value={progress} label="Upscaling progress" />
              <Note aria-live="polite">{busy}</Note>
            </div>
          )}
        </Panel>
      )}

      {result && src && (
        <Panel result className="stack" data-testid="up-result">
          <Note className="muted small">
            {result.canvas.width} × {result.canvas.height} in {result.seconds.toFixed(1)} s on {result.backend}
          </Note>
          <Row>
            <Segmented<View> label="Preview size" value={view} onChange={setView} options={[{ value: 'fit', label: 'Fit' }, { value: 'actual', label: 'Actual pixels' }]} />
          </Row>
          <div className={'up-stage' + (view === 'actual' ? ' up-actual' : '')} tabIndex={view === 'actual' ? 0 : undefined} aria-label={view === 'actual' ? 'Preview at actual pixels: scroll to move around' : undefined} role={view === 'actual' ? 'region' : undefined}>
            <div className="up-layers">
              <img className="up-img" src={result.url} alt={`${src.file.name}, enlarged`} data-testid="up-preview" />
              <img className="up-img up-before" src={src.url} alt="" aria-hidden="true" style={{ clipPath: `inset(0 ${100 - compare}% 0 0)` }} />
            </div>
          </div>
          <Slider id="up-compare" label="Original / enlarged" unit="% original" min={0} max={100} value={compare} onValue={setCompare} />
          <Row>
            <Segmented<OutType> label="File format" value={fmt} onChange={setFmt} options={[{ value: 'image/png', label: 'PNG' }, { value: 'image/jpeg', label: 'JPEG' }, { value: 'image/webp', label: 'WebP' }]} />
          </Row>
          <Row>
            <Button variant="primary" icon="download" onClick={save}>Download {EXT[fmt].toUpperCase()}</Button>
            <Button icon="arrowRight" disabled={!!busy} onClick={send}>Compress it</Button>
          </Row>
        </Panel>
      )}
    </Stack>
  );
}
