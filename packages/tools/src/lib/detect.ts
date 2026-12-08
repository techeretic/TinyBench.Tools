// Blur Faces & Plates (TOOL-111): face and license-plate detection, and the cover-up effects.
// Both detectors are small fixed-size models (OpenCV model zoo): faces 640×640, plates
// 320×240. Small faces in big photos are found by also running the model on overlapping tiles
// of a larger copy of the photo; the boxes from all runs are merged.
import type { ModelSession } from './ai-runtime';

export interface Box {
  x: number; y: number; w: number; h: number; score: number; kind: 'face' | 'plate' | 'manual';
  /** Faces: five landmarks as x, y pairs (the eyes, nose tip and mouth corners), in the same pixels as the box. */
  points?: number[];
}

export const FACE_MODEL = 'face-detect-v1';
export const PLATE_MODEL = 'plate-detect-v1';
const FACE = { w: 640, h: 640, threshold: 0.7, work: 2400 };
const PLATE = { w: 320, h: 240, threshold: 0.55, work: 1280 };

export function iou(a: Box, b: Box): number {
  const x1 = Math.max(a.x, b.x), y1 = Math.max(a.y, b.y), x2 = Math.min(a.x + a.w, b.x + b.w), y2 = Math.min(a.y + a.h, b.y + b.h);
  const i = Math.max(0, x2 - x1) * Math.max(0, y2 - y1);
  return i / (a.w * a.h + b.w * b.h - i || 1);
}

/** How much of `a` lies inside `b` (0–1). */
const within = (a: Box, b: Box) => {
  const x1 = Math.max(a.x, b.x), y1 = Math.max(a.y, b.y), x2 = Math.min(a.x + a.w, b.x + b.w), y2 = Math.min(a.y + a.h, b.y + b.h);
  return (Math.max(0, x2 - x1) * Math.max(0, y2 - y1)) / (a.w * a.h || 1);
};

/**
 * Merges boxes that find the same thing (overlapping, or one mostly inside the other, as when
 * a tile sees only part of a face) into one box covering both, with the best score. For
 * covering faces, erring on the larger box is the safe side.
 */
export function nms(boxes: Box[], threshold = 0.3): Box[] {
  const keep: Box[] = [];
  for (const b of [...boxes].sort((p, q) => q.score - p.score)) {
    const k = keep.find((k) => iou(k, b) >= threshold || within(b, k) > 0.6 || within(k, b) > 0.6);
    if (!k) { keep.push({ ...b }); continue; }
    const x2 = Math.max(k.x + k.w, b.x + b.w), y2 = Math.max(k.y + k.h, b.y + b.h);
    k.x = Math.min(k.x, b.x); k.y = Math.min(k.y, b.y); k.w = x2 - k.x; k.h = y2 - k.y;
  }
  return keep;
}

/**
 * Face boxes from the face model's outputs (anchor-free, strides 8/16/32): per grid cell a
 * class and an objectness score, and a box as centre offset + log size, in input pixels.
 */
export function decodeFaces(out: Record<string, Float32Array>, size = FACE.w, threshold = FACE.threshold): Box[] {
  const boxes: Box[] = [];
  for (const s of [8, 16, 32]) {
    const cls = out[`cls_${s}`], obj = out[`obj_${s}`], bb = out[`bbox_${s}`], cols = size / s;
    for (let i = 0; i < cls.length; i++) {
      const score = Math.sqrt(Math.min(1, Math.max(0, cls[i])) * Math.min(1, Math.max(0, obj[i])));
      if (score < threshold) continue;
      const cx = ((i % cols) + bb[i * 4]) * s, cy = (Math.floor(i / cols) + bb[i * 4 + 1]) * s;
      const w = Math.exp(bb[i * 4 + 2]) * s, h = Math.exp(bb[i * 4 + 3]) * s;
      const kps = out[`kps_${s}`];
      const points = kps ? Array.from({ length: 10 }, (_, k) => ((k % 2 ? Math.floor(i / cols) : i % cols) + kps[i * 10 + k]) * s) : undefined;
      boxes.push({ x: cx - w / 2, y: cy - h / 2, w, h, score, kind: 'face', ...(points ? { points } : {}) });
    }
  }
  return boxes;
}

let platePriors: Float32Array | null = null;
/** The plate model's prior boxes (cx, cy, w, h as fractions), in the order of its outputs. */
export function priors(): Float32Array {
  if (platePriors) return platePriors;
  const minSizes = [[10, 16, 24], [32, 48], [64, 96], [128, 192, 256]], steps = [8, 16, 32, 64];
  const out: number[] = [];
  let fh = Math.floor(Math.floor(Math.floor((PLATE.h + 1) / 2) / 2) / 2), fw = Math.floor(Math.floor(Math.floor((PLATE.w + 1) / 2) / 2) / 2);
  for (let k = 0; k < 4; k++) {
    for (let i = 0; i < fh; i++) for (let j = 0; j < fw; j++) for (const m of minSizes[k]) out.push(((j + 0.5) * steps[k]) / PLATE.w, ((i + 0.5) * steps[k]) / PLATE.h, m / PLATE.w, m / PLATE.h);
    fh = Math.floor(fh / 2); fw = Math.floor(fw / 2);
  }
  return (platePriors = new Float32Array(out));
}

/** Plate boxes from the plate model's outputs: four corner points per prior, scored by class × IoU. */
export function decodePlates(out: Record<string, Float32Array>, threshold = PLATE.threshold): Box[] {
  const p = priors(), loc = out.loc, conf = out.conf, q = out.iou, boxes: Box[] = [];
  for (let n = 0; n < p.length / 4; n++) {
    const score = Math.sqrt(Math.max(0, conf[n * 2 + 1]) * Math.min(1, Math.max(0, q[n])));
    if (score < threshold) continue;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const o of [4, 6, 10, 12]) {
      const x = (p[n * 4] + loc[n * 14 + o] * 0.1 * p[n * 4 + 2]) * PLATE.w, y = (p[n * 4 + 1] + loc[n * 14 + o + 1] * 0.1 * p[n * 4 + 3]) * PLATE.h;
      x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y);
    }
    if (x1 - x0 > 2 && y1 - y0 > 2) boxes.push({ x: x0, y: y0, w: x1 - x0, h: y1 - y0, score, kind: 'plate' });
  }
  return boxes;
}

/** Where the model runs: the whole photo once, then overlapping tiles of a larger copy. */
export function runs(W: number, H: number, tw: number, th: number, work: number): { x: number; y: number; scale: number }[] {
  const out = [{ x: 0, y: 0, scale: Math.min(tw / W, th / H) }];
  const scale = Math.min(1, work / Math.max(W, H));
  if (scale <= out[0].scale * 1.25) return out; // the photo is small: one run sees it all
  const sw = tw / scale, sh = th / scale;
  const xs = [], ys = [];
  for (let x = 0; ; x += sw * 0.75) { xs.push(Math.min(x, Math.max(0, W - sw))); if (x + sw >= W) break; }
  for (let y = 0; ; y += sh * 0.75) { ys.push(Math.min(y, Math.max(0, H - sh))); if (y + sh >= H) break; }
  for (const y of ys) for (const x of xs) out.push({ x, y, scale });
  return out;
}

/** BGR, 0–255, planar: what both detectors take. Pixels outside the image are black. */
function tensor(img: ImageData, x0: number, y0: number, w: number, h: number): Float32Array {
  const t = new Float32Array(3 * w * h), plane = w * h, d = img.data;
  for (let j = 0; j < h; j++) {
    const sy = y0 + j;
    if (sy < 0 || sy >= img.height) continue;
    for (let i = 0; i < w; i++) {
      const sx = x0 + i;
      if (sx < 0 || sx >= img.width) continue;
      const p = (sy * img.width + sx) * 4, q = j * w + i;
      t[q] = d[p + 2]; t[plane + q] = d[p + 1]; t[2 * plane + q] = d[p];
    }
  }
  return t;
}

function scaled(image: ImageBitmap, scale: number): ImageData {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(image.width * scale)); c.height = Math.max(1, Math.round(image.height * scale));
  const g = c.getContext('2d', { willReadFrequently: true })!;
  g.imageSmoothingQuality = 'high';
  g.drawImage(image, 0, 0, c.width, c.height);
  const data = g.getImageData(0, 0, c.width, c.height);
  c.width = c.height = 0;
  return data;
}

/** Finds faces or plates in `image`; boxes are in the image's own pixels. */
export async function detect(image: ImageBitmap, session: ModelSession, kind: 'face' | 'plate', onProgress?: (p: number) => void): Promise<Box[]> {
  const cfg = kind === 'face' ? FACE : PLATE;
  const plan = runs(image.width, image.height, cfg.w, cfg.h, cfg.work);
  const copies = new Map<number, ImageData>();
  const found: Box[] = [];
  for (const [n, r] of plan.entries()) {
    let img = copies.get(r.scale);
    if (!img) { img = scaled(image, r.scale); copies.set(r.scale, img); }
    const data = tensor(img, Math.round(r.x * r.scale), Math.round(r.y * r.scale), cfg.w, cfg.h);
    const res = await session.run({ [session.inputs[0]]: { type: 'float32', dims: [1, 3, cfg.h, cfg.w], data } });
    const outs = Object.fromEntries(Object.entries(res).map(([k, v]) => [k, v.data as Float32Array]));
    const boxes = kind === 'face' ? decodeFaces(outs) : decodePlates(outs);
    for (const b of boxes) {
      found.push({
        ...b, x: r.x + b.x / r.scale, y: r.y + b.y / r.scale, w: b.w / r.scale, h: b.h / r.scale,
        ...(b.points ? { points: b.points.map((v, k) => (k % 2 ? r.y : r.x) + v / r.scale) } : {}),
      });
    }
    onProgress?.((n + 1) / plan.length);
  }
  return nms(found).map((b) => clip(b, image.width, image.height)).filter((b) => b.w > 2 && b.h > 2);
}

function clip(b: Box, W: number, H: number): Box {
  const x = Math.max(0, b.x), y = Math.max(0, b.y);
  return { ...b, x, y, w: Math.min(W, b.x + b.w) - x, h: Math.min(H, b.y + b.h) - y };
}

// ---- Covering ------------------------------------------------------------------------------

export type Cover = 'blur' | 'pixelate' | 'fill';

/** The area to cover for a box: faces get a margin (hair, ears, chin), plates a small one. */
export function area(b: Box, W: number, H: number): Box {
  const m = b.kind === 'face' ? 0.18 : 0.08;
  return clip({ ...b, x: b.x - b.w * m, y: b.y - b.h * m, w: b.w * (1 + 2 * m), h: b.h * (1 + 2 * m) }, W, H);
}

/**
 * Covers `boxes` on `ctx` (which holds the photo at `scale` × its own size). Blur and pixelate
 * shrink the area to a few pixels and enlarge it again, so no detail survives at any strength;
 * `strength` (0–100) sets how few pixels are kept. Faces are covered as ovals.
 */
export function cover(ctx: CanvasRenderingContext2D, boxes: Box[], style: Cover, strength: number, color: string, scale = 1) {
  const W = ctx.canvas.width / scale, H = ctx.canvas.height / scale;
  const tmp = document.createElement('canvas');
  const t = tmp.getContext('2d')!;
  for (const raw of boxes) {
    const a = area(raw, W, H);
    const x = Math.floor(a.x * scale), y = Math.floor(a.y * scale), w = Math.ceil(a.w * scale), h = Math.ceil(a.h * scale);
    if (w < 1 || h < 1) continue;
    ctx.save();
    ctx.beginPath();
    if (raw.kind === 'face') ctx.ellipse(x + w / 2, y + h / 2, w / 2, h / 2, 0, 0, Math.PI * 2);
    else ctx.rect(x, y, w, h);
    ctx.clip();
    if (style === 'fill') {
      ctx.fillStyle = color;
      ctx.fillRect(x, y, w, h);
    } else {
      // Pixels kept across the area: 12 at strength 0 down to 3 at 100.
      const cells = Math.max(3, Math.round(12 - (strength / 100) * 9));
      const k = cells / Math.max(w, h);
      tmp.width = Math.max(1, Math.round(w * k)); tmp.height = Math.max(1, Math.round(h * k));
      t.imageSmoothingEnabled = true; t.imageSmoothingQuality = 'high';
      t.drawImage(ctx.canvas, x, y, w, h, 0, 0, tmp.width, tmp.height);
      ctx.imageSmoothingEnabled = style === 'blur';
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(tmp, 0, 0, tmp.width, tmp.height, x, y, w, h);
      if (style === 'blur') {
        // A second, softer pass hides the blocky look of so few pixels.
        tmp.width = Math.max(2, tmp.width * 2); tmp.height = Math.max(2, tmp.height * 2);
        t.drawImage(ctx.canvas, x, y, w, h, 0, 0, tmp.width, tmp.height);
        ctx.drawImage(tmp, 0, 0, tmp.width, tmp.height, x, y, w, h);
      }
      ctx.imageSmoothingEnabled = true;
    }
    ctx.restore();
  }
  tmp.width = tmp.height = 0;
}
