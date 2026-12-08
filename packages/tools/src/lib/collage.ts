// Collage Maker (TOOL-123): layouts, sizes and drawing. A layout is a list of cells as fractions
// of the frame; gaps, margins and corner radius are applied when drawing, so every layout works
// at every aspect. Photos fill their cell (cover), with a per-cell zoom and pan. Drawing uses
// only plain 2D canvas calls (no canvas filters), so it looks the same in every browser.

export interface Rect { x: number; y: number; w: number; h: number }

export interface Layout {
  id: string;
  name: string;
  /** How many photos it holds, or 'any' for layouts made for any count. */
  count: number | 'any';
  cells: (n: number, aspects: number[], frame: number) => Rect[];
}

const r = (x: number, y: number, w: number, h: number): Rect => ({ x, y, w, h });
const fixed = (id: string, name: string, cells: Rect[]): Layout => ({ id, name, count: cells.length, cells: () => cells });

/** Cells in rows: `rows` lists how many cells each row has; `heights` are the rows' shares. */
function rows(counts: number[], heights?: number[]): Rect[] {
  const hs = heights ?? counts.map(() => 1);
  const total = hs.reduce((a, b) => a + b, 0);
  const out: Rect[] = [];
  let y = 0;
  counts.forEach((n, i) => {
    const h = hs[i] / total;
    for (let k = 0; k < n; k++) out.push(r(k / n, y, 1 / n, h));
    y += h;
  });
  return out;
}
const cols = (counts: number[], widths?: number[]) => rows(counts, widths).map(({ x, y, w, h }) => r(y, x, h, w));

/** One big cell on a side, the rest stacked beside it. */
function feature(n: number, side: 'left' | 'top', share = 2 / 3): Rect[] {
  const rest = n - 1;
  if (side === 'left') return [r(0, 0, share, 1), ...Array.from({ length: rest }, (_, i) => r(share, i / rest, 1 - share, 1 / rest))];
  return [r(0, 0, 1, share), ...Array.from({ length: rest }, (_, i) => r(i / rest, share, 1 / rest, 1 - share))];
}

/** Rows of photos at their own aspect ratios, filling the frame (a justified mosaic). */
export function mosaic(aspects: number[], frame: number): Rect[] {
  const n = aspects.length;
  let best: Rect[] = [], score = Infinity;
  for (let k = 1; k <= n; k++) {
    // Split into k rows of near-equal photo counts, in order.
    const counts = Array.from({ length: k }, (_, i) => Math.floor(((i + 1) * n) / k) - Math.floor((i * n) / k));
    if (counts.some((c) => c === 0)) continue;
    let at = 0;
    // A row of photos scaled to the frame's width has height 1 / sum(aspects) (in frame widths).
    const rowsH = counts.map((c) => { const s = aspects.slice(at, at + c).reduce((a, b) => a + b, 0); at += c; return 1 / s; });
    const height = rowsH.reduce((a, b) => a + b, 0); // in frame widths
    const want = 1 / frame;
    // How much each photo must be cropped to fill: the frame's height over the rows' natural height.
    const s = Math.abs(Math.log(height / want));
    if (s < score) {
      score = s;
      const cells: Rect[] = [];
      let y = 0, i = 0;
      counts.forEach((c, row) => {
        const h = rowsH[row] / height;
        const sum = aspects.slice(i, i + c).reduce((a, b) => a + b, 0);
        let x = 0;
        for (let j = 0; j < c; j++, i++) { const w = aspects[i] / sum; cells.push(r(x, y, w, h)); x += w; }
        y += h;
      });
      best = cells;
    }
  }
  return best;
}

function grid(n: number, frame: number): Rect[] {
  // Columns so the cells are as square as possible for this frame.
  let bestC = 1, bestS = Infinity;
  for (let c = 1; c <= n; c++) {
    const rws = Math.ceil(n / c);
    const cell = (frame / c) / (1 / rws);
    const s = Math.abs(Math.log(cell)) + (c * rws - n) * 0.15;
    if (s < bestS) { bestS = s; bestC = c; }
  }
  const rcount = Math.ceil(n / bestC);
  // The last row shares its width among the photos left.
  return rows(Array.from({ length: rcount }, (_, i) => (i < rcount - 1 ? bestC : n - bestC * (rcount - 1))));
}

export const LAYOUTS: Layout[] = [
  fixed('2-cols', 'Side by side', cols([1, 1])),
  fixed('2-rows', 'Stacked', rows([1, 1])),
  fixed('2-feature', 'Big and small', [r(0, 0, 2 / 3, 1), r(2 / 3, 0, 1 / 3, 1)]),
  fixed('3-cols', 'Three columns', rows([3])),
  fixed('3-rows', 'Three rows', rows([1, 1, 1])),
  fixed('3-left', 'One big, two stacked', feature(3, 'left', 0.6)),
  fixed('3-top', 'One wide, two below', feature(3, 'top', 0.6)),
  fixed('4-grid', 'Grid of four', rows([2, 2])),
  fixed('4-left', 'One big, three stacked', feature(4, 'left')),
  fixed('4-top', 'One wide, three below', feature(4, 'top')),
  fixed('5-rows', 'Two over three', rows([2, 3], [1.2, 1])),
  fixed('5-left', 'One big, four in a grid', [r(0, 0, 0.5, 1), r(0.5, 0, 0.25, 0.5), r(0.75, 0, 0.25, 0.5), r(0.5, 0.5, 0.25, 0.5), r(0.75, 0.5, 0.25, 0.5)]),
  fixed('6-grid', 'Grid of six (3 × 2)', rows([3, 3])),
  fixed('6-feature', 'One big, five around', [r(0, 0, 2 / 3, 2 / 3), r(2 / 3, 0, 1 / 3, 1 / 3), r(2 / 3, 1 / 3, 1 / 3, 1 / 3), r(0, 2 / 3, 1 / 3, 1 / 3), r(1 / 3, 2 / 3, 1 / 3, 1 / 3), r(2 / 3, 2 / 3, 1 / 3, 1 / 3)]),
  fixed('7-rows', 'Three, one, three', rows([3, 1, 3], [1, 1.6, 1])),
  fixed('8-rows', 'Four over four', rows([4, 4])),
  fixed('9-grid', 'Grid of nine', rows([3, 3, 3])),
  { id: 'grid', name: 'Grid', count: 'any', cells: (n, _a, frame) => grid(n, frame) },
  { id: 'mosaic', name: 'Mosaic', count: 'any', cells: (_n, aspects, frame) => mosaic(aspects, frame) },
  { id: 'strip-h', name: 'Film strip (across)', count: 'any', cells: (n) => rows([n]) },
  { id: 'strip-v', name: 'Film strip (down)', count: 'any', cells: (n) => rows(Array(n).fill(1)) },
];

/** Layouts for `n` photos: those made for exactly n, then those for any count. */
export const layoutsFor = (n: number) => LAYOUTS.filter((l) => l.count === n || l.count === 'any');

export const ASPECTS = [
  { id: '1:1', label: 'Square', value: 1 },
  { id: '4:5', label: '4:5 portrait', value: 4 / 5 },
  { id: '9:16', label: '9:16 story', value: 9 / 16 },
  { id: '16:9', label: '16:9 wide', value: 16 / 9 },
] as const;

/** Output size: the long side, capped at 4096 px (also under phone canvas limits). */
export function frameSize(aspect: number, long: number): { w: number; h: number } {
  const L = Math.min(4096, Math.max(64, Math.round(long)));
  return aspect >= 1 ? { w: L, h: Math.round(L / aspect) } : { w: Math.round(L * aspect), h: L };
}

/** Cells in pixels with a gap between them and a margin of the same size around them. */
export function placeCells(cells: Rect[], W: number, H: number, gap: number): Rect[] {
  const iw = W - 2 * gap, ih = H - 2 * gap;
  return cells.map((c) => {
    // Shared edges get half a gap each; outer edges sit on the margin.
    const x0 = gap + c.x * iw + (c.x > 1e-6 ? gap / 2 : 0);
    const y0 = gap + c.y * ih + (c.y > 1e-6 ? gap / 2 : 0);
    const x1 = gap + (c.x + c.w) * iw - (c.x + c.w < 1 - 1e-6 ? gap / 2 : 0);
    const y1 = gap + (c.y + c.h) * ih - (c.y + c.h < 1 - 1e-6 ? gap / 2 : 0);
    return { x: x0, y: y0, w: Math.max(1, x1 - x0), h: Math.max(1, y1 - y0) };
  });
}

/** Zoom (1 = cover) and pan (−1…1 on each axis, 0 = centered) of a photo in its cell. */
export interface View { zoom: number; px: number; py: number }
export const VIEW: View = { zoom: 1, px: 0, py: 0 };

/** The part of the image (source rectangle) shown in a cell, for cover fit with zoom and pan. */
export function sourceRect(iw: number, ih: number, cw: number, ch: number, v: View): Rect {
  const scale = Math.max(cw / iw, ch / ih) * Math.max(1, v.zoom);
  const sw = cw / scale, sh = ch / scale;
  const cx = iw / 2 + (v.px * (iw - sw)) / 2, cy = ih / 2 + (v.py * (ih - sh)) / 2;
  return { x: cx - sw / 2, y: cy - sh / 2, w: sw, h: sh };
}

/** New pan after dragging (dx, dy) display pixels in a cell shown at cw × ch display pixels. */
export function panBy(v: View, iw: number, ih: number, cw: number, ch: number, dx: number, dy: number): View {
  const scale = Math.max(cw / iw, ch / ih) * Math.max(1, v.zoom);
  const tx = iw * scale - cw, ty = ih * scale - ch; // how far the photo can travel, in display pixels
  return { ...v, px: tx > 0.5 ? clamp(v.px - (2 * dx) / tx, -1, 1) : 0, py: ty > 0.5 ? clamp(v.py - (2 * dy) / ty, -1, 1) : 0 };
}

export const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

export interface Photo { image: CanvasImageSource; w: number; h: number }

export interface Style {
  gap: number; // px at output size
  radius: number; // px
  background: string;
  blurBackground: boolean;
}

type Ctx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

function roundRect(ctx: Ctx, x: number, y: number, w: number, h: number, rad: number) {
  const q = Math.min(rad, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + q, y);
  ctx.arcTo(x + w, y, x + w, y + h, q);
  ctx.arcTo(x + w, y + h, x, y + h, q);
  ctx.arcTo(x, y + h, x, y, q);
  ctx.arcTo(x, y, x + w, y, q);
  ctx.closePath();
}

/** A soft blur without canvas filters: shrink a lot, then scale back up with smoothing. */
function blurred(p: Photo, W: number, H: number): HTMLCanvasElement | OffscreenCanvas {
  const make = (w: number, h: number) => (typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(w, h) : Object.assign(document.createElement('canvas'), { width: w, height: h }));
  const s = sourceRect(p.w, p.h, W, H, VIEW);
  let w = Math.max(1, Math.round(W / 4)), h = Math.max(1, Math.round(H / 4));
  let c = make(w, h);
  let ctx = c.getContext('2d') as Ctx;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(p.image, s.x, s.y, s.w, s.h, 0, 0, w, h);
  // Halve a few times (each step averages), then come back up.
  while (w > 24 && h > 24) {
    const n = make(Math.max(1, w >> 1), Math.max(1, h >> 1));
    const nctx = n.getContext('2d') as Ctx;
    nctx.imageSmoothingQuality = 'high';
    nctx.drawImage(c, 0, 0, n.width, n.height);
    c = n; ctx = nctx; w = n.width; h = n.height;
  }
  return c;
}

/**
 * Draws the collage: background (color, or the first photo blurred), then each cell's photo,
 * clipped to the cell with rounded corners. `order[i]` is the photo in cell i.
 */
export function drawCollage(ctx: Ctx, W: number, H: number, cells: Rect[], photos: Photo[], order: number[], views: View[], st: Style) {
  ctx.save();
  ctx.fillStyle = st.background;
  ctx.fillRect(0, 0, W, H);
  if (st.blurBackground && photos.length) {
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(blurred(photos[order[0] ?? 0], W, H), 0, 0, W, H);
  }
  ctx.imageSmoothingQuality = 'high';
  placeCells(cells, W, H, st.gap).forEach((c, i) => {
    const p = photos[order[i]];
    if (!p) return;
    ctx.save();
    roundRect(ctx, c.x, c.y, c.w, c.h, st.radius);
    ctx.clip();
    const s = sourceRect(p.w, p.h, c.w, c.h, views[order[i]] ?? VIEW);
    ctx.drawImage(p.image, s.x, s.y, s.w, s.h, c.x, c.y, c.w, c.h);
    ctx.restore();
  });
  ctx.restore();
}

/** A small SVG picture of a layout, for the layout picker. */
export function layoutIcon(cells: Rect[], w = 40, h = 40): string {
  const g = 2;
  return cells.map((c) => `<rect x="${(c.x * (w - g) + g).toFixed(1)}" y="${(c.y * (h - g) + g).toFixed(1)}" width="${Math.max(1, c.w * (w - g) - g).toFixed(1)}" height="${Math.max(1, c.h * (h - g) - g).toFixed(1)}" rx="1.5"/>`).join('');
}
