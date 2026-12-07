import { useEffect, useRef, useState, type PointerEvent as RPointerEvent } from 'react';
import Icon from '../../components/Icon';
import { downloadBlob, Dropzone, formatBytes, Segmented } from '../../components/ui';
import { encodeCanvas, EXT, renameExt, sameType, type OutType } from '../../lib/image';
import { Button, Row, Stack } from '../../components/ds';

interface Rect { x: number; y: number; w: number; h: number }
type Handle = 'move' | 'nw' | 'ne' | 'sw' | 'se';
type Fmt = 'same' | OutType;

const RATIOS: [string, number][] = [['Free', 0], ['1:1', 1], ['4:3', 4 / 3], ['3:2', 3 / 2], ['16:9', 16 / 9], ['4:5', 4 / 5], ['9:16', 9 / 16]];
const MIN = 8;

/** Largest rect of the given ratio, centred in W×H (whole image for Free). */
function fitRect(W: number, H: number, ratio: number): Rect {
  if (!ratio) return { x: 0, y: 0, w: W, h: H };
  let w = W, h = W / ratio;
  if (h > H) { h = H; w = H * ratio; }
  return { x: Math.round((W - w) / 2), y: Math.round((H - h) / 2), w: Math.round(w), h: Math.round(h) };
}

export default function ImageCropper() {
  const [file, setFile] = useState<File | null>(null);
  const [bmp, setBmp] = useState<ImageBitmap | null>(null);
  const [rot, setRot] = useState(0);
  const [flipH, setFlipH] = useState(false);
  const [flipV, setFlipV] = useState(false);
  const [ratio, setRatio] = useState(0);
  const [rect, setRect] = useState<Rect>({ x: 0, y: 0, w: 0, h: 0 });
  const [fmt, setFmt] = useState<Fmt>('same');
  const [result, setResult] = useState<{ blob: Blob; url: string; name: string } | null>(null);
  const [error, setError] = useState('');
  const canvas = useRef<HTMLCanvasElement>(null);
  const drag = useRef<{ h: Handle; px: number; py: number; start: Rect; k: number } | null>(null);

  const W = bmp ? (rot % 180 ? bmp.height : bmp.width) : 0;
  const H = bmp ? (rot % 180 ? bmp.width : bmp.height) : 0;

  // Draw the rotated/flipped image at full resolution into the visible canvas.
  useEffect(() => {
    const c = canvas.current;
    if (!c || !bmp) return;
    c.width = W; c.height = H;
    const ctx = c.getContext('2d')!;
    ctx.save();
    ctx.translate(W / 2, H / 2);
    ctx.rotate((rot * Math.PI) / 180);
    ctx.scale(flipH ? -1 : 1, flipV ? -1 : 1);
    ctx.drawImage(bmp, -bmp.width / 2, -bmp.height / 2);
    ctx.restore();
  }, [bmp, rot, flipH, flipV, W, H]);

  useEffect(() => { if (bmp) setRect(fitRect(W, H, ratio)); }, [bmp, rot, ratio, W, H]);
  useEffect(() => { setResult((r) => { if (r) URL.revokeObjectURL(r.url); return null; }); }, [rect, fmt, flipH, flipV]);
  useEffect(() => () => bmp?.close(), [bmp]);

  const load = async (files: File[]) => {
    const f = files.find((x) => x.type.startsWith('image/') || /\.(avif|heic|bmp)$/i.test(x.name));
    if (!f) return;
    setError('');
    try {
      const b = await createImageBitmap(f, { imageOrientation: 'from-image' });
      setFile(f); setRot(0); setFlipH(false); setFlipV(false); setBmp(b);
    } catch { setError('Couldn’t read that image. This browser may not support its format.'); }
  };

  const down = (h: Handle) => (e: RPointerEvent) => {
    e.preventDefault(); e.stopPropagation();
    const box = canvas.current!.getBoundingClientRect();
    (e.target as Element).setPointerCapture(e.pointerId);
    drag.current = { h, px: e.clientX, py: e.clientY, start: rect, k: W / box.width };
  };
  const move = (e: RPointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const dx = (e.clientX - d.px) * d.k;
    const dy = (e.clientY - d.py) * d.k;
    const s = d.start;
    if (d.h === 'move') {
      setRect({ ...s, x: Math.round(Math.min(Math.max(0, s.x + dx), W - s.w)), y: Math.round(Math.min(Math.max(0, s.y + dy), H - s.h)) });
      return;
    }
    // Anchor is the opposite corner; the dragged corner follows the pointer.
    const ax = d.h.includes('w') ? s.x + s.w : s.x;
    const ay = d.h.includes('n') ? s.y + s.h : s.y;
    let cx = (d.h.includes('w') ? s.x : s.x + s.w) + dx;
    let cy = (d.h.includes('n') ? s.y : s.y + s.h) + dy;
    cx = Math.min(Math.max(0, cx), W); cy = Math.min(Math.max(0, cy), H);
    let w = Math.max(MIN, Math.abs(cx - ax));
    let h = Math.max(MIN, Math.abs(cy - ay));
    if (ratio) {
      if (w / h > ratio) w = h * ratio; else h = w / ratio;
      const maxW = d.h.includes('w') ? ax : W - ax;
      const maxH = d.h.includes('n') ? ay : H - ay;
      if (w > maxW) { w = maxW; h = w / ratio; }
      if (h > maxH) { h = maxH; w = h * ratio; }
    }
    const x = d.h.includes('w') ? ax - w : ax;
    const y = d.h.includes('n') ? ay - h : ay;
    setRect({ x: Math.round(x), y: Math.round(y), w: Math.round(w), h: Math.round(h) });
  };
  const up = () => { drag.current = null; };

  const crop = async () => {
    if (!file || !canvas.current) return;
    const out = document.createElement('canvas');
    out.width = rect.w; out.height = rect.h;
    out.getContext('2d')!.drawImage(canvas.current, rect.x, rect.y, rect.w, rect.h, 0, 0, rect.w, rect.h);
    const type = fmt === 'same' ? sameType(file) : fmt;
    try {
      const blob = await encodeCanvas(out, type, 0.92);
      setResult({ blob, url: URL.createObjectURL(blob), name: renameExt(file.name, `cropped.${EXT[type]}`) });
    } catch (e) { setError((e as Error).message); }
  };

  const pct = (v: number, of: number) => `${(v / of) * 100}%`;

  return (
    <Stack>
      <Dropzone accept="image/*" multiple={false} onFiles={load}>{file ? <><b>{file.name}</b> · {formatBytes(file.size)} — drop another to replace</> : <>Drop an image here, or <u>browse</u></>}</Dropzone>
      {error && <p className="error">{error}</p>}
      {bmp && (
        <>
          <Row align="center">
            <Segmented value={String(ratio)} onChange={(v) => setRatio(Number(v))} options={RATIOS.map(([l, r]) => ({ value: String(r), label: l }))} />
            <span className="shrink u-d-flex-gap-6">
              <Button onClick={() => setRot((rot + 270) % 360)} aria-label="Rotate left">↺</Button>
              <Button onClick={() => setRot((rot + 90) % 360)} aria-label="Rotate right">↻</Button>
              <button className={'btn' + (flipH ? ' primary' : '')} onClick={() => setFlipH(!flipH)} aria-pressed={flipH}>⇋ Flip</button>
              <button className={'btn' + (flipV ? ' primary' : '')} onClick={() => setFlipV(!flipV)} aria-pressed={flipV}>⇵ Flip</button>
            </span>
          </Row>
          <div className="crop-wrap">
            <div className="crop-stage" onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
              <canvas ref={canvas} />
              <div className="crop-box" style={{ left: pct(rect.x, W), top: pct(rect.y, H), width: pct(rect.w, W), height: pct(rect.h, H) }} onPointerDown={down('move')}>
                {(['nw', 'ne', 'sw', 'se'] as const).map((h) => (
                  <span key={h} className="crop-handle" onPointerDown={down(h)}
                    style={{ left: h.includes('w') ? 0 : '100%', top: h.includes('n') ? 0 : '100%', cursor: h === 'nw' || h === 'se' ? 'nwse-resize' : 'nesw-resize' }} />
                ))}
              </div>
            </div>
          </div>
          <Row align="center">
            <span className="mono small shrink">{rect.w} × {rect.h}px <span className="muted">of {W} × {H}</span></span>
            <Button variant="ghost" onClick={() => setRect(fitRect(W, H, ratio))}>Reset</Button>
            <span className="shrink push">
              <Segmented<Fmt> value={fmt} onChange={setFmt} options={[{ value: 'same', label: 'Same format' }, { value: 'image/jpeg', label: 'JPEG' }, { value: 'image/png', label: 'PNG' }, { value: 'image/webp', label: 'WebP' }]} />
            </span>
            <Button variant="primary" onClick={crop}><Icon name="crop" size={15} />Crop</Button>
          </Row>
          {result && (
            <div className="panel result-card row center">
              <img className="u-maxw-120-maxh-90-r-6-flex-0-0-auto" src={result.url} alt="Cropped result" />
              <span>{result.name}<div className="muted small">{rect.w} × {rect.h}px · {formatBytes(result.blob.size)}</div></span>
              <Button variant="primary" onClick={() => downloadBlob(result.blob, result.name)}><Icon name="download" size={15} />Download</Button>
            </div>
          )}
        </>
      )}
    </Stack>
  );
}
