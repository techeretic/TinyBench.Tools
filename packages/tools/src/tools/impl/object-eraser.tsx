// Object Eraser (TOOL-117): paint over something in a photo (a person, a power line, a blemish)
// and an inpainting model fills in the background. Each brushed area is filled from a square
// around it, at the photo's own resolution when it is small, then blended back, so the photo
// keeps its size. Undo and redo keep only the changed patches; "Show original" compares.
import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import ModelPanel from '../../components/ModelPanel';
import { Button, Dropzone, ErrorText, Note, Panel, Row, Slider, Stack, downloadBlob } from '../../components/ds';
import { MARKS, tu } from '../../components/ui';
import { messages } from '../../i18n';
import en from '../../i18n/en/object-eraser';
import imageEn from '../../i18n/en/image';
import modelEn from '../../i18n/en/ai-model';
import { ModelSession, useModel } from '../../lib/ai-runtime';
import { fixed } from '../../lib/bytes';
import { encodeCanvas, EXT, sameType } from '../../lib/image';
import { SIDE, blend, cropFor, dilate, feather, fitPixels, maskBox, modelInputs, modelOutput, type Box } from '../../lib/inpaint';

const t = messages('object-eraser', en);
const ti = messages('image', imageEn);
const tm = messages('ai-model', modelEn);

const MODEL = 'inpaint-v1';
/** Largest photo kept at full size: the ~16.7 MP phone canvas limit, with a margin. */
const MAX_PIXELS = 16_000_000;
/** The on-screen copy's size, in pixels. */
const PREVIEW_PIXELS = 2_400_000;

interface Patch { box: Box; before: ImageData; after: ImageData }
interface Photo { file: File; work: HTMLCanvasElement; original: ImageBitmap; scaled: boolean }

const canvas = (w: number, h: number) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
const ctx2d = (c: HTMLCanvasElement) => c.getContext('2d', { willReadFrequently: true })!;

export default function ObjectEraser() {
  const model = useModel(MODEL);
  const [photo, setPhoto] = useState<Photo | null>(null);
  const [brush, setBrush] = useState(40);
  const [zoom, setZoom] = useState(1);
  const [compare, setCompare] = useState(false);
  const [undo, setUndo] = useState<Patch[]>([]);
  const [redo, setRedo] = useState<Patch[]>([]);
  const [busy, setBusy] = useState(false);
  const [info, setInfo] = useState('');
  const [error, setError] = useState('');
  const view = useRef<HTMLCanvasElement>(null);
  const mask = useRef<HTMLCanvasElement>(null);
  const drawing = useRef<{ x: number; y: number } | null>(null);
  const session = useRef<ModelSession | null>(null);
  useEffect(() => () => session.current?.close(), []);

  const redraw = useCallback(() => {
    const v = view.current;
    if (!v || !photo) return;
    const g = v.getContext('2d')!;
    g.imageSmoothingQuality = 'high';
    g.drawImage(compare ? photo.original : photo.work, 0, 0, v.width, v.height);
  }, [photo, compare]);

  // Size the on-screen canvases for a new photo.
  useEffect(() => {
    if (!photo || !view.current || !mask.current) return;
    const { w, h } = fitPixels(photo.work.width, photo.work.height, PREVIEW_PIXELS);
    view.current.width = mask.current.width = w;
    view.current.height = mask.current.height = h;
    redraw();
  }, [photo]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(redraw, [redraw]);

  const open = async (files: File[]) => {
    const f = files[0];
    if (!f) return;
    setError(''); setInfo(''); setUndo([]); setRedo([]);
    try {
      const bmp = await createImageBitmap(f, { imageOrientation: 'from-image' });
      const { w, h, k } = fitPixels(bmp.width, bmp.height, MAX_PIXELS);
      const work = canvas(w, h);
      const g = ctx2d(work);
      g.imageSmoothingQuality = 'high';
      g.drawImage(bmp, 0, 0, w, h);
      const original = k < 1 ? await createImageBitmap(work) : bmp;
      if (k < 1) bmp.close();
      setPhoto({ file: f, work, original, scaled: k < 1 });
    } catch {
      setError(ti('photoUnreadable', { name: f.name }));
    }
  };

  /** Fills the brushed area, then clears the brush. */
  const erase = async () => {
    const m = mask.current, v = view.current;
    if (!photo || !m || !v || busy) return;
    const mg = ctx2d(m);
    const md = mg.getImageData(0, 0, m.width, m.height).data;
    const vb = maskBox(md, m.width, m.height, 4);
    if (!vb) return;
    setBusy(true); setError(''); setInfo('');
    const t0 = performance.now();
    try {
      if (!session.current) {
        setInfo(tm('starting'));
        session.current = await ModelSession.open(model.spec, model.backend!);
      }
      const W = photo.work.width, H = photo.work.height, k = W / m.width;
      const box = cropFor({ x: Math.floor(vb.x * k), y: Math.floor(vb.y * k), w: Math.ceil(vb.w * k), h: Math.ceil(vb.h * k) }, W, H);
      // The photo's square around the brushed area, scaled to the model's size (or not, if small).
      const sq = canvas(SIDE, SIDE), sg = ctx2d(sq);
      sg.imageSmoothingQuality = 'high';
      sg.drawImage(photo.work, box.x, box.y, box.w, box.h, 0, 0, SIDE, SIDE);
      const rgba = sg.getImageData(0, 0, SIDE, SIDE).data;
      // The brush, in the same square; grown a little so edges and shadows go too.
      sg.clearRect(0, 0, SIDE, SIDE);
      sg.drawImage(m, box.x / k, box.y / k, box.w / k, box.h / k, 0, 0, SIDE, SIDE);
      const a = sg.getImageData(0, 0, SIDE, SIDE).data;
      const bin = new Uint8Array(SIDE * SIDE);
      for (let i = 0; i < bin.length; i++) bin[i] = a[i * 4 + 3] > 20 ? 255 : 0;
      const grown = dilate(bin, SIDE, SIDE, 6);
      const { image, mask: mk } = modelInputs(rgba, grown);
      setInfo(t('filling'));
      const out = await session.current.run({ image: { type: 'float32', dims: [1, 3, SIDE, SIDE], data: image }, mask: { type: 'float32', dims: [1, 1, SIDE, SIDE], data: mk } });
      const fill = modelOutput(out[session.current.outputs[0]].data as Float32Array);
      // Back to the photo's size: the fill and a soft-edged mask, blended into the original pixels.
      sg.putImageData(new ImageData(fill as Uint8ClampedArray<ArrayBuffer>, SIDE, SIDE), 0, 0);
      const big = canvas(box.w, box.h), bg = ctx2d(big);
      bg.imageSmoothingQuality = 'high';
      bg.drawImage(sq, 0, 0, box.w, box.h);
      const fillBig = bg.getImageData(0, 0, box.w, box.h).data;
      const alphaSmall = new Uint8ClampedArray(SIDE * SIDE * 4);
      for (let i = 0; i < grown.length; i++) alphaSmall[i * 4 + 3] = grown[i];
      sg.putImageData(new ImageData(alphaSmall, SIDE, SIDE), 0, 0);
      bg.clearRect(0, 0, box.w, box.h);
      bg.drawImage(sq, 0, 0, box.w, box.h);
      const ab = bg.getImageData(0, 0, box.w, box.h).data;
      const alpha = new Uint8Array(box.w * box.h);
      for (let i = 0; i < alpha.length; i++) alpha[i] = ab[i * 4 + 3];
      const soft = feather(alpha, box.w, box.h, Math.max(2, Math.round((3 * box.w) / SIDE)));
      const wg = ctx2d(photo.work);
      const before = wg.getImageData(box.x, box.y, box.w, box.h);
      const after = new ImageData(new Uint8ClampedArray(before.data), box.w, box.h);
      blend(after.data, fillBig, soft);
      wg.putImageData(after, box.x, box.y);
      setUndo((u) => [...u.slice(-19), { box, before, after }]);
      setRedo([]);
      mg.clearRect(0, 0, m.width, m.height);
      redraw();
      setInfo(t('filled', { seconds: fixed((performance.now() - t0) / 1000, 1) }));
    } catch (e) {
      setError(t('failed', { message: (e as Error).message }));
      setInfo('');
      session.current?.close(); session.current = null;
    }
    setBusy(false);
  };

  const step = (from: Patch[], to: Patch[], setFrom: typeof setUndo, setTo: typeof setRedo, use: 'before' | 'after') => {
    const p = from[from.length - 1];
    if (!p || !photo) return;
    ctx2d(photo.work).putImageData(p[use], p.box.x, p.box.y);
    setFrom(from.slice(0, -1)); setTo([...to, p]);
    redraw();
  };

  // Brush painting, in the on-screen canvas's pixels.
  const point = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * e.currentTarget.width, y: ((e.clientY - r.top) / r.height) * e.currentTarget.height, scale: e.currentTarget.width / r.width };
  };
  const paint = (from: { x: number; y: number }, to: { x: number; y: number }, scale: number) => {
    const g = mask.current!.getContext('2d')!;
    g.strokeStyle = 'rgba(255, 40, 80, 0.55)';
    g.lineCap = g.lineJoin = 'round';
    g.lineWidth = brush * scale;
    g.globalCompositeOperation = 'source-over';
    g.beginPath(); g.moveTo(from.x, from.y); g.lineTo(to.x + 0.01, to.y); g.stroke();
  };
  const down = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    if (busy || model.status !== 'ready' || compare) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    setInfo('');
    const p = point(e);
    drawing.current = p;
    paint(p, p, p.scale);
  };
  const move = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    if (!drawing.current) return;
    const p = point(e);
    paint(drawing.current, p, p.scale);
    drawing.current = p;
  };
  const up = () => {
    if (!drawing.current) return;
    drawing.current = null;
    void erase();
  };

  const save = async () => {
    if (!photo) return;
    const type = sameType(photo.file);
    downloadBlob(await encodeCanvas(photo.work, type, 0.95), t('editedFile', { name: photo.file.name.replace(/\.[^.]+$/, ''), ext: EXT[type] }));
  };

  return (
    <Stack>
      <Panel className="stack">
        <ModelPanel model={model} />
      </Panel>
      <Dropzone accept="image/*" multiple={false} onFiles={open} sample="cabin-photo">
        {photo ? ti.rich('dropAnother', MARKS, { name: photo.file.name }) : ti.rich('dropPhoto', MARKS)}
      </Dropzone>
      {error && <ErrorText>{error}</ErrorText>}

      {photo && (
        <>
          <Row align="end">
            <Slider id="oe-brush" label={t('brush')} unit=" px" min={5} max={150} value={brush} onValue={setBrush} />
            <Slider id="oe-zoom" label={t('zoom')} unit="×" min={1} max={4} step={0.5} value={zoom} onValue={setZoom} />
          </Row>
          <Row>
            <Button icon="undo" onClick={() => step(undo, redo, setUndo, setRedo, 'before')} disabled={!undo.length || busy}>{t('undo')}</Button>
            <Button onClick={() => step(redo, undo, setRedo, setUndo, 'after')} disabled={!redo.length || busy}>{t('redo')}</Button>
            <Button aria-pressed={compare} onClick={() => setCompare((c) => !c)} disabled={busy}>{compare ? t('showEdited') : t('showOriginal')}</Button>
            <Button variant="primary" icon="download" onClick={save} disabled={busy || !undo.length}>{tu('download')}</Button>
          </Row>
          {model.status === 'ready'
            ? <Note className="muted small">{t('paint', { w: String(photo.work.width), h: String(photo.work.height) })}</Note>
            : <Note>{t('needsModel')}</Note>}
          {photo.scaled && <Note className="muted small">{t('scaled', { w: String(photo.work.width), h: String(photo.work.height) })}</Note>}
          {info && <Note className="muted small" aria-live="polite" data-testid="oe-info">{info}</Note>}
          <div className="oe-stage" data-testid="oe-stage">
            <div className="oe-layers" style={{ width: `${zoom * 100}%` }}>
              <canvas ref={view} className="oe-view" role="img" aria-label={compare ? t('original') : t('edited')} />
              <canvas
                ref={mask}
                className={'oe-mask' + (busy ? ' busy' : '')}
                aria-hidden="true"
                onPointerDown={down}
                onPointerMove={move}
                onPointerUp={up}
                onPointerCancel={up}
              />
            </div>
          </div>
        </>
      )}
      <Note className="muted small">{t('about')}</Note>
    </Stack>
  );
}
