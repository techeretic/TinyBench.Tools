// Image Splitter (TOOL-128): where to cut one image into tiles, and how to join several into one.
// Cuts are whole pixels: tile edges are rounded cumulative positions, so the tiles of a grid cover
// the image exactly once (minus any gutters) and put back together give the original.

export interface Rect { x: number; y: number; w: number; h: number }
export interface Tile extends Rect { row: number; col: number; index: number }

/** Splits `length` pixels into `n` parts with `gutter` pixels discarded between them. */
export function spans(length: number, n: number, gutter = 0): { start: number; size: number }[] {
  const usable = length - gutter * (n - 1);
  if (n < 1 || usable < n) return [];
  const out = [];
  for (let i = 0; i < n; i++) {
    const a = Math.round((i * usable) / n), b = Math.round(((i + 1) * usable) / n);
    out.push({ start: a + i * gutter, size: b - a });
  }
  return out;
}

/** A rows × cols grid, optionally with gutters (in pixels) left out between tiles. */
export function grid(W: number, H: number, rows: number, cols: number, gutterX = 0, gutterY = gutterX): Tile[] {
  const xs = spans(W, cols, gutterX), ys = spans(H, rows, gutterY);
  const out: Tile[] = [];
  ys.forEach((y, r) => xs.forEach((x, c) => out.push({ x: x.start, y: y.start, w: x.size, h: y.size, row: r, col: c, index: out.length })));
  return out;
}

export interface Sprite { frameW: number; frameH: number; offsetX: number; offsetY: number; spacingX: number; spacingY: number; skipEmpty: boolean }

/** Frames of a sprite sheet: fixed-size cells from an offset, with spacing between them. */
export function spriteFrames(W: number, H: number, s: Sprite): Tile[] {
  const out: Tile[] = [];
  if (s.frameW < 1 || s.frameH < 1) return out;
  for (let y = s.offsetY, r = 0; y + s.frameH <= H; y += s.frameH + s.spacingY, r++) {
    for (let x = s.offsetX, c = 0; x + s.frameW <= W; x += s.frameW + s.spacingX, c++) {
      out.push({ x, y, w: s.frameW, h: s.frameH, row: r, col: c, index: out.length });
      if (out.length >= 10_000) return out;
    }
  }
  return out;
}

/** Whether an RGBA frame is completely transparent (sprite sheets often have empty cells). */
export function isEmpty(rgba: Uint8ClampedArray) {
  for (let i = 3; i < rgba.length; i += 4) if (rgba[i] !== 0) return false;
  return true;
}

export type Naming = 'number' | 'rowcol';

/** "photo-01.png" (reading order) or "photo-r1-c2.png", zero-padded to the largest number. */
export function tileName(base: string, t: Tile, total: number, rows: number, cols: number, naming: Naming, ext: string) {
  const pad = (n: number, max: number) => String(n).padStart(String(max).length, '0');
  const stem = base.replace(/\.[^.]+$/, '') || 'image';
  return naming === 'number' ? `${stem}-${pad(t.index + 1, total)}.${ext}` : `${stem}-r${pad(t.row + 1, rows)}-c${pad(t.col + 1, cols)}.${ext}`;
}

export type Direction = 'vertical' | 'horizontal';
export type Fit = 'match' | 'keep';

/**
 * Where each image goes when joined: in a column (vertical) or a row (horizontal), with `gap`
 * pixels between. "match" scales every image to the same width (column) or height (row) as the
 * first; "keep" leaves sizes alone and centres narrower ones.
 */
export function joinLayout(sizes: { w: number; h: number }[], dir: Direction, fit: Fit, gap: number) {
  if (!sizes.length) return { W: 0, H: 0, rects: [] as Rect[] };
  const vertical = dir === 'vertical';
  const cross = vertical ? sizes[0].w : sizes[0].h;
  const scaled = sizes.map((s) => {
    if (fit === 'keep') return { w: s.w, h: s.h };
    return vertical ? { w: cross, h: Math.round((s.h * cross) / s.w) } : { w: Math.round((s.w * cross) / s.h), h: cross };
  });
  const across = Math.max(...scaled.map((s) => (vertical ? s.w : s.h)));
  const rects: Rect[] = [];
  let at = 0;
  for (const s of scaled) {
    const off = Math.round((across - (vertical ? s.w : s.h)) / 2);
    rects.push(vertical ? { x: off, y: at, w: s.w, h: s.h } : { x: at, y: off, w: s.w, h: s.h });
    at += (vertical ? s.h : s.w) + gap;
  }
  const along = at - gap;
  return vertical ? { W: across, H: along, rects } : { W: along, H: across, rects };
}

/** Largest canvas phones can draw. */
export const MAX_CANVAS = 16_000_000;
