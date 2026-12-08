// Large test files for the top-10 tool tests (TOOL-145), built from scratch so nothing binary is
// checked in: a ~50 MB PDF (photo pages with a line of text each) and a 20-megapixel JPEG.
// Made once into tests/.fixtures/ (gitignored) by the global setup, reused after that.
import { chromium } from '@playwright/test';
import { PDFDocument, StandardFonts } from 'pdf-lib';
import { existsSync, mkdirSync, renameSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export const FIX = fileURLToPath(new URL('../.fixtures/', import.meta.url));
export const BIG_PDF = FIX + 'big-50mb.pdf';
export const BIG_PDF_PAGES = 27;
export const PHOTO_20MP = FIX + 'photo-20mp.jpg';
export const PHOTO_W = 5472;
export const PHOTO_H = 3648;
export const SMALL_JPG = FIX + 'small.jpg';
export const TEXT_PDF = FIX + 'text.pdf';

/** Noisy "photos" (gradient + circles + noise) encoded as JPEG by the browser. */
async function drawJpegs(sizes: { w: number; h: number; q: number; seed: number }[]): Promise<Buffer[]> {
  const browser = await chromium.launch();
  const page = await browser.newPage();
  const out: number[][] = [];
  for (const s of sizes) {
    out.push(await page.evaluate(async ({ w, h, q, seed }) => {
      const c = new OffscreenCanvas(w, h);
      const g = c.getContext('2d')!;
      let r = seed;
      const rnd = () => ((r = (r * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
      const grad = g.createLinearGradient(0, 0, w, h);
      grad.addColorStop(0, '#1e3a8a'); grad.addColorStop(0.5, '#f59e0b'); grad.addColorStop(1, '#10b981');
      g.fillStyle = grad; g.fillRect(0, 0, w, h);
      for (let i = 0; i < 80; i++) {
        g.fillStyle = `hsla(${rnd() * 360},70%,55%,0.6)`;
        g.beginPath(); g.arc(rnd() * w, rnd() * h, 10 + rnd() * w * 0.1, 0, Math.PI * 2); g.fill();
      }
      const img = g.getImageData(0, 0, w, h);
      for (let i = 0; i < img.data.length; i += 4) for (let k = 0; k < 3; k++) img.data[i + k] = Math.min(255, Math.max(0, img.data[i + k] + (rnd() - 0.5) * 60));
      g.putImageData(img, 0, 0);
      const blob = await c.convertToBlob({ type: 'image/jpeg', quality: q });
      return Array.from(new Uint8Array(await blob.arrayBuffer()));
    }, s));
  }
  await browser.close();
  return out.map((b) => Buffer.from(b));
}

function save(path: string, bytes: Uint8Array) {
  writeFileSync(path + '.tmp', bytes);
  renameSync(path + '.tmp', path);
}

export default async function makeFixtures() {
  mkdirSync(FIX, { recursive: true });
  if ([BIG_PDF, PHOTO_20MP, SMALL_JPG, TEXT_PDF].every((p) => existsSync(p))) return;

  const [photo, small, ...pagePhotos] = await drawJpegs([
    { w: PHOTO_W, h: PHOTO_H, q: 0.9, seed: 7 },
    { w: 1200, h: 800, q: 0.9, seed: 11 },
    ...[1, 2, 3, 4].map((seed) => ({ w: 1700, h: 2200, q: 0.92, seed: 100 + seed })),
  ]);
  save(PHOTO_20MP, photo);
  save(SMALL_JPG, small);

  // Each page embeds its own copy of a photo, so the file really is ~50 MB.
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  for (let i = 1; i <= BIG_PDF_PAGES; i++) {
    const page = doc.addPage([612, 792]);
    const jpg = await doc.embedJpg(pagePhotos[i % pagePhotos.length]);
    page.drawImage(jpg, { x: 36, y: 72, width: 540, height: 700 });
    page.drawText(`Large file page ${i} of ${BIG_PDF_PAGES}`, { x: 36, y: 36, size: 14, font });
  }
  save(BIG_PDF, await doc.save());

  const text = await PDFDocument.create();
  const tf = await text.embedFont(StandardFonts.Helvetica);
  text.addPage([612, 792]).drawText('Hello from page one', { x: 72, y: 700, size: 18, font: tf });
  text.addPage([612, 792]).drawText('Invoice total 42.00', { x: 72, y: 700, size: 18, font: tf });
  save(TEXT_PDF, await text.save());
}
