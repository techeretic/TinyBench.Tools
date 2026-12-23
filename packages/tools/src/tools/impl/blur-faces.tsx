import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import ModelPanel from '../../components/ModelPanel';
import { Button, Checkbox, ColorInput, Dropzone, ErrorText, Fixed, Meter, Note, Panel, Row, Segmented, Slider, Stack, downloadBlob } from '../../components/ds';
import { ModelSession, useModel, type ModelState } from '../../lib/ai-runtime';
import { FACE_MODEL, PLATE_MODEL, cover, detect, type Box, type Cover } from '../../lib/detect';
import { encodeCanvas, EXT, renameExt, type OutType } from '../../lib/image';
import { zipFiles } from '../../lib/pdf';

interface Mark extends Box { id: number; on: boolean }
interface Item { id: number; file: File; bitmap: ImageBitmap; thumb: string; marks: Mark[]; scanned: boolean; error?: string }

let nextId = 1;
const PREVIEW = 1400;
/** Largest output: the ~16.7 MP iPhone canvas limit, with a margin. */
const MAX_PIXELS = 16_000_000;
const outType = (f: File): OutType => (f.type === 'image/png' ? 'image/png' : f.type === 'image/webp' ? 'image/webp' : 'image/jpeg');

function fit(w: number, h: number, max: number) {
  const k = Math.min(1, Math.sqrt(max / (w * h)));
  return { w: Math.max(1, Math.floor(w * k)), h: Math.max(1, Math.floor(h * k)), k };
}

/** The photo with the chosen boxes covered, at `k` × its size. */
function render(it: Item, k: number, style: Cover, strength: number, color: string): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.floor(it.bitmap.width * k)); c.height = Math.max(1, Math.floor(it.bitmap.height * k));
  const g = c.getContext('2d')!;
  g.imageSmoothingQuality = 'high';
  g.drawImage(it.bitmap, 0, 0, c.width, c.height);
  cover(g, it.marks.filter((m) => m.on), style, strength, color, k);
  return c;
}

export default function BlurFaces() {
  const faceModel = useModel(FACE_MODEL);
  const plateModel = useModel(PLATE_MODEL);
  const [plates, setPlates] = useState(false);
  const [items, setItems] = useState<Item[]>([]);
  const [sel, setSel] = useState(0);
  const [style, setStyle] = useState<Cover>('blur');
  const [strength, setStrength] = useState(70);
  const [color, setColor] = useState('#000000');
  const [busy, setBusy] = useState('');
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState('');
  /** Asked before saving photos that nobody and nothing has looked at. */
  const [asking, setAsking] = useState(false);
  const [draft, setDraft] = useState<{ x0: number; y0: number; x1: number; y1: number } | null>(null);
  const preview = useRef<HTMLCanvasElement>(null);
  const sessions = useRef<Record<string, ModelSession>>({});
  useEffect(() => () => { Object.values(sessions.current).forEach((s) => s.close()); }, []);

  const current = items[Math.min(sel, items.length - 1)];

  // Redraw the preview whenever the photo, its boxes or the style change.
  useEffect(() => {
    const c = preview.current;
    if (!c || !current) return;
    const { w, h, k } = fit(current.bitmap.width, current.bitmap.height, PREVIEW * PREVIEW * 0.75);
    const r = render(current, k, style, strength, color);
    c.width = w; c.height = h;
    c.getContext('2d')!.drawImage(r, 0, 0);
    r.width = r.height = 0;
  }, [current, style, strength, color]);

  const add = async (files: File[]) => {
    setError('');
    const out: Item[] = [];
    for (const f of files.filter((x) => x.type.startsWith('image/') || /\.(heic|avif|webp|png|jpe?g)$/i.test(x.name))) {
      try {
        const bitmap = await createImageBitmap(f, { imageOrientation: 'from-image' });
        out.push({ id: nextId++, file: f, bitmap, thumb: URL.createObjectURL(f), marks: [], scanned: false });
      } catch { setError(`Couldn’t read ${f.name}.`); }
    }
    if (!out.length) { if (!files.length) setError('Choose a photo.'); return; }
    setItems((cur) => { if (!cur.length) setSel(0); return [...cur, ...out]; });
  };

  const session = async (m: ModelState) => {
    sessions.current[m.spec.id] ??= await ModelSession.open(m.spec, m.backend!);
    return sessions.current[m.spec.id];
  };

  const find = async () => {
    setError(''); setProgress(0);
    try {
      setBusy('Starting the detector…');
      const faces = await session(faceModel);
      const plateS = plates ? await session(plateModel) : null;
      const out: Item[] = [];
      for (const [i, it] of items.entries()) {
        const label = items.length > 1 ? ` in photo ${i + 1} of ${items.length}` : '';
        setBusy(`Finding faces${label}…`);
        const steps = plateS ? 2 : 1;
        try {
          const found = await detect(it.bitmap, faces, 'face', (p) => setProgress((i + p / steps) / items.length));
          if (plateS) {
            setBusy(`Finding license plates${label}…`);
            found.push(...await detect(it.bitmap, plateS, 'plate', (p) => setProgress((i + (1 + p) / steps) / items.length)));
          }
          const manual = it.marks.filter((m) => m.kind === 'manual');
          out.push({ ...it, scanned: true, error: undefined, marks: [...found.map((b) => ({ ...b, id: nextId++, on: true })), ...manual] });
        } catch (e) { out.push({ ...it, error: (e as Error).message }); }
      }
      setItems(out);
    } catch (e) { setError((e as Error).message); }
    setBusy('');
  };

  const update = (fn: (it: Item) => Item) => setItems((cur) => cur.map((it, i) => (i === Math.min(sel, cur.length - 1) ? fn(it) : it)));
  const toggle = (id: number) => update((it) => ({ ...it, marks: it.marks.map((m) => (m.id === id ? { ...m, on: !m.on } : m)) }));
  const removeManual = (id: number) => update((it) => ({ ...it, marks: it.marks.filter((m) => m.id !== id) }));

  // Drawing a box by hand: drag on the photo.
  const toImage = (e: ReactPointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * current.bitmap.width, y: ((e.clientY - r.top) / r.height) * current.bitmap.height };
  };
  const down = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.target !== e.currentTarget || !current) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const p = toImage(e);
    setDraft({ x0: p.x, y0: p.y, x1: p.x, y1: p.y });
  };
  const move = (e: ReactPointerEvent<HTMLDivElement>) => { if (draft) { const p = toImage(e); setDraft({ ...draft, x1: p.x, y1: p.y }); } };
  const up = () => {
    if (!draft) return;
    const x = Math.min(draft.x0, draft.x1), y = Math.min(draft.y0, draft.y1), w = Math.abs(draft.x1 - draft.x0), h = Math.abs(draft.y1 - draft.y0);
    setDraft(null);
    if (w < 6 || h < 6) return;
    update((it) => ({ ...it, marks: [...it.marks, { id: nextId++, x, y, w, h, score: 1, kind: 'manual', on: true }] }));
  };

  const exportItem = async (it: Item) => {
    const { k } = fit(it.bitmap.width, it.bitmap.height, MAX_PIXELS);
    const c = render(it, k, style, strength, color);
    const type = outType(it.file);
    const blob = await encodeCanvas(c, type, 0.92);
    c.width = c.height = 0;
    return { blob, name: renameExt(it.file.name.replace(/\.[^.]+$/, '') + '-blurred.x', EXT[type]) };
  };
  const save = async () => { if (!current) return; const o = await exportItem(current); downloadBlob(o.blob, o.name); };
  // Detection failed, or was never run and nothing is covered by hand: a face in it may be bare.
  const unchecked = items.filter((it) => it.error || (!it.scanned && !it.marks.some((m) => m.on)));
  const saveAll = async (list: Item[]) => {
    setAsking(false);
    setBusy('Saving…');
    try {
      const files = [];
      for (const it of list) { const o = await exportItem(it); files.push({ name: o.name, data: new Uint8Array(await o.blob.arrayBuffer()) }); }
      downloadBlob(await zipFiles(files), 'blurred-photos.zip');
    } catch (e) { setError((e as Error).message); }
    setBusy('');
  };

  const pct = (v: number, of: number) => `${(v / of) * 100}%`;
  const faces = current?.marks.filter((m) => m.kind === 'face') ?? [];
  const platesFound = current?.marks.filter((m) => m.kind === 'plate') ?? [];
  const label = (m: Mark, n: number) => `${m.kind === 'face' ? 'Face' : m.kind === 'plate' ? 'License plate' : 'Your box'} ${n}`;
  const counters: Record<string, number> = {};
  const big = current && current.bitmap.width * current.bitmap.height > MAX_PIXELS;

  return (
    <Stack>
      <Panel className="stack">
        <ModelPanel model={faceModel} />
        <Checkbox label="Also find license plates" checked={plates} disabled={!!busy} onChange={(e) => setPlates(e.target.checked)} />
        {plates && (
          <>
            <Note>Plate detection is less reliable than face detection: check every plate, and drag a box over any it misses.</Note>
            <ModelPanel model={plateModel} />
          </>
        )}
      </Panel>

      <Dropzone accept="image/*" onFiles={add} sample="group">
        {items.length ? <>{items.length} photo{items.length > 1 ? 's' : ''} added: drop more, or <u>browse</u></> : <>Drop photos, or <u>browse</u></>}
      </Dropzone>
      {error && <ErrorText>{error}</ErrorText>}

      {current && (
        <Panel className="stack">
          {items.length > 1 && (
            <ul className="bgr-list" aria-label="Photos">
              {items.map((it, i) => (
                <li key={it.id}>
                  <button type="button" className={'bgr-thumb' + (i === sel ? ' active' : '')} aria-pressed={i === sel} aria-label={`Show ${it.file.name}`} onClick={() => setSel(i)}>
                    <img src={it.thumb} alt="" />
                  </button>
                </li>
              ))}
            </ul>
          )}
          <Row spaced>
            <Button variant="primary" icon="ai" disabled={!!busy || faceModel.status !== 'ready' || (plates && plateModel.status !== 'ready')} onClick={find}>
              {plates ? 'Find faces and plates' : 'Find faces'}{items.length > 1 ? ` (${items.length} photos)` : ''}
            </Button>
          </Row>
          {faceModel.status !== 'ready' && <Note>Download the model above first, or drag boxes by hand.</Note>}
          {busy && (
            <div className="stack">
              <Meter value={progress} label="Detection progress" />
              <Note aria-live="polite">{busy}</Note>
            </div>
          )}
          {current.error && <ErrorText>{current.file.name}: {current.error}</ErrorText>}
          <Note aria-live="polite" data-testid="fb-summary">
            {current.scanned
              ? `Found ${faces.length} face${faces.length === 1 ? '' : 's'}${plates ? ` and ${platesFound.length} plate${platesFound.length === 1 ? '' : 's'}` : ''}. Select a box to leave it uncovered, or drag on the photo to cover more.`
              : 'Drag on the photo to cover an area by hand.'}
          </Note>

          <div className="fb-stage">
            <canvas ref={preview} className="fb-canvas" role="img" aria-label={`${current.file.name}, with the selected areas covered`} data-testid="fb-preview" />
            <div className="fb-layer" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={() => setDraft(null)}>
              {current.marks.map((m) => {
                counters[m.kind] = (counters[m.kind] ?? 0) + 1;
                const name = label(m, counters[m.kind]);
                return (
                  <button
                    key={m.id}
                    type="button"
                    className={'fb-box' + (m.on ? '' : ' off') + (m.kind === 'manual' ? ' manual' : '')}
                    style={{ left: pct(m.x, current.bitmap.width), top: pct(m.y, current.bitmap.height), width: pct(m.w, current.bitmap.width), height: pct(m.h, current.bitmap.height) }}
                    aria-pressed={m.on}
                    aria-label={`${name}: ${m.on ? 'covered' : 'not covered'}`}
                    title={m.kind === 'manual' ? 'Select to remove' : m.on ? 'Covered: select to leave it' : 'Not covered: select to cover'}
                    onClick={() => (m.kind === 'manual' ? removeManual(m.id) : toggle(m.id))}
                  />
                );
              })}
              {draft && (
                <div className="fb-box draft" style={{ left: pct(Math.min(draft.x0, draft.x1), current.bitmap.width), top: pct(Math.min(draft.y0, draft.y1), current.bitmap.height), width: pct(Math.abs(draft.x1 - draft.x0), current.bitmap.width), height: pct(Math.abs(draft.y1 - draft.y0), current.bitmap.height) }} />
              )}
            </div>
          </div>

          <Segmented<Cover> label="Cover with" value={style} onChange={setStyle} options={[{ value: 'blur', label: 'Blur' }, { value: 'pixelate', label: 'Pixelate' }, { value: 'fill', label: 'Solid color' }]} />
          {style === 'fill'
            ? <ColorInput size="md" label="Cover color" value={color} onValue={setColor} />
            : <Fixed width={260}><Slider id="fb-strength" label="Strength" unit="%" min={0} max={100} value={strength} onValue={setStrength} /></Fixed>}
          <Note>Saved photos have their location and camera details removed.{big ? ' Very large photos are saved at about 16 MP, the most phone browsers can reliably hold.' : ''}</Note>
          <Row>
            <Button variant="primary" icon="download" disabled={!!busy} onClick={save}>Download {EXT[outType(current.file)].toUpperCase()}</Button>
            {items.length > 1 && <Button icon="download" disabled={!!busy} onClick={() => (unchecked.length ? setAsking(true) : void saveAll(items))}>Download all (ZIP)</Button>}
            <Button variant="ghost" disabled={!!busy} onClick={() => { items.forEach((it) => { URL.revokeObjectURL(it.thumb); it.bitmap.close(); }); setItems([]); setSel(0); }}>Clear</Button>
          </Row>
          {asking && unchecked.length > 0 && !busy && (
            <Stack data-testid="fb-unchecked">
              <ErrorText>{unchecked.length === 1 ? 'This photo wasn’t checked, so faces in it may not be covered: ' : 'These photos weren’t checked, so faces in them may not be covered: '}{unchecked.map((it) => it.file.name).join(', ')}</ErrorText>
              <Note>Press Find faces to check them, cover them by hand, or choose what to save.</Note>
              <Row>
                {unchecked.length < items.length && <Button icon="download" onClick={() => saveAll(items.filter((it) => !unchecked.includes(it)))}>Save only the checked photos</Button>}
                <Button variant="ghost" onClick={() => saveAll(items)}>Save all anyway</Button>
              </Row>
            </Stack>
          )}
        </Panel>
      )}
    </Stack>
  );
}
