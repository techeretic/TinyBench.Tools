// Crop, rotate and flip, shared by Crop & Rotate and the Photo Editor's crop mode (TOOL-122).
import { useEffect, useRef, type PointerEvent as RPointerEvent } from 'react';
import { Segmented } from './ui';
import { Button } from './ds';
import { messages } from '../i18n';
import en from '../i18n/en/crop';

const t = messages('crop', en);

export interface Rect { x: number; y: number; w: number; h: number }
export interface Turn { rot: number; flipH: boolean; flipV: boolean }
type Handle = 'move' | 'nw' | 'ne' | 'sw' | 'se';

export const RATIOS: [string, number][] = [['Free', 0], ['1:1', 1], ['4:3', 4 / 3], ['3:2', 3 / 2], ['16:9', 16 / 9], ['4:5', 4 / 5], ['9:16', 9 / 16]];
const MIN = 8;

export const NO_TURN: Turn = { rot: 0, flipH: false, flipV: false };

/** Size of the image once turned. */
export const turnedSize = (w: number, h: number, t: Turn) => (t.rot % 180 ? { W: h, H: w } : { W: w, H: h });

/** Largest rect of the given ratio, centred in W×H (whole image for Free). */
export function fitRect(W: number, H: number, ratio: number): Rect {
  if (!ratio) return { x: 0, y: 0, w: W, h: H };
  let w = W, h = W / ratio;
  if (h > H) { h = H; w = H * ratio; }
  return { x: Math.round((W - w) / 2), y: Math.round((H - h) / 2), w: Math.round(w), h: Math.round(h) };
}

/**
 * Draws the turned image, cropped to `rect` (in turned pixels), scaled by `k`.
 * With no rect, the whole turned image.
 */
export function drawTurned(src: CanvasImageSource & { width: number; height: number }, t: Turn, rect?: Rect, k = 1, into?: HTMLCanvasElement): HTMLCanvasElement {
  const { W, H } = turnedSize(src.width, src.height, t);
  const r = rect ?? { x: 0, y: 0, w: W, h: H };
  const c = into ?? document.createElement('canvas');
  c.width = Math.max(1, Math.floor(r.w * k + 1e-6)); c.height = Math.max(1, Math.floor(r.h * k + 1e-6));
  const ctx = c.getContext('2d')!;
  ctx.imageSmoothingQuality = 'high';
  ctx.save();
  ctx.scale(k, k);
  ctx.translate(-r.x, -r.y);
  ctx.translate(W / 2, H / 2);
  ctx.rotate((t.rot * Math.PI) / 180);
  ctx.scale(t.flipH ? -1 : 1, t.flipV ? -1 : 1);
  ctx.drawImage(src, -src.width / 2, -src.height / 2);
  ctx.restore();
  return c;
}

/** Ratio choice plus rotate and flip buttons. */
export function TurnControls({ ratio, onRatio, turn, onTurn }: { ratio: number; onRatio: (r: number) => void; turn: Turn; onTurn: (t: Turn) => void }) {
  return (
    <>
      <Segmented label={t('ratio')} value={String(ratio)} onChange={(v) => onRatio(Number(v))} options={RATIOS.map(([l, r]) => ({ value: String(r), label: r ? l : t('free') }))} />
      <span className="shrink inline-group wrap">
        <Button onClick={() => onTurn({ ...turn, rot: (turn.rot + 270) % 360 })} aria-label={t('rotateLeft')}>↺</Button>
        <Button onClick={() => onTurn({ ...turn, rot: (turn.rot + 90) % 360 })} aria-label={t('rotateRight')}>↻</Button>
        <button type="button" className={'btn' + (turn.flipH ? ' primary' : '')} onClick={() => onTurn({ ...turn, flipH: !turn.flipH })} aria-pressed={turn.flipH}>⇋ {t('flip')}</button>
        <button type="button" className={'btn' + (turn.flipV ? ' primary' : '')} onClick={() => onTurn({ ...turn, flipV: !turn.flipV })} aria-pressed={turn.flipV}>⇵ {t('flip')}</button>
      </span>
    </>
  );
}

/**
 * The turned image with a draggable crop box. `src` is drawn at its own resolution (pass a
 * smaller preview for big photos); `rect` is in units of `W`×`H`, the turned full-size image.
 */
export default function CropStage({ src, turn, W, H, ratio, rect, onRect, canvasRef }: {
  src: CanvasImageSource & { width: number; height: number };
  turn: Turn; W: number; H: number; ratio: number; rect: Rect; onRect: (r: Rect) => void;
  canvasRef?: React.RefObject<HTMLCanvasElement | null>;
}) {
  const own = useRef<HTMLCanvasElement>(null);
  const canvas = canvasRef ?? own;
  const drag = useRef<{ h: Handle; px: number; py: number; start: Rect; k: number } | null>(null);

  useEffect(() => {
    if (canvas.current) drawTurned(src, turn, undefined, 1, canvas.current);
  }, [src, turn, canvas]);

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
      onRect({ ...s, x: Math.round(Math.min(Math.max(0, s.x + dx), W - s.w)), y: Math.round(Math.min(Math.max(0, s.y + dy), H - s.h)) });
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
    onRect({ x: Math.round(x), y: Math.round(y), w: Math.round(w), h: Math.round(h) });
  };
  const up = () => { drag.current = null; };
  const pct = (v: number, of: number) => `${(v / of) * 100}%`;

  return (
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
  );
}
