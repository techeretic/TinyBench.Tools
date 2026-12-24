// Image Upscaler (TOOL-110): 4× super-resolution in overlapping tiles. The models always
// enlarge 4×; 2× (and results capped to the canvas limit) are made by enlarging 4× and then
// scaling each tile down, so they keep the model's detail.
import { messages } from '../i18n';
import en from '../i18n/en/image-upscaler';
import type { ModelSession } from './ai-runtime';
import { Stopped } from './stopped';

const t = messages('image-upscaler', en);

export const UPSCALE_MODELS = {
  photo: { id: 'upscale-photo-v1' },
  art: { id: 'upscale-art-v1' },
} as const;
export type UpscaleKind = keyof typeof UPSCALE_MODELS;

/** Model input tile (the illustration model is exported for exactly this size) and its overlap. */
export const TILE = 256;
export const PAD = 16;
const STEP = TILE - 2 * PAD;
/** The largest result: the ~16.7 MP canvas limit of iPhone browsers, with a margin. */
export const MAX_OUT_PIXELS = 16_000_000;

export interface Plan {
  /** Size the image is fed to the model at. */
  inW: number; inH: number;
  /** Size of the result. */
  outW: number; outH: number;
  /** The result was made smaller than asked, to fit MAX_OUT_PIXELS. */
  capped: boolean;
  tiles: number;
}

/** Sizes for enlarging a w × h image `scale` times. */
export function plan(w: number, h: number, scale: number, max = MAX_OUT_PIXELS): Plan {
  let outW = Math.round(w * scale), outH = Math.round(h * scale), capped = false;
  if (outW * outH > max) {
    const k = Math.sqrt(max / (outW * outH));
    outW = Math.max(1, Math.floor(outW * k)); outH = Math.max(1, Math.floor(outH * k)); capped = true;
  }
  // Feed the model no more than it needs: its 4× output should be at most twice the result.
  let inW = w, inH = h;
  if (w * 4 > outW * 2) { inW = Math.max(1, Math.ceil(outW / 2)); inH = Math.max(1, Math.ceil(outH / 2)); }
  return { inW, inH, outW, outH, capped, tiles: Math.ceil(inW / STEP) * Math.ceil(inH / STEP) };
}

/** A TILE × TILE planar RGB tile from `src` (RGBA, w × h), starting at (x, y), edges repeated. */
export function tileInput(src: Uint8ClampedArray, w: number, h: number, x: number, y: number): Float32Array {
  const t = new Float32Array(3 * TILE * TILE), plane = TILE * TILE;
  for (let j = 0; j < TILE; j++) {
    const sy = Math.min(h - 1, Math.max(0, y + j));
    for (let i = 0; i < TILE; i++) {
      const sx = Math.min(w - 1, Math.max(0, x + i));
      const p = (sy * w + sx) * 4, q = j * TILE + i;
      t[q] = src[p] / 255; t[plane + q] = src[p + 1] / 255; t[2 * plane + q] = src[p + 2] / 255;
    }
  }
  return t;
}

/** The part of a 4× output tile (planar, 4·TILE square) at (ox, oy), cw × ch pixels, as RGBA. */
export function tileOutput(out: Float32Array, ox: number, oy: number, cw: number, ch: number): Uint8ClampedArray<ArrayBuffer> {
  const O = TILE * 4, plane = O * O;
  const px = new Uint8ClampedArray(cw * ch * 4);
  for (let j = 0; j < ch; j++) {
    for (let i = 0; i < cw; i++) {
      const q = (oy + j) * O + ox + i, p = (j * cw + i) * 4;
      px[p] = out[q] * 255 + 0.5; px[p + 1] = out[plane + q] * 255 + 0.5; px[p + 2] = out[2 * plane + q] * 255 + 0.5; px[p + 3] = 255;
    }
  }
  return px;
}

const canvas = (w: number, h: number) => {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return c;
};

/** Friendlier words for running out of memory, which phones do on big images. */
export function memoryMessage(e: unknown): string {
  const m = (e as Error)?.message ?? String(e);
  return /alloc|memory|out of range|OOM|buffer/i.test(m)
    ? t('noMemory')
    : m;
}

/**
 * Enlarges `image` following `p`, calling `onTile(done, total)` after each tile.
 * Returns a canvas of p.outW × p.outH. Transparency is kept (scaled smoothly).
 */
export async function upscale(image: ImageBitmap, p: Plan, session: ModelSession, onTile?: (done: number, total: number) => void, stop?: () => boolean): Promise<HTMLCanvasElement> {
  const src = canvas(p.inW, p.inH);
  const sctx = src.getContext('2d', { willReadFrequently: true })!;
  sctx.imageSmoothingQuality = 'high';
  sctx.drawImage(image, 0, 0, p.inW, p.inH);
  const data = sctx.getImageData(0, 0, p.inW, p.inH).data;
  let transparent = false;
  for (let i = 3; i < data.length; i += 4) if (data[i] < 255) { transparent = true; break; }

  const out = canvas(p.outW, p.outH);
  const octx = out.getContext('2d')!;
  octx.imageSmoothingQuality = 'high';
  const r = p.outW / (p.inW * 4), ry = p.outH / (p.inH * 4);
  const exact = r === 1 && ry === 1;
  let done = 0;
  for (let ty = 0; ty < p.inH; ty += STEP) {
    for (let tx = 0; tx < p.inW; tx += STEP) {
      if (stop?.()) throw new Stopped();
      const input = tileInput(data, p.inW, p.inH, tx - PAD, ty - PAD);
      const res = await session.run({ [session.inputs[0]]: { type: 'float32', dims: [1, 3, TILE, TILE], data: input } }, [session.outputs[0]]);
      const cw = Math.min(STEP, p.inW - tx), ch = Math.min(STEP, p.inH - ty);
      const img = new ImageData(tileOutput(res[session.outputs[0]].data as Float32Array, PAD * 4, PAD * 4, cw * 4, ch * 4), cw * 4, ch * 4);
      if (exact) octx.putImageData(img, tx * 4, ty * 4);
      else {
        const x0 = Math.round(tx * 4 * r), x1 = Math.round((tx + cw) * 4 * r);
        const y0 = Math.round(ty * 4 * ry), y1 = Math.round((ty + ch) * 4 * ry);
        const bmp = await createImageBitmap(img);
        octx.drawImage(bmp, x0, y0, x1 - x0, y1 - y0);
        bmp.close();
      }
      onTile?.(++done, p.tiles);
    }
  }

  if (transparent) {
    // Alpha isn't something the model enlarges: take it from the original, scaled smoothly.
    const a = canvas(p.outW, p.outH);
    const actx = a.getContext('2d')!;
    actx.imageSmoothingQuality = 'high';
    actx.drawImage(image, 0, 0, p.outW, p.outH);
    octx.globalCompositeOperation = 'destination-in';
    octx.drawImage(a, 0, 0);
    octx.globalCompositeOperation = 'source-over';
    a.width = a.height = 0;
  }
  src.width = src.height = 0;
  return out;
}
