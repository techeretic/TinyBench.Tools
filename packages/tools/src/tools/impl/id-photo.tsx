// ID Photo Maker (TOOL-125): turns a photo of a face into a passport, visa or ID photo. The face
// detector (from Blur Faces) finds the eyes and chin, the background remover (from Background
// Remover) finds the top of the head and replaces the background, and the photo is levelled,
// scaled and placed by the document's rules. Exports one photo at 300 DPI and a 4 × 6 in or
// 10 × 15 cm print sheet of copies with cut marks.
import { useEffect, useMemo, useRef, useState } from 'react';
import ModelPanel from '../../components/ModelPanel';
import { Button, Checkbox, Dropzone, ErrorText, Field, Note, Row, Segmented, Slider, Stack, downloadBlob, formatBytes } from '../../components/ds';
import { ModelSession, useModel } from '../../lib/ai-runtime';
import { CUTOUT_MODELS, edgeCurve, fitPixels, modelPixels, render, toInput, toMask } from '../../lib/cutout';
import { FACE_MODEL, detect, type Box } from '../../lib/detect';
import {
  PRESETS, SHEETS, bestSheet, checks, crownFromMask, eyesFrom, mmToPx, place, presetPx, setJpegDpi, type Face, type Placement,
} from '../../lib/id-photo';

const DPI = 300;
const CUT = CUTOUT_MODELS.quick;
const BACKGROUNDS = [
  { value: 'preset', label: 'As the document asks' },
  { value: '#ffffff', label: 'White' },
  { value: '#f5f4ef', label: 'Off-white' },
  { value: '#e9e9e7', label: 'Light grey' },
];

interface Found {
  face: Face;
  box: Box;
  /** The subject cut out of the region around the head, transparent elsewhere. */
  cut: HTMLCanvasElement;
  region: { x: number; y: number; w: number; h: number };
  yaw: number;
  light: number;
  crownCut: boolean;
}

function canvas(w: number, h: number) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return { c, ctx: c.getContext('2d', { willReadFrequently: true })! };
}

/** Mean brightness of a rectangle of an image. */
function brightness(img: CanvasImageSource, x: number, y: number, w: number, h: number) {
  const { ctx } = canvas(32, 32);
  ctx.drawImage(img, x, y, Math.max(1, w), Math.max(1, h), 0, 0, 32, 32);
  const d = ctx.getImageData(0, 0, 32, 32).data;
  let s = 0;
  for (let i = 0; i < d.length; i += 4) s += 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2];
  return s / (d.length / 4);
}

/** Draws the photo for a preset: background, then the cut-out subject levelled, scaled and placed. */
function draw(f: Found, pl: Placement, W: number, H: number, bg: string, k = 1) {
  const { c, ctx } = canvas(Math.round(W * k), Math.round(H * k));
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.imageSmoothingQuality = 'high';
  ctx.setTransform(k, 0, 0, k, 0, 0);
  ctx.translate(pl.eyeX, pl.eyeY);
  ctx.rotate(pl.rotate);
  ctx.scale(pl.scale, pl.scale);
  ctx.translate(-f.face.eyeX, -f.face.eyeY);
  ctx.drawImage(f.cut, f.region.x, f.region.y, f.region.w, f.region.h);
  return c;
}

async function jpeg(c: HTMLCanvasElement) {
  const b = await new Promise<Blob>((res, rej) => c.toBlob((x) => (x ? res(x) : rej(new Error('Could not encode the image.'))), 'image/jpeg', 0.95));
  return new Blob([setJpegDpi(new Uint8Array(await b.arrayBuffer()), DPI) as BlobPart], { type: 'image/jpeg' });
}

export default function IdPhoto() {
  const faceModel = useModel(FACE_MODEL);
  const cutModel = useModel(CUT.id);
  const [presetId, setPresetId] = useState(PRESETS[0].id);
  const [bgChoice, setBgChoice] = useState('preset');
  const [photo, setPhoto] = useState<{ bmp: ImageBitmap; name: string } | null>(null);
  const [found, setFound] = useState<Found | null>(null);
  const [size, setSize] = useState(100);
  const [shift, setShift] = useState(0);
  const [guides, setGuides] = useState(true);
  const [sheet, setSheet] = useState<string>('4x6');
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [saved, setSaved] = useState('');
  const preview = useRef<HTMLCanvasElement>(null);
  const sessions = useRef<Record<string, ModelSession>>({});
  useEffect(() => () => { Object.values(sessions.current).forEach((s) => s.close()); }, []);
  useEffect(() => () => photo?.bmp.close(), [photo]);

  const preset = PRESETS.find((p) => p.id === presetId)!;
  const bg = bgChoice === 'preset' ? preset.background : bgChoice;
  const { w: W, h: H } = presetPx(preset, DPI);
  const ready = faceModel.status === 'ready' && cutModel.status === 'ready';

  const open = async (files: File[]) => {
    const f = files[0];
    if (!f) return;
    setError(''); setFound(null); setSaved('');
    try {
      let bmp = await createImageBitmap(f, { imageOrientation: 'from-image' });
      const fit = fitPixels(bmp.width, bmp.height);
      if (fit.scaled) { const s = await createImageBitmap(bmp, { resizeWidth: fit.w, resizeHeight: fit.h, resizeQuality: 'high' }); bmp.close(); bmp = s; }
      setPhoto({ bmp, name: f.name });
    } catch { setError(`${f.name} couldn’t be opened as an image.`); }
  };

  const session = async (m: typeof faceModel) => (sessions.current[m.spec.id] ??= await ModelSession.open(m.spec, m.backend!));

  // Find the face and cut out the head and shoulders once both models and a photo are there.
  useEffect(() => {
    if (!photo || !ready || found) return;
    let cancel = false;
    (async () => {
      setError('');
      try {
        setBusy('Finding the face…');
        const faces = await detect(photo.bmp, await session(faceModel), 'face');
        if (cancel) return;
        if (!faces.length) { setError('No face was found. Use a photo of one person facing the camera, with the whole head in the picture.'); setBusy(''); return; }
        const box = faces.reduce((a, b) => (b.w * b.h > a.w * a.h ? b : a));
        const eyes = box.points ? eyesFrom(box.points) : { x: box.x + box.w / 2, y: box.y + box.h * 0.4, angle: 0, dist: box.w * 0.4 };
        // The region the background remover sees: the head and shoulders, about 3 face heights square.
        // The region the background remover sees: head and shoulders, about 4.4 × 4 face heights.
        const rw = box.h * 4.4, rh = box.h * 4;
        const rx = Math.max(0, eyes.x - rw / 2), ry = Math.max(0, box.y - box.h * 1.1);
        const region = { x: rx, y: ry, w: Math.min(photo.bmp.width - rx, rw), h: Math.min(photo.bmp.height - ry, rh) };
        const k = Math.min(1, 1600 / Math.max(region.w, region.h));
        const crop = canvas(Math.round(region.w * k), Math.round(region.h * k));
        crop.ctx.imageSmoothingQuality = 'high';
        crop.ctx.drawImage(photo.bmp, region.x, region.y, region.w, region.h, 0, 0, crop.c.width, crop.c.height);
        setBusy('Removing the background…');
        const s = await session(cutModel);
        const outT = await s.run({ [s.inputs[0]]: { type: 'float32', dims: [1, 3, CUT.size, CUT.size], data: toInput(modelPixels(crop.c, CUT.size), CUT.size) } }, [s.outputs[0]]);
        if (cancel) return;
        const mask = toMask(outT[s.outputs[0]].data as Float32Array, CUT.normalize);
        const cut = render(crop.c, mask, CUT.size, crop.c.width, crop.c.height, { kind: 'none' }, edgeCurve(0.35, 0));
        const crown = crownFromMask(mask, CUT.size, CUT.size, region, box.x + box.w * 0.15, box.x + box.w * 0.85, eyes.y);
        const crownY = crown ?? box.y - box.h * 0.3;
        const nose = box.points ? box.points[4] : eyes.x;
        const l = brightness(photo.bmp, box.x + box.w * 0.15, box.y + box.h * 0.3, box.w * 0.3, box.h * 0.5);
        const r = brightness(photo.bmp, box.x + box.w * 0.55, box.y + box.h * 0.3, box.w * 0.3, box.h * 0.5);
        setFound({
          face: { eyeX: eyes.x, eyeY: eyes.y, angle: eyes.angle, chinY: box.y + box.h, crownY },
          box, cut, region, yaw: Math.abs(nose - eyes.x) / Math.max(1, eyes.dist), light: Math.abs(l - r) / Math.max(1, l, r),
          crownCut: crown !== null && crown <= region.y + 1 && region.y <= 0.5,
        });
        if (faces.length > 1) setError(`${faces.length} faces were found; the largest one is used.`);
      } catch (e) { setError(`Couldn’t process the photo: ${(e as Error).message}`); }
      setBusy('');
    })();
    return () => { cancel = true; };
  }, [photo, ready, found]); // eslint-disable-line react-hooks/exhaustive-deps

  const pl = useMemo(() => (found ? place(found.face, preset, DPI, size / 100, shift) : null), [found, preset, size, shift]);
  const list = useMemo(() => (found && pl ? checks(pl, preset, {
    tiltDeg: (found.face.angle * 180) / Math.PI, yaw: found.yaw, light: found.light, upscale: pl.scale, crownCut: found.crownCut,
  }) : []), [found, pl, preset]);

  // Preview: the photo at 2× its print size on screen, with guides for the ranges.
  useEffect(() => {
    const c = preview.current;
    if (!c || !found || !pl) return;
    const k = Math.min(1, 520 / H);
    const img = draw(found, pl, W, H, bg, k);
    c.width = img.width; c.height = img.height;
    const ctx = c.getContext('2d')!;
    ctx.drawImage(img, 0, 0);
    if (!guides) return;
    const y = (mmFromTop: number) => mmToPx(mmFromTop, DPI) * k;
    ctx.lineWidth = 1;
    ctx.setLineDash([5, 4]);
    // Head range: crown band and chin band, from where the crown is placed.
    const crownY = (pl.eyeY - (found.face.eyeY - found.face.crownY) * pl.scale) * k;
    const band = (top: number, bottom: number, color: string) => { ctx.fillStyle = color; ctx.fillRect(0, top, c.width, Math.max(1, bottom - top)); };
    const minChin = crownY + y(preset.head[0]), maxChin = crownY + y(preset.head[1]);
    band(minChin, maxChin, 'rgba(22, 163, 74, 0.18)');
    ctx.strokeStyle = 'rgba(22, 163, 74, 0.9)';
    ctx.beginPath(); ctx.moveTo(0, crownY); ctx.lineTo(c.width, crownY); ctx.stroke();
    if (preset.eyes) {
      band(c.height - y(preset.eyes[1]), c.height - y(preset.eyes[0]), 'rgba(37, 99, 235, 0.16)');
    }
    ctx.strokeStyle = 'rgba(37, 99, 235, 0.9)';
    ctx.beginPath(); ctx.moveTo(0, pl.eyeY * k); ctx.lineTo(c.width, pl.eyeY * k); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(c.width / 2, 0); ctx.lineTo(c.width / 2, c.height); ctx.stroke();
  }, [found, pl, bg, guides, W, H, preset]);

  const savePhoto = async () => {
    if (!found || !pl) return;
    const blob = await jpeg(draw(found, pl, W, H, bg));
    downloadBlob(blob, `${preset.id}-photo.jpg`);
    setSaved(`Saved a ${W} × ${H} px photo at ${DPI} DPI (${formatBytes(blob.size)}): prints at exactly ${preset.w.toFixed(0)} × ${preset.h.toFixed(0)} mm.`);
  };

  const saveSheet = async () => {
    if (!found || !pl) return;
    const sh = SHEETS.find((s) => s.id === sheet)!;
    const SW = mmToPx(sh.w, DPI), SH = mmToPx(sh.h, DPI);
    const one = draw(found, pl, W, H, bg);
    const { c, ctx } = canvas(SW, SH);
    ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, SW, SH);
    const { cells, gap } = bestSheet(SW, SH, W, H, [4, 2, 0].map((g) => mmToPx(g, DPI)));
    for (const p of cells) ctx.drawImage(one, p.x, p.y);
    ctx.strokeStyle = '#555555';
    if (gap >= mmToPx(2, DPI)) {
      // Cut marks: short lines in the gaps at each photo's edges.
      const off = Math.round(gap * 0.15), mark = Math.max(4, Math.round(gap / 2 - off));
      ctx.lineWidth = 2;
      ctx.beginPath();
      for (const p of cells) {
        for (const x of [p.x, p.x + W]) { ctx.moveTo(x, p.y - off); ctx.lineTo(x, p.y - off - mark); ctx.moveTo(x, p.y + H + off); ctx.lineTo(x, p.y + H + off + mark); }
        for (const y of [p.y, p.y + H]) { ctx.moveTo(p.x - off, y); ctx.lineTo(p.x - off - mark, y); ctx.moveTo(p.x + W + off, y); ctx.lineTo(p.x + W + off + mark, y); }
      }
      ctx.stroke();
    } else {
      // Copies touch: thin cut lines along every edge.
      ctx.lineWidth = 1;
      ctx.strokeStyle = '#9a9a9a';
      for (const p of cells) ctx.strokeRect(p.x + 0.5, p.y + 0.5, W - 1, H - 1);
    }
    const blob = await jpeg(c);
    downloadBlob(blob, `${preset.id}-sheet-${sh.id}.jpg`);
    setSaved(`Saved a ${sh.label} sheet with ${cells.length} copies at ${DPI} DPI (${formatBytes(blob.size)}). Print it at 100% (actual size), not “fit to page”.`);
  };

  return (
    <Stack>
      <Field label="Document" htmlFor="ip-preset" hint={preset.note}>
        <select id="ip-preset" value={presetId} onChange={(e) => { setPresetId(e.target.value); setSaved(''); }}>
          {PRESETS.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
        </select>
      </Field>
      <ModelPanel model={faceModel} />
      <ModelPanel model={cutModel} />
      <Dropzone accept="image/*,.heic,.avif" multiple={false} onFiles={open}>
        {photo ? <>{photo.name}: drop another, or <u>browse</u></> : <>Drop a photo of your face, or <u>browse</u></>}
      </Dropzone>
      <Note className="muted small">Best results: face the camera, eyes open, even light, plain wall behind you, and the whole head and shoulders in the picture. Take it from about 1.5 m away rather than at arm’s length.</Note>
      {busy && <Note aria-live="polite">{busy}</Note>}
      {error && <ErrorText>{error}</ErrorText>}

      {found && pl && (
        <>
          <div className="ip-result">
            <figure className="ip-figure">
              <canvas ref={preview} className="ip-preview" role="img" aria-label={`Your ${preset.label} photo`} />
              {guides && <figcaption className="muted small">Green: top of the head and the allowed chin band. Blue: eye line{preset.eyes ? ' and its allowed band' : ''}, and the centre line.</figcaption>}
            </figure>
            <ul className="ip-checks" aria-label="Checks" data-testid="ip-checks">
              {list.map((c, i) => (
                <li key={i} className={c.ok === null ? 'ip-you' : c.ok ? 'ip-ok' : 'ip-warn'}>
                  <span aria-hidden="true">{c.ok === null ? '○' : c.ok ? '✓' : '!'}</span>
                  <span>{c.ok === null ? <span className="sr-only">Check yourself: </span> : c.ok ? null : <span className="sr-only">Warning: </span>}{c.text}</span>
                </li>
              ))}
            </ul>
          </div>
          <Row align="end">
            <Slider id="ip-size" label="Head size" unit="%" min={90} max={110} step={1} value={size} onValue={setSize} />
            <Slider id="ip-shift" label="Move down" unit=" mm" min={-4} max={4} step={0.5} value={shift} onValue={setShift} />
            <Checkbox label="Show guides" checked={guides} onChange={(e) => setGuides(e.target.checked)} />
          </Row>
          <Field label="Background" htmlFor="ip-bg">
            <select id="ip-bg" value={bgChoice} onChange={(e) => setBgChoice(e.target.value)}>
              {BACKGROUNDS.map((b) => <option key={b.value} value={b.value}>{b.label}</option>)}
            </select>
          </Field>
          <Row align="end">
            <Button variant="primary" icon="download" onClick={savePhoto}>Download photo ({W} × {H} px)</Button>
            <Segmented label="Print sheet" value={sheet} onChange={setSheet} options={SHEETS.map((s) => ({ value: s.id, label: s.label }))} />
            <Button icon="download" onClick={saveSheet}>Download print sheet</Button>
          </Row>
          {saved && <Note data-testid="ip-saved">{saved}</Note>}
          <Note className="muted small">Rules change and offices differ: check the issuer’s current photo rules before you submit. Many online applications want the single photo file; printed applications want the sheet, printed at actual size on photo paper.</Note>
        </>
      )}
    </Stack>
  );
}

