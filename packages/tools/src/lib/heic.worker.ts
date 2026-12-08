/// <reference lib="webworker" />
// HEIC & RAW Converter (TOOL-129): decodes one HEIC/HEIF photo with libheif (LGPL-3.0, loaded on
// first use from the site's vendor/heif folder) and encodes it as JPEG, PNG or WebP, or hands the
// pixels back for AVIF. Several of these run at once for a batch.
//
// In:  { id, base, bytes, type, quality }   (type 'pixels' returns RGBA instead of a file)
// Out: { id, w, h, scaled, bytes?, pixels? } | { id, error }

interface HeifImage { get_width(): number; get_height(): number; is_primary(): boolean; display(d: { data: Uint8ClampedArray; width: number; height: number }, cb: (d: unknown) => void): void; free(): void }
let lib: Promise<{ HeifDecoder: new () => { decode(b: Uint8Array): HeifImage[] } }> | null = null;

/** Largest canvas this browser can really draw on (phones stop at about 16.7 megapixels). */
function canvasFits(w: number, h: number) {
  try {
    const c = new OffscreenCanvas(w, h);
    const x = c.getContext('2d');
    if (!x) return false;
    x.fillStyle = '#ff0000';
    x.fillRect(w - 1, h - 1, 1, 1);
    return x.getImageData(w - 1, h - 1, 1, 1).data[0] === 255;
  } catch { return false; }
}

self.onmessage = async (e: MessageEvent) => {
  const { id, base, bytes, type, quality } = e.data as { id: number; base: string; bytes: ArrayBuffer; type: string; quality: number };
  try {
    lib ??= import(/* @vite-ignore */ `${base}libheif-bundle.mjs`).then(async (m) => {
      const made = m.default();
      return made && typeof made.then === 'function' ? await made : made;
    });
    const L = await lib;
    const images = new L.HeifDecoder().decode(new Uint8Array(bytes));
    if (!images.length) throw new Error('No picture was found in this file.');
    const img = images.find((i) => i.is_primary()) ?? images[0];
    const w = img.get_width(), h = img.get_height();
    const data = new Uint8ClampedArray(w * h * 4);
    await new Promise<void>((res, rej) => img.display({ data, width: w, height: h }, (d) => (d ? res() : rej(new Error('This HEIC file could not be decoded.')))));
    for (const i of images) i.free();
    let W = w, H = h, scaled = false;
    if (!canvasFits(w, h)) {
      const k = Math.sqrt(16_000_000 / (w * h));
      W = Math.floor(w * k); H = Math.floor(h * k); scaled = true;
    }
    const full = new OffscreenCanvas(w, h);
    let c: OffscreenCanvas;
    if (!scaled) { c = full; c.getContext('2d')!.putImageData(new ImageData(data, w, h), 0, 0); }
    else {
      // Too big to draw at once on this device: scale it down through a bitmap.
      const bmp = await createImageBitmap(new ImageData(data, w, h), { resizeWidth: W, resizeHeight: H, resizeQuality: 'high' });
      c = new OffscreenCanvas(W, H);
      c.getContext('2d')!.drawImage(bmp, 0, 0);
      bmp.close();
    }
    if (type === 'pixels') {
      const px = c.getContext('2d')!.getImageData(0, 0, W, H).data;
      (self as unknown as Worker).postMessage({ id, w: W, h: H, scaled, pixels: px.buffer }, [px.buffer]);
      return;
    }
    const blob = await c.convertToBlob({ type, quality });
    const out = await blob.arrayBuffer();
    (self as unknown as Worker).postMessage({ id, w: W, h: H, scaled, bytes: out }, [out]);
  } catch (err) {
    (self as unknown as Worker).postMessage({ id, error: (err as Error)?.message || String(err) });
  }
};
