// Image Compare (TOOL-127): two images as a before/after slider, side by side, onion skin, or a
// pixel diff (marked or heat map), with the mismatch share, SSIM and PSNR. Both images are drawn
// onto one frame (the second scaled to the first, or both at the top-left), and the numbers are
// worked out in two workers at once: one for the pixel diff, one for SSIM.
import { useEffect, useRef, useState } from 'react';
import Icon from '../../components/Icon';
import { downloadBlob, Dropzone, Segmented } from '../../components/ui';
import { Button, Checkbox, ErrorText, Note, Panel, Row, Slider, Stack, Stat, StatGrid } from '../../components/ds';
import { fitPixels } from '../../lib/cutout';
import { frame, verdict, type Align, type DiffStats } from '../../lib/image-compare';
import type { Reply, Request } from '../../lib/image-compare.worker';

type View = 'slider' | 'side' | 'onion' | 'diff';
type DiffStyle = 'marked' | 'heat';
interface Pic { bmp: ImageBitmap; name: string }
interface Framed { a: ImageBitmap; b: ImageBitmap; w: number; h: number; scaled: boolean }

/** Both images on one frame of the same size, capped for phone canvases. */
async function align(A: ImageBitmap, B: ImageBitmap, mode: Align): Promise<Framed> {
  const f = frame(A, B, mode);
  const fit = fitPixels(f.w, f.h);
  const k = fit.w / f.w;
  const draw = (img: ImageBitmap, w: number, h: number) => {
    const c = new OffscreenCanvas(fit.w, fit.h);
    c.getContext('2d')!.drawImage(img, 0, 0, w * k, h * k);
    return c.transferToImageBitmap();
  };
  return {
    a: draw(A, A.width, A.height),
    b: mode === 'fit' ? draw(B, A.width, A.height) : draw(B, B.width, B.height),
    w: fit.w, h: fit.h, scaled: fit.scaled,
  };
}

function pixels(img: ImageBitmap) {
  const c = new OffscreenCanvas(img.width, img.height);
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(img, 0, 0);
  return ctx.getImageData(0, 0, img.width, img.height).data;
}

function paint(c: HTMLCanvasElement | null, src: ImageBitmap | ImageData | null) {
  if (!c || !src) return;
  c.width = src.width; c.height = src.height;
  const ctx = c.getContext('2d')!;
  if (src instanceof ImageData) ctx.putImageData(src, 0, 0); else ctx.drawImage(src, 0, 0);
}

const fmt = (n: number, d = 2) => n.toLocaleString(undefined, { maximumFractionDigits: d, minimumFractionDigits: d });

export default function ImageCompare() {
  const [A, setA] = useState<Pic | null>(null);
  const [B, setB] = useState<Pic | null>(null);
  const [mode, setMode] = useState<Align>('fit');
  const [framed, setFramed] = useState<Framed | null>(null);
  const [view, setView] = useState<View>('slider');
  const [style, setStyle] = useState<DiffStyle>('heat');
  const [split, setSplit] = useState(50);
  const [onion, setOnion] = useState(50);
  const [threshold, setThreshold] = useState(0.1);
  const [aa, setAa] = useState(false);
  const [stats, setStats] = useState<DiffStats | null>(null);
  const [ssim, setSsim] = useState<number | null>(null);
  const [diffs, setDiffs] = useState<{ marked: ImageData; heat: ImageData } | null>(null);
  const [error, setError] = useState('');
  const workers = useRef<Worker[]>([]);
  const seq = useRef(0);
  const framedRef = useRef<Framed | null>(null);
  framedRef.current = framed;
  const ca = useRef<HTMLCanvasElement>(null), cb = useRef<HTMLCanvasElement>(null), cd = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const make = () => new Worker(new URL('../../lib/image-compare.worker.ts', import.meta.url), { type: 'module' });
    workers.current = [make(), make()];
    return () => workers.current.forEach((w) => w.terminate());
  }, []);

  const load = async (files: File[], slot: 'a' | 'b') => {
    setError('');
    const imgs = files.filter((f) => f.type.startsWith('image/') || /\.(avif|heic|bmp|gif)$/i.test(f.name));
    if (!imgs.length) { setError('Those files aren’t images.'); return; }
    try {
      const pics = await Promise.all(imgs.slice(0, 2).map(async (f) => ({ bmp: await createImageBitmap(f, { imageOrientation: 'from-image' }), name: f.name })));
      // Two files at once fill both sides.
      if (pics.length === 2) { setA(pics[0]); setB(pics[1]); } else if (slot === 'a') setA(pics[0]); else setB(pics[0]);
    } catch { setError('Couldn’t read that image. This browser may not support its format.'); }
  };

  useEffect(() => {
    if (!A || !B) { setFramed(null); return; }
    let live = true;
    align(A.bmp, B.bmp, mode).then((f) => { if (live) setFramed(f); });
    return () => { live = false; };
  }, [A, B, mode]);

  // The numbers: diff (depends on threshold and anti-aliasing) and SSIM (only on the images).
  useEffect(() => {
    if (!framed) return;
    const n = ++seq.current;
    setStats(null); setDiffs(null);
    const a = pixels(framed.a), b = pixels(framed.b);
    const [w1] = workers.current;
    w1.onmessage = (e: MessageEvent<Reply>) => {
      const r = e.data;
      if (r.seq !== seq.current || r.part !== 'diff') return;
      if ('error' in r) { setError(`Couldn’t compare the images: ${r.error}`); return; }
      setStats(r.stats);
      setDiffs({ marked: new ImageData(r.marked as Uint8ClampedArray<ArrayBuffer>, framed.w, framed.h), heat: new ImageData(r.heat as Uint8ClampedArray<ArrayBuffer>, framed.w, framed.h) });
    };
    w1.postMessage({ seq: n, part: 'diff', a, b, w: framed.w, h: framed.h, opts: { threshold, includeAA: aa } } satisfies Request, [a.buffer, b.buffer]);
  }, [framed, threshold, aa]);

  useEffect(() => {
    if (!framed) return;
    setSsim(null);
    const a = pixels(framed.a), b = pixels(framed.b);
    const w2 = workers.current[1];
    const mine = framed;
    w2.onmessage = (e: MessageEvent<Reply>) => {
      const r = e.data;
      if (r.part !== 'ssim' || mine !== framedRef.current) return;
      if ('error' in r) { setError(`Couldn’t work out SSIM: ${r.error}`); return; }
      setSsim(r.ssim);
    };
    w2.postMessage({ seq: 0, part: 'ssim', a, b, w: framed.w, h: framed.h, opts: { threshold, includeAA: aa } } satisfies Request, [a.buffer, b.buffer]);
  }, [framed]);
  useEffect(() => {
    if (!framed) return;
    if (view === 'diff') paint(cd.current, diffs ? diffs[style] : null);
    else { paint(ca.current, framed.a); paint(cb.current, framed.b); }
  }, [framed, view, diffs, style]);

  const save = async (name: string, draw: (ctx: OffscreenCanvasRenderingContext2D, c: OffscreenCanvas) => void, w: number, h: number) => {
    const c = new OffscreenCanvas(w, h);
    draw(c.getContext('2d')!, c);
    downloadBlob(await c.convertToBlob({ type: 'image/png' }), name);
  };
  const saveDiff = () => diffs && framed && save(`difference-${style === 'heat' ? 'heat-map' : 'marked'}.png`, (ctx) => ctx.putImageData(diffs[style], 0, 0), framed.w, framed.h);
  const saveSide = () => {
    if (!framed || !A || !B) return;
    const gap = Math.round(framed.w * 0.02), label = Math.max(24, Math.round(framed.w * 0.035));
    save('side-by-side.png', (ctx) => {
      ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, framed.w * 2 + gap, framed.h + label * 2);
      ctx.drawImage(framed.a, 0, 0); ctx.drawImage(framed.b, framed.w + gap, 0);
      ctx.fillStyle = '#222222'; ctx.font = `600 ${Math.round(label * 0.8)}px system-ui, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(A.name, framed.w / 2, framed.h + label, framed.w * 0.95);
      ctx.fillText(B.name, framed.w * 1.5 + gap, framed.h + label, framed.w * 0.95);
    }, framed.w * 2 + gap, framed.h + label * 2);
  };

  const sizesDiffer = A && B && (A.bmp.width !== B.bmp.width || A.bmp.height !== B.bmp.height);
  const swap = () => { setA(B); setB(A); };

  return (
    <Stack>
      <Row align="start" className="ic-drops">
        <div className="ic-drop">
          <Dropzone accept="image/*" onFiles={(f) => load(f, 'a')}>{A ? <>First: {A.name}. Drop another, or <u>browse</u></> : <>First image (before), or drop both. <u>Browse</u></>}</Dropzone>
        </div>
        <div className="ic-drop">
          <Dropzone accept="image/*" multiple={false} onFiles={(f) => load(f, 'b')}>{B ? <>Second: {B.name}. Drop another, or <u>browse</u></> : <>Second image (after), or <u>browse</u></>}</Dropzone>
        </div>
      </Row>
      {error && <ErrorText>{error}</ErrorText>}
      {A && B && (
        <>
          <Panel className="stack">
            <Row>
              <Segmented<View> label="View" value={view} onChange={setView} options={[{ value: 'slider', label: 'Slider' }, { value: 'side', label: 'Side by side' }, { value: 'onion', label: 'Onion skin' }, { value: 'diff', label: 'Difference' }]} />
              <Button variant="ghost" onClick={swap}>Swap</Button>
            </Row>
            {sizesDiffer && (
              <Row align="center">
                <Note>The sizes differ ({A.bmp.width} × {A.bmp.height} and {B.bmp.width} × {B.bmp.height}).</Note>
                <Segmented<Align> label="Line up" value={mode} onChange={setMode} options={[{ value: 'fit', label: 'Scale the second to fit' }, { value: 'topleft', label: 'Top-left, actual size' }]} />
              </Row>
            )}
            {framed?.scaled && <Note>Compared at {framed.w} × {framed.h}, scaled down to 16 megapixels, the most phone browsers can draw.</Note>}
            {view === 'slider' && <Slider id="ic-split" label="Divider" value={split} unit="%" min={0} max={100} onValue={setSplit} />}
            {view === 'onion' && <Slider id="ic-onion" label="Second image opacity" value={onion} unit="%" min={0} max={100} onValue={setOnion} />}
            {view === 'diff' && (
              <Row>
                <Segmented<DiffStyle> label="Difference style" value={style} onChange={setStyle} options={[{ value: 'heat', label: 'Heat map' }, { value: 'marked', label: 'Marked pixels' }]} />
                <Slider id="ic-threshold" label="Threshold" value={threshold} min={0} max={0.5} step={0.01} onValue={setThreshold} />
                <Checkbox label="Count anti-aliased edges" checked={aa} onChange={(e) => setAa(e.target.checked)} />
              </Row>
            )}
            <div className={`ic-stage ic-${view}`} data-testid="ic-stage">
              {view === 'diff' ? (
                <canvas ref={cd} className="ic-canvas" role="img" aria-label={style === 'heat' ? 'Heat map of the differences' : 'Differing pixels marked'} />
              ) : view === 'side' ? (
                <>
                  <figure><canvas ref={ca} className="ic-canvas" role="img" aria-label={`First image: ${A.name}`} /><figcaption className="small muted break">{A.name}</figcaption></figure>
                  <figure><canvas ref={cb} className="ic-canvas" role="img" aria-label={`Second image: ${B.name}`} /><figcaption className="small muted break">{B.name}</figcaption></figure>
                </>
              ) : (
                <div className="ic-stack">
                  <canvas ref={ca} className="ic-canvas" role="img" aria-label={`First image: ${A.name}`} />
                  <canvas ref={cb} className="ic-canvas ic-top" aria-hidden="true"
                    style={view === 'slider' ? { clipPath: `inset(0 0 0 ${split}%)` } : { opacity: onion / 100 }} />
                  {view === 'slider' && <div className="ic-divider" style={{ left: `${split}%` }} aria-hidden="true" />}
                  {view === 'slider' && (
                    <input className="ic-drag" type="range" min={0} max={100} step={0.5} value={split} onChange={(e) => setSplit(Number(e.target.value))} aria-label="Drag to compare: first image on the left, second on the right" />
                  )}
                </div>
              )}
            </div>
            {view === 'diff' && style === 'heat' && <Note>Grey: unchanged. A faint pink tint: a tiny change, such as compression noise. Red to yellow to white: small to large change.</Note>}
            {view === 'diff' && style === 'marked' && <Note>Red: pixels that differ (blue where the second image is darker). Yellow: anti-aliased edges, not counted unless you choose to.</Note>}
          </Panel>
          <Panel className="stack" data-testid="ic-stats" aria-live="polite">
            {stats ? (
              <>
                <p><b>{verdict({ ...stats, ssim: ssim ?? 1 })}</b></p>
                <StatGrid>
                  <Stat label="Pixels that differ" value={`${fmt(stats.mismatchPct)}%`} />
                  <Stat label="Differing pixels" value={stats.mismatched.toLocaleString()} />
                  <Stat label="SSIM (1 = same)" value={ssim == null ? '…' : ssim.toFixed(4)} />
                  <Stat label="PSNR" value={Number.isFinite(stats.psnr) ? `${fmt(stats.psnr)} dB` : '∞ (identical)'} />
                </StatGrid>
                <Note>Compared at {stats.width} × {stats.height} in {Math.round(stats.ms)} ms. SSIM compares structure and brightness the way eyes do (above 0.98 is usually invisible). PSNR measures noise: above 40 dB is excellent, 30 to 40 dB good.</Note>
              </>
            ) : <p className="muted" role="status">Comparing…</p>}
            <Row>
              <Button disabled={!diffs} onClick={saveDiff}><Icon name="download" size={15} />Download difference (PNG)</Button>
              <Button disabled={!framed} onClick={saveSide}><Icon name="download" size={15} />Download side by side (PNG)</Button>
            </Row>
          </Panel>
        </>
      )}
    </Stack>
  );
}
