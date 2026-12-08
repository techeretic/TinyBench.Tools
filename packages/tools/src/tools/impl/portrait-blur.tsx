// Portrait Blur (TOOL-118): a depth model estimates how far away each part of a photo is, and
// everything away from the focus depth gets a lens-like blur that grows with distance. Tap the
// photo to choose what stays sharp. An optional subject mask (the background remover's small
// model) keeps the subject's edges clean. All blurring is done on small copies and blended back,
// so a 12 MP photo stays quick and keeps its full size.
import { useEffect, useMemo, useRef, useState, type MouseEvent as ReactMouseEvent } from 'react';
import ModelPanel from '../../components/ModelPanel';
import { Button, Checkbox, Dropzone, ErrorText, Note, Panel, Row, Segmented, Slider, Stack, downloadBlob } from '../../components/ds';
import { ModelSession, useModel } from '../../lib/ai-runtime';
import { CUTOUT_MODELS, fitPixels, modelPixels, toInput, toMask } from '../../lib/cutout';
import { encodeCanvas, renameExt, type OutType } from '../../lib/image';
import {
  LEVELS, autoFocus, blurAmount, blurWeight, depthAt, depthInput, depthInputSize, depthPicture, levelAlpha,
  levelRadius, levelScale, maxRadius, normalizeDepth, weightedBlur,
} from '../../lib/portrait';

const DEPTH = 'depth-v1';
const SUBJECT = CUTOUT_MODELS.quick;
/** Largest photo kept at full size: the ~16.7 MP phone canvas limit, with a margin. */
const MAX_PIXELS = 16_000_000;
const PREVIEW_PIXELS = 1_600_000;
type Fmt = Extract<OutType, 'image/jpeg' | 'image/png'>;

interface Photo { file: File; bmp: ImageBitmap; w: number; h: number; scaled: boolean }
interface Depth { map: Float32Array; w: number; h: number; subject?: Uint8ClampedArray }

const canvas = (w: number, h: number) => { const c = document.createElement('canvas'); c.width = Math.max(1, w); c.height = Math.max(1, h); return c; };
const ctx2d = (c: HTMLCanvasElement) => c.getContext('2d', { willReadFrequently: true })!;

/** A one-channel map (depth-map size) as a canvas whose alpha is the map, for smooth scaling. */
function alphaCanvas(a: Uint8ClampedArray, w: number, h: number) {
  const c = canvas(w, h), px = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < a.length; i++) { px[i * 4] = px[i * 4 + 1] = px[i * 4 + 2] = 255; px[i * 4 + 3] = a[i]; }
  ctx2d(c).putImageData(new ImageData(px, w, h), 0, 0);
  return c;
}
/** A canvas's alpha channel, scaled to w × h. */
function alphaAt(src: HTMLCanvasElement, w: number, h: number) {
  const c = canvas(w, h), g = ctx2d(c);
  g.imageSmoothingQuality = 'high';
  g.drawImage(src, 0, 0, w, h);
  const d = g.getImageData(0, 0, w, h).data, out = new Uint8ClampedArray(w * h);
  for (let i = 0; i < out.length; i++) out[i] = d[i * 4 + 3];
  return out;
}

/** The blurred photo at W × H: the sharp photo with LEVELS blur levels laid over it. */
function renderBlur(photo: Photo, depth: Depth, amount: Float32Array, strength: number, W: number, H: number) {
  const out = canvas(W, H), g = ctx2d(out);
  g.imageSmoothingQuality = 'high';
  g.drawImage(photo.bmp, 0, 0, W, H);
  const max = maxRadius(W, H, strength);
  if (max < 0.5) return out;
  const weights = alphaCanvas(blurWeight(amount), depth.w, depth.h);
  for (let k = 1; k <= LEVELS; k++) {
    const r = levelRadius(max, k), s = levelScale(r);
    const w = Math.round(W * s), h = Math.round(H * s);
    const c = canvas(w, h), cg = ctx2d(c);
    cg.imageSmoothingQuality = 'high';
    cg.drawImage(photo.bmp, 0, 0, w, h);
    const px = weightedBlur(cg.getImageData(0, 0, w, h).data, alphaAt(weights, w, h), w, h, r * s);
    const alpha = alphaAt(alphaCanvas(levelAlpha(amount, k), depth.w, depth.h), w, h);
    for (let i = 0; i < alpha.length; i++) px[i * 4 + 3] = alpha[i];
    cg.putImageData(new ImageData(px as Uint8ClampedArray<ArrayBuffer>, w, h), 0, 0);
    g.drawImage(c, 0, 0, W, H);
  }
  return out;
}

export default function PortraitBlur() {
  const model = useModel(DEPTH);
  const subjectModel = useModel(SUBJECT.id);
  const [useSubject, setUseSubject] = useState(false);
  const [photo, setPhoto] = useState<Photo | null>(null);
  const [depth, setDepth] = useState<Depth | null>(null);
  const [focus, setFocus] = useState<number | null>(null);
  const [tapped, setTapped] = useState(false);
  const [strength, setStrength] = useState(50);
  const [falloff, setFalloff] = useState(40);
  const [showDepth, setShowDepth] = useState(false);
  const [fmt, setFmt] = useState<Fmt>('image/jpeg');
  const [busy, setBusy] = useState('');
  const [info, setInfo] = useState('');
  const [error, setError] = useState('');
  const view = useRef<HTMLCanvasElement>(null);
  const sessions = useRef(new Map<string, ModelSession>());
  useEffect(() => () => { for (const s of sessions.current.values()) s.close(); }, []);

  const session = async (m: typeof model) => {
    let s = sessions.current.get(m.spec.id);
    if (!s) { s = await ModelSession.open(m.spec, m.backend!); sessions.current.set(m.spec.id, s); }
    return s;
  };

  const open = async (files: File[]) => {
    const f = files[0];
    if (!f) return;
    setError(''); setInfo(''); setDepth(null); setFocus(null); setTapped(false);
    try {
      const bmp = await createImageBitmap(f, { imageOrientation: 'from-image' });
      const { w, h, scaled } = fitPixels(bmp.width, bmp.height, MAX_PIXELS);
      photo?.bmp.close();
      setPhoto({ file: f, bmp, w, h, scaled });
    } catch {
      setError(`Couldn’t read ${f.name}. Choose a JPEG, PNG or WebP photo.`);
    }
  };

  const subjectReady = useSubject && subjectModel.status === 'ready';
  // Estimate depth (and the subject, if chosen) once per photo.
  useEffect(() => {
    if (!photo || model.status !== 'ready' || (depth && (!!depth.subject === subjectReady))) return;
    let stop = false;
    (async () => {
      const t0 = performance.now();
      try {
        let d = depth;
        if (!d) {
          setBusy('Estimating depth…');
          const s = await session(model);
          const { w, h } = depthInputSize(photo.w, photo.h);
          const c = canvas(w, h), g = ctx2d(c);
          g.imageSmoothingQuality = 'high';
          g.drawImage(photo.bmp, 0, 0, w, h);
          const out = await s.run({ [s.inputs[0]]: { type: 'float32', dims: [1, 3, h, w], data: depthInput(g.getImageData(0, 0, w, h).data, w, h) } });
          const o = out[s.outputs[0]];
          d = { map: normalizeDepth(o.data as Float32Array), w: o.dims[o.dims.length - 1], h: o.dims[o.dims.length - 2] };
        }
        if (subjectReady && !d.subject) {
          setBusy('Finding the subject…');
          const s = await session(subjectModel);
          const out = await s.run({ [s.inputs[0]]: { type: 'float32', dims: [1, 3, SUBJECT.size, SUBJECT.size], data: toInput(modelPixels(photo.bmp, SUBJECT.size), SUBJECT.size) } }, [s.outputs[0]]);
          const m = toMask(out[s.outputs[0]].data as Float32Array, SUBJECT.normalize);
          d = { ...d, subject: alphaAt(alphaCanvas(m, SUBJECT.size, SUBJECT.size), d.w, d.h) };
        } else if (!subjectReady && d.subject) {
          d = { ...d, subject: undefined };
        }
        if (stop) return;
        setDepth(d);
        if (!tapped) setFocus(autoFocus(d.map, d.w, d.h, d.subject));
        setInfo(`Depth ready in ${((performance.now() - t0) / 1000).toFixed(1)} s, on this device. Tap the photo to choose what stays sharp.`);
      } catch (e) {
        if (!stop) setError(`Couldn’t estimate depth: ${(e as Error).message}`);
      }
      if (!stop) setBusy('');
    })();
    return () => { stop = true; };
  }, [photo, model.status, subjectReady]); // eslint-disable-line react-hooks/exhaustive-deps

  const amount = useMemo(
    () => (depth && focus !== null ? blurAmount(depth.map, { focus, falloff: falloff / 100, subject: depth.subject }) : null),
    [depth, focus, falloff],
  );

  // The on-screen preview.
  useEffect(() => {
    const v = view.current;
    if (!v || !photo) return;
    const { w, h } = fitPixels(photo.w, photo.h, PREVIEW_PIXELS);
    v.width = w; v.height = h;
    const g = v.getContext('2d')!;
    g.imageSmoothingQuality = 'high';
    if (showDepth && depth) {
      const c = canvas(depth.w, depth.h);
      ctx2d(c).putImageData(new ImageData(depthPicture(depth.map) as Uint8ClampedArray<ArrayBuffer>, depth.w, depth.h), 0, 0);
      g.drawImage(c, 0, 0, w, h);
    } else if (depth && amount) {
      g.drawImage(renderBlur(photo, depth, amount, strength, w, h), 0, 0);
    } else {
      g.drawImage(photo.bmp, 0, 0, w, h);
    }
  }, [photo, depth, amount, strength, showDepth]);

  const tap = (e: ReactMouseEvent<HTMLCanvasElement>) => {
    if (!depth) return;
    const r = e.currentTarget.getBoundingClientRect();
    setFocus(depthAt(depth.map, depth.w, depth.h, ((e.clientX - r.left) / r.width) * depth.w, ((e.clientY - r.top) / r.height) * depth.h));
    setTapped(true);
  };

  const save = async () => {
    if (!photo || !depth || !amount) return;
    setBusy('Rendering at full size…');
    const t0 = performance.now();
    try {
      await new Promise((r) => setTimeout(r, 0));
      const c = renderBlur(photo, depth, amount, strength, photo.w, photo.h);
      downloadBlob(await encodeCanvas(c, fmt, 0.92), renameExt(photo.file.name, fmt === 'image/png' ? 'png' : 'jpg').replace(/(\.[^.]+)$/, '-portrait$1'));
      setInfo(`Saved ${photo.w} × ${photo.h} px, rendered in ${((performance.now() - t0) / 1000).toFixed(1)} s.`);
    } catch (e) {
      setError(`Couldn’t save the photo: ${(e as Error).message}`);
    }
    setBusy('');
  };

  return (
    <Stack>
      <Panel className="stack">
        <ModelPanel model={model} />
        <Checkbox label="Sharper subject edges (adds the background remover’s small model)" checked={useSubject} onChange={(e) => setUseSubject(e.currentTarget.checked)} />
        {useSubject && <ModelPanel model={subjectModel} />}
      </Panel>
      <Dropzone accept="image/*" multiple={false} onFiles={open}>
        {photo ? <>{photo.file.name}: drop another, or <u>browse</u></> : <>Drop a photo, or <u>browse</u></>}
      </Dropzone>
      {error && <ErrorText>{error}</ErrorText>}

      {photo && (
        <>
          <Row align="end">
            <Slider id="pb-strength" label="Blur strength" unit="%" min={0} max={100} value={strength} onValue={setStrength} />
            <Slider id="pb-falloff" label="Falloff" unit="%" min={0} max={100} value={falloff} onValue={setFalloff} />
          </Row>
          <Row>
            <Button aria-pressed={showDepth} onClick={() => setShowDepth((s) => !s)} disabled={!depth}>{showDepth ? 'Show photo' : 'Show depth map'}</Button>
            <Button onClick={() => { if (depth) { setFocus(autoFocus(depth.map, depth.w, depth.h, depth.subject)); setTapped(false); } }} disabled={!depth || !tapped}>Auto focus</Button>
            <Segmented<Fmt> label="Format" value={fmt} onChange={setFmt} options={[{ value: 'image/jpeg', label: 'JPEG' }, { value: 'image/png', label: 'PNG' }]} />
            <Button variant="primary" icon="download" onClick={save} disabled={!!busy || !amount}>Download</Button>
          </Row>
          {model.status !== 'ready' && <Note>Download the depth model above to start.</Note>}
          {photo.scaled && <Note className="muted small">This photo is larger than phones can edit, so it is saved at {photo.w} × {photo.h} px.</Note>}
          {(busy || info) && <Note className="muted small" aria-live="polite" data-testid="pb-info">{busy || info}</Note>}
          <canvas
            ref={view}
            className="pb-view"
            role="img"
            aria-label={showDepth ? 'Depth map: nearer is lighter' : depth ? 'The photo with the background blurred; select a point to focus there' : 'The photo'}
            onClick={tap}
          />
        </>
      )}
      <Note className="muted small">Depth model: an open model (Apache-2.0) with 8-bit weights, run on this device. Your photo never leaves it.</Note>
    </Stack>
  );
}
