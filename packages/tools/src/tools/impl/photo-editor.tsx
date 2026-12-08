import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { Button, Checkbox, Chip, Chips, Dropzone, ErrorText, Field, Fixed, Meter, Note, Panel, Row, Segmented, Stack, downloadBlob, formatBytes } from '../../components/ds';
import CropStage, { drawTurned, fitRect, NO_TURN, TurnControls, turnedSize, type Rect, type Turn } from '../../components/CropStage';
import { EXT, encodeCanvas, renameExt, sameType, type OutType } from '../../lib/image';
import { copyExif } from '../../lib/metadata';
import { encodeAvif } from '../../lib/avif';
import { zipFiles } from '../../lib/pdf';
import {
  LOOKS, NEUTRAL, PhotoRenderer, SLIDERS, changed, histogram, isNeutral, loadPresets, parseCube, savePresets, withLook,
  type Adjust, type AdjustKey, type Look, type Lut,
} from '../../lib/photo-edit';

/** Output is capped near the ~16.7 MP canvas limit of iPhones. */
const MAX_PIXELS = 16_000_000;
const PREVIEW = 1600;

type Fmt = 'same' | OutType | 'image/avif';
const FMT_EXT: Record<string, string> = { ...EXT, 'image/avif': 'avif' };

interface Photo { file: File; url: string; crop?: { turn: Turn; ratio: number; rect: Rect } }

const outSize = (w: number, h: number, max: number) => {
  const k = Math.min(1, Math.sqrt(MAX_PIXELS / (w * h)), max / Math.max(w, h));
  return { k, w: Math.max(1, Math.floor(w * k)), h: Math.max(1, Math.floor(h * k)) };
};

export default function PhotoEditor() {
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [sel, setSel] = useState(0);
  const [bmp, setBmp] = useState<ImageBitmap | null>(null);
  const [mode, setMode] = useState<'adjust' | 'crop'>('adjust');
  const [adjust, setAdjust] = useState<Adjust>(NEUTRAL);
  const [look, setLook] = useState('');
  const [presets, setPresets] = useState<Look[]>(() => loadPresets());
  const [presetName, setPresetName] = useState('');
  const [lut, setLut] = useState<Lut | null>(null);
  const [lutMix, setLutMix] = useState(100);
  const [compare, setCompare] = useState(false);
  const [fmt, setFmt] = useState<Fmt>('same');
  const [quality, setQuality] = useState(90);
  const [keepExif, setKeepExif] = useState(false);
  const [busy, setBusy] = useState('');
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState('');
  const [note, setNote] = useState('');
  const [hist, setHist] = useState<number[][] | null>(null);
  const [fps, setFps] = useState(0);

  // Crop state for the photo shown.
  const [turn, setTurn] = useState<Turn>(NO_TURN);
  const [ratio, setRatio] = useState(0);
  const [rect, setRect] = useState<Rect>({ x: 0, y: 0, w: 0, h: 0 });

  const view = useRef<HTMLCanvasElement>(null);
  const renderer = useRef<PhotoRenderer | null>(null);
  const histCanvas = useRef<HTMLCanvasElement>(null);
  const frames = useRef<number[]>([]);
  const photo = photos[sel];

  const { W, H } = bmp ? turnedSize(bmp.width, bmp.height, turn) : { W: 0, H: 0 };
  // A small copy of the uncropped photo, for the crop screen.
  const small = useMemo(() => {
    if (!bmp) return null;
    const k = Math.min(1, PREVIEW / Math.max(bmp.width, bmp.height));
    return drawTurned(bmp, NO_TURN, undefined, k);
  }, [bmp]);

  // Open the selected photo.
  useEffect(() => {
    if (!photo) { setBmp(null); return; }
    let live = true;
    createImageBitmap(photo.file, { imageOrientation: 'from-image' }).then((b) => {
      if (!live) { b.close(); return; }
      const c = photo.crop;
      const t = c?.turn ?? NO_TURN;
      const s = turnedSize(b.width, b.height, t);
      setTurn(t); setRatio(c?.ratio ?? 0); setRect(c?.rect ?? fitRect(s.W, s.H, 0));
      setBmp(b);
    }, () => setError(`Couldn’t read ${photo.file.name}. This browser may not support its format.`));
    return () => { live = false; };
  }, [photo]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => bmp?.close(), [bmp]);
  useEffect(() => () => { renderer.current?.dispose(); photos.forEach((p) => URL.revokeObjectURL(p.url)); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Keep the crop with its photo, for batch export.
  useEffect(() => {
    if (!bmp || !rect.w) return;
    setPhotos((ps) => ps.map((p, i) => (i === sel ? { ...p, crop: { turn, ratio, rect } } : p)));
  }, [turn, ratio, rect]); // eslint-disable-line react-hooks/exhaustive-deps

  const changeTurn = (t: Turn) => {
    setTurn(t);
    if (bmp && t.rot !== turn.rot) { const s = turnedSize(bmp.width, bmp.height, t); setRect(fitRect(s.W, s.H, ratio)); }
  };
  const changeRatio = (r: number) => { setRatio(r); setRect(fitRect(W, H, r)); };

  // The preview canvas goes away in crop mode; start again on the new one.
  useEffect(() => { if (mode !== 'adjust') { renderer.current?.dispose(); renderer.current = null; } }, [mode]);

  // Upload the cropped preview to the graphics chip when the photo or crop changes.
  const [source, setSource] = useState(0);
  useEffect(() => {
    if (!bmp || !rect.w || mode !== 'adjust' || !view.current) return;
    try {
      renderer.current ??= new PhotoRenderer(view.current, true);
      const k = Math.min(1, PREVIEW / Math.max(rect.w, rect.h));
      renderer.current.setSource(drawTurned(bmp, turn, rect, k));
      setSource((n) => n + 1);
    } catch (e) { setError((e as Error).message); }
  }, [bmp, turn, rect, mode]);
  useEffect(() => { renderer.current?.setLut(lut); setSource((n) => n + 1); }, [lut]);

  // Draw on every change, at most once a frame; the histogram follows when the sliders rest.
  const histTimer = useRef(0);
  useEffect(() => {
    const r = renderer.current;
    if (!r || !source) return;
    const id = requestAnimationFrame(() => {
      const t0 = performance.now();
      r.render(compare ? NEUTRAL : adjust, compare ? 0 : lutMix / 100);
      r.gl.finish();
      const f = frames.current;
      f.push(performance.now() - t0);
      if (f.length > 20) f.shift();
      clearTimeout(histTimer.current);
      histTimer.current = window.setTimeout(() => {
        if (view.current) setHist(histogram(view.current));
        setFps(Math.min(60, Math.round(1000 / Math.max(1, f.reduce((a, b) => a + b, 0) / f.length))));
      }, 150);
    });
    return () => cancelAnimationFrame(id);
  }, [adjust, lutMix, compare, source]);

  // Histogram drawing.
  useEffect(() => {
    const c = histCanvas.current;
    if (!c || !hist) return;
    const ctx = c.getContext('2d')!;
    const w = (c.width = 256), h = (c.height = 80);
    ctx.clearRect(0, 0, w, h);
    const max = Math.max(1, ...hist.flatMap((b) => b.slice(1, 63)));
    const colors = ['rgba(230,60,60,.55)', 'rgba(60,180,80,.55)', 'rgba(60,110,230,.55)', 'rgba(140,140,140,.45)'];
    ctx.globalCompositeOperation = 'source-over';
    hist.forEach((bins, ch) => {
      ctx.fillStyle = colors[ch];
      ctx.beginPath(); ctx.moveTo(0, h);
      bins.forEach((v, i) => ctx.lineTo((i / 63) * w, h - Math.min(1, v / max) * (h - 2)));
      ctx.lineTo(w, h); ctx.closePath(); ctx.fill();
    });
  }, [hist]);

  const add = (files: File[]) => {
    const imgs = files.filter((f) => f.type.startsWith('image/') || /\.(avif|heic|heif|bmp)$/i.test(f.name));
    if (!imgs.length) { setError('Choose photos (JPEG, PNG, WebP or AVIF).'); return; }
    setError('');
    setPhotos((ps) => {
      if (!ps.length) setSel(0);
      return [...ps, ...imgs.map((file) => ({ file, url: URL.createObjectURL(file) }))];
    });
  };

  const set = (k: AdjustKey, v: number) => { setAdjust((a) => ({ ...a, [k]: v })); setLook(''); };
  const applyLook = (l: Look) => { setAdjust(withLook(l)); setLook(l.name); };
  const reset = () => { setAdjust(NEUTRAL); setLook(''); setLut(null); setLutMix(100); };

  const savePreset = () => {
    const name = presetName.trim();
    if (!name) return;
    const next = [...presets.filter((p) => p.name !== name), { name, adjust: changed(adjust) }];
    setPresets(next); savePresets(next); setPresetName(''); setLook(name);
  };
  const deletePreset = (name: string) => { const next = presets.filter((p) => p.name !== name); setPresets(next); savePresets(next); };

  const loadLut = async (files: File[]) => {
    const f = files[0];
    if (!f) return;
    try { setLut(parseCube(await f.text(), f.name.replace(/\.cube$/i, ''))); setLutMix(100); setError(''); } catch (e) { setError((e as Error).message); }
  };

  // ---- Export -----------------------------------------------------------------------------

  const exporter = useRef<PhotoRenderer | null>(null);
  const exportOne = useCallback(async (p: Photo, b: ImageBitmap | null): Promise<{ name: string; blob: Blob; w: number; h: number; scaled: boolean }> => {
    const img = b ?? (await createImageBitmap(p.file, { imageOrientation: 'from-image' }));
    try {
      exporter.current ??= new PhotoRenderer(document.createElement('canvas'), true);
      const ex = exporter.current;
      ex.setLut(lut);
      const t = p.crop?.turn ?? NO_TURN;
      const s = turnedSize(img.width, img.height, t);
      const r = p.crop?.rect ?? fitRect(s.W, s.H, 0);
      const o = outSize(r.w, r.h, ex.maxSize);
      ex.setSource(drawTurned(img, t, r, o.k));
      ex.render(adjust, lutMix / 100);
      const type = fmt === 'same' ? (p.file.type === 'image/avif' ? 'image/avif' : sameType(p.file)) : fmt;
      const canvas = ex.canvas as HTMLCanvasElement;
      let blob = type === 'image/avif' ? await encodeAvif(canvas, quality / 100) : await encodeCanvas(canvas, type, quality / 100);
      if (keepExif && type === 'image/jpeg') blob = new Blob([copyExif(await p.file.arrayBuffer(), new Uint8Array(await blob.arrayBuffer())) as BlobPart], { type });
      return { name: renameExt(p.file.name, `edited.${FMT_EXT[type]}`), blob, w: canvas.width, h: canvas.height, scaled: o.k < 1 };
    } finally {
      if (!b) img.close();
    }
  }, [adjust, lut, lutMix, fmt, quality, keepExif]);

  const download = async () => {
    if (!photo || !bmp) return;
    setError(''); setBusy('Saving…'); setNote('');
    try {
      const r = await exportOne(photo, bmp);
      downloadBlob(r.blob, r.name);
      setNote(`${r.name}: ${r.w} × ${r.h}, ${formatBytes(r.blob.size)}${r.scaled ? '. Scaled to about 16 megapixels, the most phones can handle.' : ''}`);
    } catch (e) { setError((e as Error).message); }
    setBusy('');
  };

  const downloadAll = async () => {
    setError(''); setNote(''); setProgress(0);
    const files: { name: string; data: Uint8Array }[] = [];
    const used = new Set<string>();
    try {
      for (const [i, p] of photos.entries()) {
        setBusy(`Saving photo ${i + 1} of ${photos.length}…`);
        const r = await exportOne(p, null);
        let name = r.name;
        for (let n = 2; used.has(name); n++) name = r.name.replace(/(\.[^.]+)$/, ` (${n})$1`);
        used.add(name);
        files.push({ name, data: new Uint8Array(await r.blob.arrayBuffer()) });
        setProgress((i + 1) / photos.length);
      }
      const zip = await zipFiles(files);
      downloadBlob(zip, 'edited-photos.zip');
      setNote(`Saved ${files.length} photos with the same edits: ${formatBytes(zip.size)}.`);
    } catch (e) { setError((e as Error).message); }
    setBusy(''); setProgress(0);
  };

  const holdKey = (down: boolean) => (e: KeyboardEvent) => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); setCompare(down); } };
  const lossy = fmt !== 'image/png' && !(fmt === 'same' && photo && sameType(photo.file) === 'image/png');
  const looks = [...LOOKS, ...presets];

  return (
    <Stack>
      <Dropzone accept="image/*,.avif,.heic" onFiles={add}>
        {photos.length ? <>{photos.length} photo{photos.length > 1 ? 's' : ''}: drop more, or <u>browse</u></> : <>Drop photos here, or <u>browse</u></>}
      </Dropzone>
      {error && <ErrorText>{error}</ErrorText>}

      {photos.length > 1 && (
        <div className="pe-strip" role="group" aria-label="Photos">
          {photos.map((p, i) => (
            <button key={p.url} type="button" className="pe-thumb" aria-pressed={i === sel} onClick={() => setSel(i)}>
              <img src={p.url} alt={p.file.name} />
            </button>
          ))}
        </div>
      )}

      {photo && bmp && (
        <>
          <Row align="center">
            <Segmented label="Mode" value={mode} onChange={setMode} options={[{ value: 'adjust', label: 'Adjust' }, { value: 'crop', label: 'Crop & rotate' }]} />
            {mode === 'adjust' && (
              <span className="shrink push u-d-flex-gap-6">
                <Button onPointerDown={() => setCompare(true)} onPointerUp={() => setCompare(false)} onPointerLeave={() => setCompare(false)} onKeyDown={holdKey(true)} onKeyUp={holdKey(false)} aria-pressed={compare}>Hold to compare</Button>
                <Button variant="ghost" onClick={reset} disabled={isNeutral(adjust) && !lut}>Reset</Button>
              </span>
            )}
          </Row>

          {mode === 'crop' ? (
            <>
              <Row align="center"><TurnControls ratio={ratio} onRatio={changeRatio} turn={turn} onTurn={changeTurn} /></Row>
              {small && <CropStage src={small} turn={turn} W={W} H={H} ratio={ratio} rect={rect} onRect={setRect} />}
              <Row align="center">
                <span className="mono small shrink">{rect.w} × {rect.h}px <span className="muted">of {W} × {H}</span></span>
                <Button variant="ghost" onClick={() => setRect(fitRect(W, H, ratio))}>Reset crop</Button>
                <Button variant="primary" className="push" onClick={() => setMode('adjust')}>Done</Button>
              </Row>
            </>
          ) : (
            <div className="pe-layout">
              <div className="pe-view">
                <canvas ref={view} className="pe-canvas" role="img" aria-label={compare ? 'The original photo' : 'The edited photo'} data-testid="pe-view" />
                {compare && <span className="pe-badge">Original</span>}
              </div>
              <Panel className="stack pe-side">
                <canvas ref={histCanvas} className="pe-hist" role="img" aria-label="Histogram of the edited photo" />
                {fps > 0 && <Note className="muted small" data-testid="pe-speed">Live preview: about {fps} frames a second</Note>}
                {SLIDERS.map((g) => (
                  <fieldset key={g.group} className="pe-group">
                    <legend>{g.group}</legend>
                    {g.items.map(([k, label, min]) => (
                      <div className="pe-slider" key={k}>
                        <label htmlFor={`pe-${k}`}>{label}</label>
                        <input id={`pe-${k}`} type="range" min={min} max={100} value={adjust[k]} onChange={(e) => set(k, Number(e.target.value))} onDoubleClick={() => set(k, 0)} />
                        <output htmlFor={`pe-${k}`} className="mono small">{adjust[k] > 0 && min < 0 ? '+' : ''}{adjust[k]}</output>
                      </div>
                    ))}
                  </fieldset>
                ))}
              </Panel>
            </div>
          )}

          {mode === 'adjust' && (
            <>
              <Panel className="stack">
                <h3 className="pe-h">Looks</h3>
                <Chips>
                  <Chip aria-pressed={isNeutral(adjust)} onClick={() => { setAdjust(NEUTRAL); setLook(''); }}>Original</Chip>
                  {looks.map((l) => <Chip key={l.name} aria-pressed={look === l.name} onClick={() => applyLook(l)}>{l.name}</Chip>)}
                </Chips>
                <Row>
                  <Fixed width={260}>
                    <Field label="Save these settings as a look" htmlFor="pe-preset"><input id="pe-preset" type="text" value={presetName} onChange={(e) => setPresetName(e.target.value)} placeholder="My look" onKeyDown={(e) => { if (e.key === 'Enter') savePreset(); }} /></Field>
                  </Fixed>
                  <Button onClick={savePreset} disabled={!presetName.trim() || isNeutral(adjust)}>Save look</Button>
                  {presets.some((p) => p.name === look) && <Button variant="ghost" onClick={() => deletePreset(look)}>Delete “{look}”</Button>}
                </Row>
                <Row align="center">
                  <label className="btn shrink pe-file">
                    <input type="file" accept=".cube" className="pe-file-input" onChange={(e) => { void loadLut([...(e.target.files ?? [])]); e.target.value = ''; }} />
                    {lut ? 'Replace LUT…' : 'Add a color grading LUT (.cube)…'}
                  </label>
                  {lut && <span className="shrink small">Color grading: <b>{lut.name}</b> ({lut.size}³)</span>}
                </Row>
                {lut && (
                  <Row align="center">
                    <Fixed width={260}>
                      <label htmlFor="pe-lut">LUT strength: {lutMix}%</label>
                      <input id="pe-lut" type="range" min={0} max={100} value={lutMix} onChange={(e) => setLutMix(Number(e.target.value))} />
                    </Fixed>
                    <Button variant="ghost" onClick={() => setLut(null)}>Remove LUT</Button>
                  </Row>
                )}
              </Panel>

              <Panel className="stack">
                <Row align="center">
                  <Segmented<Fmt> label="Format" value={fmt} onChange={setFmt} options={[{ value: 'same', label: 'Same format' }, { value: 'image/jpeg', label: 'JPEG' }, { value: 'image/png', label: 'PNG' }, { value: 'image/webp', label: 'WebP' }, { value: 'image/avif', label: 'AVIF' }]} />
                  {lossy && (
                    <Fixed width={200}>
                      <label htmlFor="pe-q">Quality: {quality}</label>
                      <input id="pe-q" type="range" min={40} max={100} value={quality} onChange={(e) => setQuality(Number(e.target.value))} />
                    </Fixed>
                  )}
                </Row>
                <Checkbox label="Keep camera info (EXIF) in JPEG files" checked={keepExif} onChange={(e) => setKeepExif(e.target.checked)} />
                <Note className="muted small">{keepExif ? 'Keeps the camera, date and settings, and any location in the photo. The old thumbnail is left out.' : 'Camera info and location are removed.'}{fmt === 'image/avif' ? ' AVIF is encoded on this device and can take a few seconds for a large photo.' : ''}</Note>
                <Row>
                  <Button variant="primary" icon="download" onClick={download} disabled={!!busy}>Download photo</Button>
                  {photos.length > 1 && <Button icon="download" onClick={downloadAll} disabled={!!busy}>Apply to all {photos.length} photos (ZIP)</Button>}
                </Row>
                {busy && (
                  <div className="stack">
                    {progress > 0 && <Meter value={progress} label="Progress" />}
                    <Note aria-live="polite">{busy}</Note>
                  </div>
                )}
                {note && <Note data-testid="pe-saved" aria-live="polite">{note}</Note>}
                {photos.length > 1 && <Note className="muted small">“Apply to all” uses these adjustments, look and LUT on every photo, each with its own crop.</Note>}
              </Panel>
            </>
          )}
        </>
      )}
    </Stack>
  );
}
