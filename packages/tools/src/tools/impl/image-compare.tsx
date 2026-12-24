// Image Compare (TOOL-127): two images as a before/after slider, side by side, onion skin, or a
// pixel diff (marked or heat map), with the mismatch share, SSIM and PSNR. Both images are drawn
// onto one frame (the second scaled to the first, or both at the top-left), and the numbers are
// worked out in two workers at once: one for the pixel diff, one for SSIM.
import { useEffect, useRef, useState } from 'react';
import Icon from '../../components/Icon';
import { downloadBlob, Dropzone, MARKS, Segmented, tu } from '../../components/ui';
import { Button, Checkbox, ErrorText, Note, Panel, Row, Slider, Stack, Stat, StatGrid } from '../../components/ds';
import { fitPixels } from '../../lib/cutout';
import { frame, verdict, type Align, type DiffStats } from '../../lib/image-compare';
import type { Reply, Request } from '../../lib/image-compare.worker';
import { fixed } from '../../lib/bytes';
import { messages, number } from '../../i18n';
import en from '../../i18n/en/image-compare';
import imageEn from '../../i18n/en/image';

const t = messages('image-compare', en);
const ti = messages('image', imageEn);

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

const fmt = (n: number, d = 2) => number(n, { maximumFractionDigits: d, minimumFractionDigits: d });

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
    if (!imgs.length) { setError(ti('noImages')); return; }
    try {
      const pics = await Promise.all(imgs.slice(0, 2).map(async (f) => ({ bmp: await createImageBitmap(f, { imageOrientation: 'from-image' }), name: f.name })));
      // Two files at once fill both sides.
      if (pics.length === 2) { setA(pics[0]); setB(pics[1]); } else if (slot === 'a') setA(pics[0]); else setB(pics[0]);
    } catch { setError(ti('unreadable')); }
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
      if ('error' in r) { setError(t('compareFailed', { message: r.error })); return; }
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
      if ('error' in r) { setError(t('ssimFailed', { message: r.error })); return; }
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
  const saveDiff = () => diffs && framed && save(t(style === 'heat' ? 'heatFile' : 'markedFile'), (ctx) => ctx.putImageData(diffs[style], 0, 0), framed.w, framed.h);
  const saveSide = () => {
    if (!framed || !A || !B) return;
    const gap = Math.round(framed.w * 0.02), label = Math.max(24, Math.round(framed.w * 0.035));
    save(t('sideFile'), (ctx) => {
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
          <Dropzone accept="image/*" onFiles={(f) => load(f, 'a')} sample="compare">{A ? t.rich('dropFirstAnother', MARKS, { name: A.name }) : t.rich('dropFirst', MARKS)}</Dropzone>
        </div>
        <div className="ic-drop">
          <Dropzone accept="image/*" multiple={false} onFiles={(f) => load(f, 'b')}>{B ? t.rich('dropSecondAnother', MARKS, { name: B.name }) : t.rich('dropSecond', MARKS)}</Dropzone>
        </div>
      </Row>
      {error && <ErrorText>{error}</ErrorText>}
      {A && B && (
        <>
          <Panel className="stack">
            <Row>
              <Segmented<View> label={t('view')} value={view} onChange={setView} options={(['slider', 'side', 'onion', 'diff'] as const).map((value) => ({ value, label: t(value) }))} />
              <Button variant="ghost" onClick={swap}>{t('swap')}</Button>
            </Row>
            {sizesDiffer && (
              <Row align="center">
                <Note>{t('sizesDiffer', { a: `${A.bmp.width} × ${A.bmp.height}`, b: `${B.bmp.width} × ${B.bmp.height}` })}</Note>
                <Segmented<Align> label={t('lineUp')} value={mode} onChange={setMode} options={[{ value: 'fit', label: t('fit') }, { value: 'topleft', label: t('topleft') }]} />
              </Row>
            )}
            {framed?.scaled && <Note>{t('scaled', { w: String(framed.w), h: String(framed.h) })}</Note>}
            {view === 'slider' && <Slider id="ic-split" label={t('divider')} value={split} unit="%" min={0} max={100} onValue={setSplit} />}
            {view === 'onion' && <Slider id="ic-onion" label={t('secondOpacity')} value={onion} unit="%" min={0} max={100} onValue={setOnion} />}
            {view === 'diff' && (
              <Row>
                <Segmented<DiffStyle> label={t('diffStyle')} value={style} onChange={setStyle} options={[{ value: 'heat', label: t('heat') }, { value: 'marked', label: t('marked') }]} />
                <Slider id="ic-threshold" label={t('threshold')} value={threshold} min={0} max={0.5} step={0.01} onValue={setThreshold} />
                <Checkbox label={t('countEdges')} checked={aa} onChange={(e) => setAa(e.target.checked)} />
              </Row>
            )}
            <div className={`ic-stage ic-${view}`} data-testid="ic-stage">
              {view === 'diff' ? (
                <canvas ref={cd} className="ic-canvas" role="img" aria-label={t(style === 'heat' ? 'heatPicture' : 'markedPicture')} />
              ) : view === 'side' ? (
                <>
                  <figure><canvas ref={ca} className="ic-canvas" role="img" aria-label={t('firstImage', { name: A.name })} /><figcaption className="small muted break">{A.name}</figcaption></figure>
                  <figure><canvas ref={cb} className="ic-canvas" role="img" aria-label={t('secondImage', { name: B.name })} /><figcaption className="small muted break">{B.name}</figcaption></figure>
                </>
              ) : (
                <div className="ic-stack">
                  <canvas ref={ca} className="ic-canvas" role="img" aria-label={t('firstImage', { name: A.name })} />
                  <canvas ref={cb} className="ic-canvas ic-top" aria-hidden="true"
                    style={view === 'slider' ? { clipPath: `inset(0 0 0 ${split}%)` } : { opacity: onion / 100 }} />
                  {view === 'slider' && <div className="ic-divider" style={{ left: `${split}%` }} aria-hidden="true" />}
                  {view === 'slider' && (
                    <input className="ic-drag" type="range" min={0} max={100} step={0.5} value={split} onChange={(e) => setSplit(Number(e.target.value))} aria-label={t('drag')} />
                  )}
                </div>
              )}
            </div>
            {view === 'diff' && style === 'heat' && <Note>{t('heatLegend')}</Note>}
            {view === 'diff' && style === 'marked' && <Note>{t('markedLegend')}</Note>}
          </Panel>
          <Panel className="stack" data-testid="ic-stats" aria-live="polite">
            {stats ? (
              <>
                <p><b>{t(verdict({ ...stats, ssim: ssim ?? 1 }))}</b></p>
                <StatGrid>
                  <Stat label={t('differingShare')} value={tu('percent', { n: fmt(stats.mismatchPct) })} />
                  <Stat label={t('differingCount')} value={number(stats.mismatched)} />
                  <Stat label={t('ssim')} value={ssim == null ? '…' : fixed(ssim, 4)} />
                  <Stat label="PSNR" value={Number.isFinite(stats.psnr) ? `${fmt(stats.psnr)} dB` : t('infinite')} />
                </StatGrid>
                <Note>{t('comparedAt', { w: String(stats.width), h: String(stats.height), ms: String(Math.round(stats.ms)) })} {t('explain')}</Note>
              </>
            ) : <p className="muted" role="status">{t('comparing')}</p>}
            <Row>
              <Button disabled={!diffs} onClick={saveDiff}><Icon name="download" size={15} />{t('downloadDiff')}</Button>
              <Button disabled={!framed} onClick={saveSide}><Icon name="download" size={15} />{t('downloadSide')}</Button>
            </Row>
          </Panel>
        </>
      )}
    </Stack>
  );
}
