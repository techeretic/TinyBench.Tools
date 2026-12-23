// Screenshot Beautifier (TOOL-124): draws a screenshot on a background with padding, rounded
// corners, a shadow, an optional window frame, annotations and a watermark.
//
// Units: layout is in "points". A screenshot taken at density d (2 on most laptops' high-density
// screens) is img.width / d points wide. Output at scale s is points × s pixels, so a 2× screenshot
// saved at 2× keeps every pixel exactly.
import type { Gradient, ShadowLayer } from './design-presets';

export type Background =
  | { kind: 'gradient'; gradient: Gradient }
  | { kind: 'solid'; color: string }
  | { kind: 'image'; image: CanvasImageSource & { width: number; height: number }; blur: number }
  | { kind: 'none' };
export type Frame = 'none' | 'light' | 'dark';
export type Mark =
  | { type: 'box' | 'arrow' | 'cover' | 'blur' | 'pixelate'; x: number; y: number; x2: number; y2: number; color: string }
  | { type: 'text'; x: number; y: number; text: string; color: string };

export interface Options {
  density: number;
  padding: number;
  radius: number;
  shadow: ShadowLayer[];
  background: Background;
  frame: Frame;
  /** Text in the frame's address pill; empty for a plain title bar. */
  address: string;
  /** Output width / height, or 0 to fit the content. */
  aspect: number;
  marks: Mark[];
  watermark: string;
}

/** Frame title-bar height in points. */
const BAR = 36;

export interface Layout { w: number; h: number; x: number; y: number; sw: number; sh: number; bar: number }

/** Sizes in points: the whole image, and where the framed screenshot sits in it. */
export function layout(imgW: number, imgH: number, o: Pick<Options, 'density' | 'padding' | 'frame' | 'aspect'>): Layout {
  const sw = imgW / o.density, sh = imgH / o.density;
  const bar = o.frame === 'none' ? 0 : BAR;
  let w = sw + 2 * o.padding, h = sh + bar + 2 * o.padding;
  if (o.aspect > 0) {
    if (w / h > o.aspect) h = w / o.aspect; else w = h * o.aspect;
  }
  w = Math.ceil(w); h = Math.ceil(h);
  // Whole points, so a 2× screenshot lands on whole pixels at any whole scale.
  return { w, h, x: Math.round((w - sw) / 2), y: Math.round((h - sh - bar) / 2), sw, sh, bar };
}

/** The largest output scale ≤ `want` that stays within `maxPixels`. */
export const fitScale = (l: Layout, want: number, maxPixels: number) => Math.min(want, Math.sqrt(maxPixels / (l.w * l.h)));

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  const rr = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, rr);
}

function paintBackground(ctx: CanvasRenderingContext2D, bg: Background, W: number, H: number) {
  if (bg.kind === 'none') return;
  if (bg.kind === 'solid') { ctx.fillStyle = bg.color; ctx.fillRect(0, 0, W, H); return; }
  if (bg.kind === 'image') {
    const k = Math.max(W / bg.image.width, H / bg.image.height);
    const w = bg.image.width * k, h = bg.image.height * k;
    if (bg.blur > 0) {
      // Blur by shrinking and enlarging: works in every browser, unlike ctx.filter.
      const f = Math.max(1, bg.blur);
      const t = document.createElement('canvas');
      t.width = Math.max(1, Math.round(W / f)); t.height = Math.max(1, Math.round(H / f));
      const tc = t.getContext('2d')!;
      tc.imageSmoothingQuality = 'high';
      tc.drawImage(bg.image, (W - w) / 2 / f, (H - h) / 2 / f, w / f, h / f);
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(t, 0, 0, W, H);
    } else {
      ctx.drawImage(bg.image, (W - w) / 2, (H - h) / 2, w, h);
    }
    return;
  }
  const g = bg.gradient;
  let grad: CanvasGradient;
  if (g.kind === 'linear') {
    // CSS angles: 0deg points up, clockwise; the line spans the box's corners.
    const a = (g.angle * Math.PI) / 180;
    const dx = Math.sin(a), dy = -Math.cos(a);
    const half = (Math.abs(W * dx) + Math.abs(H * dy)) / 2;
    grad = ctx.createLinearGradient(W / 2 - dx * half, H / 2 - dy * half, W / 2 + dx * half, H / 2 + dy * half);
  } else if (g.kind === 'radial') {
    grad = ctx.createRadialGradient(W / 2, H / 2, 0, W / 2, H / 2, Math.hypot(W, H) / 2);
  } else {
    grad = ctx.createConicGradient(((g.angle - 90) * Math.PI) / 180, W / 2, H / 2);
  }
  for (const [c, p] of g.stops) grad.addColorStop(p / 100, c);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);
}

const hexA = (hex: string, a: number) => `rgb(${[1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(' ')} / ${a})`;

/**
 * The screenshot with redactions and annotations, at its own resolution. Marks are in screenshot
 * pixels. A solid box leaves nothing of what was under it. Blur and pixelation change the real pixels,
 * in steps coarse enough that a line of text can't be read, but some of its light and dark remains.
 */
export function marked(img: CanvasImageSource & { width: number; height: number }, marks: Mark[], density: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = img.width; c.height = img.height;
  const ctx = c.getContext('2d')!;
  ctx.drawImage(img, 0, 0);
  const norm = (m: { x: number; y: number; x2: number; y2: number }) => ({ x: Math.min(m.x, m.x2), y: Math.min(m.y, m.y2), w: Math.abs(m.x2 - m.x), h: Math.abs(m.y2 - m.y) });
  for (const m of marks) {
    if (m.type === 'cover' || m.type === 'blur' || m.type === 'pixelate') {
      const r = norm(m);
      // Outward to whole pixels, so no half-covered edge is left.
      const x = Math.max(0, Math.floor(r.x)), y = Math.max(0, Math.floor(r.y));
      const w = Math.min(c.width, Math.ceil(r.x + r.w)) - x, h = Math.min(c.height, Math.ceil(r.y + r.h)) - y;
      if (w < 1 || h < 1) continue;
      if (m.type === 'cover') { ctx.fillStyle = m.color; ctx.fillRect(x, y, w, h); continue; }
      // About as wide as a letter or wider: larger text needs a larger area, so the steps grow with it.
      const cell = Math.round(Math.min(48 * density, Math.max(16 * density, Math.min(w, h) / 2)) * (m.type === 'pixelate' ? 1 : 0.75));
      const t = document.createElement('canvas');
      t.width = Math.max(1, Math.round(w / cell)); t.height = Math.max(1, Math.round(h / cell));
      const tc = t.getContext('2d')!;
      tc.imageSmoothingQuality = 'high';
      tc.drawImage(c, x, y, w, h, 0, 0, t.width, t.height);
      ctx.imageSmoothingEnabled = m.type === 'blur';
      ctx.imageSmoothingQuality = 'high';
      if (m.type === 'blur') {
        // Twice, through an even smaller copy, so the result is smooth rather than blocky.
        const t2 = document.createElement('canvas');
        t2.width = Math.max(1, Math.round(t.width / 2)); t2.height = Math.max(1, Math.round(t.height / 2));
        t2.getContext('2d')!.drawImage(t, 0, 0, t2.width, t2.height);
        tc.clearRect(0, 0, t.width, t.height);
        tc.drawImage(t2, 0, 0, t.width, t.height);
      }
      ctx.drawImage(t, x, y, w, h);
      ctx.imageSmoothingEnabled = true;
    }
  }
  const lw = 3 * density;
  for (const m of marks) {
    ctx.strokeStyle = m.color; ctx.fillStyle = m.color; ctx.lineWidth = lw; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    if (m.type === 'box') {
      const r = norm(m);
      roundRect(ctx, r.x, r.y, r.w, r.h, 4 * density);
      ctx.stroke();
    } else if (m.type === 'arrow') {
      const a = Math.atan2(m.y2 - m.y, m.x2 - m.x);
      const head = Math.min(18 * density, Math.hypot(m.x2 - m.x, m.y2 - m.y) * 0.6);
      ctx.beginPath(); ctx.moveTo(m.x, m.y);
      ctx.lineTo(m.x2 - Math.cos(a) * head * 0.6, m.y2 - Math.sin(a) * head * 0.6); ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(m.x2, m.y2);
      ctx.lineTo(m.x2 - head * Math.cos(a - 0.45), m.y2 - head * Math.sin(a - 0.45));
      ctx.lineTo(m.x2 - head * Math.cos(a + 0.45), m.y2 - head * Math.sin(a + 0.45));
      ctx.closePath(); ctx.fill();
    } else if (m.type === 'text') {
      const size = 20 * density;
      ctx.font = `600 ${size}px system-ui, -apple-system, "Segoe UI", sans-serif`;
      ctx.textBaseline = 'middle';
      const w = ctx.measureText(m.text).width;
      const pad = 6 * density;
      ctx.fillStyle = hexA('#ffffff', 0.92);
      roundRect(ctx, m.x - pad, m.y - size / 2 - pad, w + 2 * pad, size + 2 * pad, 6 * density);
      ctx.fill();
      ctx.fillStyle = m.color;
      ctx.fillText(m.text, m.x, m.y);
    }
  }
  return c;
}

/** Draws everything at `scale` pixels per point. Returns the canvas and the screenshot's place in it (pixels). */
export function compose(img: CanvasImageSource & { width: number; height: number }, o: Options, scale: number, into?: HTMLCanvasElement) {
  const l = layout(img.width, img.height, o);
  const c = into ?? document.createElement('canvas');
  const W = Math.max(1, Math.floor(l.w * scale + 1e-6)), H = Math.max(1, Math.floor(l.h * scale + 1e-6));
  c.width = W; c.height = H;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, W, H);
  paintBackground(ctx, o.background, W, H);

  const s = scale;
  const fx = Math.round(l.x * s), fy = Math.round(l.y * s);
  const sw = Math.round(l.sw * s), sh = Math.round(l.sh * s), bar = Math.round(l.bar * s);
  const r = o.radius * s;

  // Shadow layers, drawn under the card (canvas has one shadow per draw).
  for (const sl of o.shadow.filter((x) => !x.inset)) {
    ctx.save();
    ctx.shadowColor = hexA(sl.color, sl.alpha);
    ctx.shadowBlur = sl.blur * s;
    ctx.shadowOffsetX = sl.x * s; ctx.shadowOffsetY = sl.y * s;
    ctx.fillStyle = '#000';
    const sp = sl.spread * s;
    // Draw the shape far off-canvas and cast only its shadow back into place.
    const off = 100000;
    ctx.shadowOffsetX += off;
    roundRect(ctx, fx - sp - off, fy - sp, sw + 2 * sp, sh + bar + 2 * sp, r + sp);
    ctx.fill();
    ctx.restore();
  }

  // The card: frame bar, then the screenshot, clipped to the rounded corners.
  ctx.save();
  roundRect(ctx, fx, fy, sw, sh + bar, r);
  ctx.clip();
  if (bar) {
    const dark = o.frame === 'dark';
    ctx.fillStyle = dark ? '#2b2b31' : '#ececf0';
    ctx.fillRect(fx, fy, sw, bar);
    const dot = 6 * s;
    ['#ff5f57', '#febc2e', '#28c840'].forEach((col, i) => {
      ctx.fillStyle = col;
      ctx.beginPath(); ctx.arc(fx + 18 * s + i * 20 * s, fy + bar / 2, dot, 0, Math.PI * 2); ctx.fill();
    });
    if (o.address.trim()) {
      const pw = Math.min(sw * 0.55, 520 * s), ph = 22 * s;
      const px = fx + (sw - pw) / 2, py = fy + (bar - ph) / 2;
      ctx.fillStyle = dark ? '#1c1c21' : '#ffffff';
      roundRect(ctx, px, py, pw, ph, 6 * s); ctx.fill();
      ctx.fillStyle = dark ? '#b8b8c4' : '#5a5a66';
      ctx.font = `${12 * s}px system-ui, -apple-system, "Segoe UI", sans-serif`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      let text = o.address.trim();
      while (text.length > 3 && ctx.measureText(text).width > pw - 16 * s) text = text.slice(0, -2);
      ctx.fillText(text === o.address.trim() ? text : text + '…', px + pw / 2, py + ph / 2);
      ctx.textAlign = 'start';
    }
  }
  const shot = o.marks.length ? marked(img, o.marks, o.density) : img;
  // At scale = density the screenshot is copied pixel for pixel.
  ctx.imageSmoothingEnabled = sw !== img.width || sh !== img.height;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(shot, fx, fy + bar, sw, sh);
  ctx.restore();

  if (o.watermark.trim()) {
    const size = Math.max(11, Math.min(18, l.w / 60)) * s;
    ctx.font = `600 ${size}px system-ui, -apple-system, "Segoe UI", sans-serif`;
    ctx.textAlign = 'right'; ctx.textBaseline = 'bottom';
    const m = Math.max(8, Math.min(o.padding / 2, 24)) * s;
    ctx.fillStyle = 'rgb(0 0 0 / 0.35)';
    ctx.fillText(o.watermark.trim(), W - m + s, H - m + s);
    ctx.fillStyle = 'rgb(255 255 255 / 0.92)';
    ctx.fillText(o.watermark.trim(), W - m, H - m);
    ctx.textAlign = 'start';
  }
  return { canvas: c, shot: { x: fx, y: fy + bar, w: sw, h: sh } };
}
