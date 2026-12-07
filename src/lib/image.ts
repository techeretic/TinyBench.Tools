export type OutType = 'image/jpeg' | 'image/png' | 'image/webp';
export const EXT: Record<OutType, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };

/** Re-encode an image in the browser, optionally scaling it down to fit maxDim. */
export async function reencode(file: Blob, type: OutType, quality: number, maxDim = 0, background = '#ffffff'): Promise<{ blob: Blob; width: number; height: number }> {
  const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
  let { width, height } = bmp;
  if (maxDim > 0 && Math.max(width, height) > maxDim) {
    const k = maxDim / Math.max(width, height);
    width = Math.round(width * k);
    height = Math.round(height * k);
  }
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  if (type === 'image/jpeg') {
    // JPEG has no transparency: paint a background first.
    ctx.fillStyle = background;
    ctx.fillRect(0, 0, width, height);
  }
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(bmp, 0, 0, width, height);
  bmp.close();
  const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, type, quality));
  if (!blob) throw new Error('This browser cannot encode ' + type);
  return { blob, width, height };
}

export const renameExt = (name: string, ext: string) => name.replace(/\.[^.]+$/, '') + '.' + ext;

/** Scale an image source onto a new canvas, halving in steps on big downscales for smoother results. */
export function scaleToCanvas(src: CanvasImageSource & { width: number; height: number }, w: number, h: number): HTMLCanvasElement {
  let cur: CanvasImageSource = src;
  let cw = src.width;
  let ch = src.height;
  while (cw / 2 >= w && ch / 2 >= h) {
    const step = document.createElement('canvas');
    step.width = Math.round(cw / 2);
    step.height = Math.round(ch / 2);
    const sctx = step.getContext('2d')!;
    sctx.imageSmoothingQuality = 'high';
    sctx.drawImage(cur, 0, 0, step.width, step.height);
    cur = step; cw = step.width; ch = step.height;
  }
  const out = document.createElement('canvas');
  out.width = w;
  out.height = h;
  const ctx = out.getContext('2d')!;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(cur, 0, 0, w, h);
  return out;
}

/** Encode a canvas, flattening onto white for JPEG. */
export async function encodeCanvas(canvas: HTMLCanvasElement, type: OutType, quality = 0.92): Promise<Blob> {
  let c = canvas;
  if (type === 'image/jpeg') {
    c = document.createElement('canvas');
    c.width = canvas.width;
    c.height = canvas.height;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.drawImage(canvas, 0, 0);
  }
  const blob = await new Promise<Blob | null>((res) => c.toBlob(res, type, quality));
  if (!blob) throw new Error('This browser cannot encode ' + type);
  return blob;
}

/** Output type matching the input file where possible. */
export const sameType = (file: File): OutType =>
  file.type === 'image/png' || file.type === 'image/webp' || file.type === 'image/jpeg' ? (file.type as OutType) : /\.png$/i.test(file.name) ? 'image/png' : 'image/jpeg';
