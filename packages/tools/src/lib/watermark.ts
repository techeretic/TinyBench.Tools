// Add Text & Watermark (TOOL-126): drawing a text or logo watermark, or meme-style captions, on
// an image. Every size is relative to the image, so the preview and the full-size result match.
// Fonts are the ones this site already bundles: Noto Sans (every script, in small per-script
// pieces the browser fetches as needed) and the handwriting font from Sign PDF.
import { assetUrl } from '../config';
import { messages } from '../i18n';
import en from '../i18n/en/watermark';

const t = messages('watermark', en);

export type Place = 'tl' | 'tc' | 'tr' | 'ml' | 'mc' | 'mr' | 'bl' | 'bc' | 'br' | 'tile';
export type FontId = 'sans' | 'sans-bold' | 'script' | 'serif' | 'mono';

export const FONTS: FontId[] = ['sans', 'sans-bold', 'script', 'serif', 'mono'];
/** The font's name, for a list to choose from. */
export const fontName = (id: FontId) => t(id);

export function fontCss(id: FontId, px: number) {
  switch (id) {
    case 'sans': return `400 ${px}px "TB Sans", sans-serif`;
    case 'sans-bold': return `700 ${px}px "TB Sans", sans-serif`;
    case 'script': return `400 ${px}px "Dancing Script", cursive`;
    case 'serif': return `400 ${px}px Georgia, "Times New Roman", serif`;
    case 'mono': return `400 ${px}px ui-monospace, Menlo, Consolas, monospace`;
  }
}

let registered: Promise<void> | null = null;
/** Registers Noto Sans as "TB Sans": one face per script piece, each loaded only when used. */
function registerSans(): Promise<void> {
  registered ??= (async () => {
    for (const weight of [400, 700]) {
      const res = await fetch(assetUrl(`vendor/fonts/manifest-${weight}.json`));
      if (!res.ok) throw new Error(t('noFontList'));
      const chunks = await res.json() as { f: string; r: (number | [number, number])[] }[];
      for (const c of chunks) {
        const range = c.r.map((r) => (typeof r === 'number' ? `U+${r.toString(16)}` : `U+${r[0].toString(16)}-${r[1].toString(16)}`)).join(', ');
        document.fonts.add(new FontFace('TB Sans', `url(${assetUrl(`vendor/fonts/${c.f}`)})`, { weight: String(weight), unicodeRange: range }));
      }
    }
  })();
  return registered;
}

/** Makes sure the font can draw `text` before drawing on a canvas. */
export async function loadFont(id: FontId, text: string) {
  if (id === 'sans' || id === 'sans-bold') await registerSans();
  if (id === 'script') await import('@fontsource/dancing-script/latin-400.css');
  await document.fonts.load(fontCss(id, 48), text || 'A');
}

export interface Mark {
  kind: 'text' | 'logo' | 'caption';
  text: string;
  /** Meme captions. */
  top: string;
  bottom: string;
  font: FontId;
  color: string;
  /** Text height (one line), or the logo's width, as % of the image's short side (text) or width (logo). */
  size: number;
  opacity: number; // 0–100
  rotation: number; // degrees
  place: Place;
  /** Distance from the edges, % of the short side. */
  margin: number;
  shadow: boolean;
  /** Tiled: space between copies, as a multiple of the mark's size. */
  spacing: number;
}

/** Without text: the tool starts with a line in the page's language, and a flow has its own. */
export const DEFAULT_MARK: Mark = {
  kind: 'text', text: '', top: '', bottom: '', font: 'sans-bold', color: '#ffffff', size: 5, opacity: 70, rotation: 0,
  place: 'br', margin: 3, shadow: true, spacing: 1.2,
};

type Ctx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
type Img = CanvasImageSource & { width: number; height: number };

/** Where a w × h block goes for a 9-grid place. */
export function anchor(place: Exclude<Place, 'tile'>, W: number, H: number, w: number, h: number, m: number) {
  const col = place[1] === 'l' ? 0 : place[1] === 'c' ? 1 : 2;
  const row = place[0] === 't' ? 0 : place[0] === 'm' ? 1 : 2;
  const x = col === 0 ? m : col === 1 ? (W - w) / 2 : W - m - w;
  const y = row === 0 ? m : row === 1 ? (H - h) / 2 : H - m - h;
  return { x, y };
}

/** Draws one block (text lines or the logo) with its top-left at (0, 0) of the current transform. */
function block(ctx: Ctx, mark: Mark, lines: string[], px: number, lineH: number, logo: Img | null, lw: number, lh: number, bw: number) {
  if (mark.kind === 'logo') {
    if (logo) ctx.drawImage(logo, 0, 0, lw, lh);
    return;
  }
  const align = mark.place.endsWith('l') ? 'left' : mark.place.endsWith('r') ? 'right' : 'center';
  ctx.textAlign = mark.place === 'tile' ? 'center' : align;
  const x = ctx.textAlign === 'left' ? 0 : ctx.textAlign === 'right' ? bw : bw / 2;
  lines.forEach((l, i) => ctx.fillText(l, x, i * lineH + px * 0.85));
}

/** Draws the watermark on a canvas that already holds the image (W × H). */
export function drawMark(ctx: Ctx, W: number, H: number, mark: Mark, logo: Img | null = null) {
  if (mark.kind === 'caption') return drawCaptions(ctx, W, H, mark);
  const short = Math.min(W, H);
  const px = Math.max(4, (short * mark.size) / 100);
  const lineH = px * 1.2;
  const lines = mark.text.split('\n');
  ctx.save();
  ctx.font = fontCss(mark.font, px);
  ctx.textBaseline = 'alphabetic';
  let bw: number, bh: number, lw = 0, lh = 0;
  if (mark.kind === 'logo') {
    if (!logo) { ctx.restore(); return; }
    lw = Math.max(4, (W * mark.size * 3) / 100); // logos: size 5 → 15% of the width
    lh = (lw * logo.height) / logo.width;
    bw = lw; bh = lh;
  } else {
    if (!mark.text.trim()) { ctx.restore(); return; }
    bw = Math.max(...lines.map((l) => ctx.measureText(l).width));
    bh = lineH * (lines.length - 1) + px * 1.1;
  }
  ctx.globalAlpha = mark.opacity / 100;
  ctx.fillStyle = mark.color;
  if (mark.shadow) {
    ctx.shadowColor = 'rgba(0, 0, 0, 0.55)';
    ctx.shadowBlur = Math.max(1, px * 0.12);
    ctx.shadowOffsetX = ctx.shadowOffsetY = Math.max(1, px * 0.05);
  }
  const rot = (mark.rotation * Math.PI) / 180;
  const draw = (cx: number, cy: number) => {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(rot);
    ctx.translate(-bw / 2, -bh / 2);
    block(ctx, mark, lines, px, lineH, logo, lw, lh, bw);
    ctx.restore();
  };
  if (mark.place === 'tile') {
    // A grid of copies, rotated, covering the whole image (its diagonal, so corners are covered).
    const stepX = bw + Math.max(bh, px) * mark.spacing * 2, stepY = bh + Math.max(bh, px) * mark.spacing * 2;
    const diag = Math.hypot(W, H);
    ctx.save();
    ctx.translate(W / 2, H / 2);
    ctx.rotate(rot);
    for (let y = -diag / 2, row = 0; y <= diag / 2 + stepY; y += stepY, row++) {
      for (let x = -diag / 2 + (row % 2 ? stepX / 2 : 0); x <= diag / 2 + stepX; x += stepX) {
        ctx.save(); ctx.translate(x - bw / 2, y - bh / 2); block(ctx, { ...mark, place: 'tile' }, lines, px, lineH, logo, lw, lh, bw); ctx.restore();
      }
    }
    ctx.restore();
  } else {
    const m = (short * mark.margin) / 100;
    // The rotated block's bounding box decides where it sits, so it never leaves the image.
    const c = Math.abs(Math.cos(rot)), s = Math.abs(Math.sin(rot));
    const rw = bw * c + bh * s, rh = bw * s + bh * c;
    const { x, y } = anchor(mark.place, W, H, rw, rh, m);
    draw(x + rw / 2, y + rh / 2);
  }
  ctx.restore();
}

/** Splits text into lines no wider than `max`, at spaces (long words stay whole). */
export function wrap(ctx: Ctx, text: string, max: number): string[] {
  const out: string[] = [];
  for (const para of text.split('\n')) {
    let line = '';
    for (const word of para.split(/\s+/).filter(Boolean)) {
      const next = line ? `${line} ${word}` : word;
      if (line && ctx.measureText(next).width > max) { out.push(line); line = word; } else line = next;
    }
    out.push(line);
  }
  return out;
}

/** Meme-style captions: bold capitals, white with a black outline, top and bottom, sized to fit. */
function drawCaptions(ctx: Ctx, W: number, H: number, mark: Mark) {
  const short = Math.min(W, H);
  ctx.save();
  ctx.globalAlpha = mark.opacity / 100;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.lineJoin = 'round';
  const margin = (short * mark.margin) / 100;
  for (const [text, where] of [[mark.top, 'top'], [mark.bottom, 'bottom']] as const) {
    const caps = text.trim().toLocaleUpperCase();
    if (!caps) continue;
    // Start at the chosen size; shrink until it fits in at most 3 lines.
    let px = Math.max(8, (short * mark.size * 2) / 100), lines: string[] = [];
    for (; px > 8; px *= 0.9) {
      ctx.font = fontCss(mark.font, px);
      lines = wrap(ctx, caps, W - 2 * margin);
      if (lines.length <= 3 && Math.max(...lines.map((l) => ctx.measureText(l).width)) <= W - 2 * margin) break;
    }
    const lineH = px * 1.1;
    ctx.lineWidth = Math.max(2, px * 0.12);
    ctx.strokeStyle = '#000000';
    ctx.fillStyle = mark.color;
    lines.forEach((l, i) => {
      const y = where === 'top' ? margin + px * 0.9 + i * lineH : H - margin - (lines.length - 1 - i) * lineH - px * 0.15;
      ctx.strokeText(l, W / 2, y);
      ctx.fillText(l, W / 2, y);
    });
  }
  ctx.restore();
}

/** Output name: the original, or with a suffix before the extension. */
export function outName(name: string, suffix: string, ext: string) {
  const base = name.replace(/\.[^.]+$/, '');
  return `${base}${suffix}.${ext}`;
}

/** Output format for an input: the same for JPEG, PNG and WebP; JPEG for anything else. */
export function outType(type: string): 'image/jpeg' | 'image/png' | 'image/webp' {
  return type === 'image/png' || type === 'image/webp' ? type : 'image/jpeg';
}

/**
 * Names unique within a batch: a second "a.jpg" becomes "a (2).jpg", or the next number that no
 * file in the batch has as its own name.
 */
export function uniqueNames(names: string[]): string[] {
  const own = new Set(names.map((n) => n.toLowerCase())), used = new Set<string>();
  const next = new Map<string, number>();
  return names.map((n) => {
    const k = n.toLowerCase();
    let name = n;
    if (used.has(k)) {
      const [, base, ext] = /^(.*?)(\.[^.]+)?$/s.exec(n)!;
      let c = next.get(k) ?? 2;
      const numbered = () => `${base} (${c})${ext ?? ''}`;
      while (used.has(numbered().toLowerCase()) || own.has(numbered().toLowerCase())) c++;
      name = numbered();
      next.set(k, c + 1);
    }
    used.add(name.toLowerCase());
    return name;
  });
}
