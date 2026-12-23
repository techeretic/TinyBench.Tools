import { useEffect, useMemo, useRef, useState } from 'react';
import Icon from '../../components/Icon';
import { CopyButton, downloadBlob, Dropzone, MARKS, Segmented, tu } from '../../components/ui';
import { canvasToBlob, zipFiles } from '../../lib/pdf';
import { Button, Fixed, Grid2, Panel, Row, Stack } from '../../components/ds';
import { messages } from '../../i18n';
import en from '../../i18n/en/favicon-generator';

const t = messages('favicon-generator', en);

type Src = 'text' | 'image';
type Shape = 'square' | 'rounded' | 'circle' | 'none';
interface Opts { src: Src; text: string; fg: string; bg: string; shape: Shape; pad: number; weight: number; font: string }

const FONTS: [string, 'sans' | 'serif' | 'mono' | 'emoji'][] = [['system-ui, sans-serif', 'sans'], ['Georgia, serif', 'serif'], ['ui-monospace, monospace', 'mono'], ['"Segoe UI Emoji","Apple Color Emoji","Noto Color Emoji",sans-serif', 'emoji']];

function draw(c: HTMLCanvasElement, n: number, o: Opts, img: ImageBitmap | null, opaque = false) {
  c.width = n; c.height = n;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, n, n);
  const shape = opaque && o.shape === 'none' ? 'square' : opaque && o.shape !== 'square' ? 'square' : o.shape;
  if (shape !== 'none') {
    ctx.fillStyle = o.bg;
    ctx.beginPath();
    if (shape === 'circle') ctx.arc(n / 2, n / 2, n / 2, 0, Math.PI * 2);
    else if (shape === 'rounded') ctx.roundRect(0, 0, n, n, n * 0.22);
    else ctx.rect(0, 0, n, n);
    ctx.fill();
  }
  const inset = n * (o.pad / 100);
  const box = n - inset * 2;
  if (o.src === 'image' && img) {
    const k = Math.min(box / img.width, box / img.height);
    const w = img.width * k, h = img.height * k;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, (n - w) / 2, (n - h) / 2, w, h);
  } else if (o.src === 'text' && o.text.trim()) {
    const text = o.text.trim();
    ctx.fillStyle = o.fg;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    let size = box;
    ctx.font = `${o.weight} ${size}px ${o.font}`;
    let m = ctx.measureText(text);
    const fit = () => Math.max(m.width, m.actualBoundingBoxAscent + m.actualBoundingBoxDescent);
    size = size * (box / fit());
    ctx.font = `${o.weight} ${size}px ${o.font}`;
    m = ctx.measureText(text);
    const y = n / 2 + (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2;
    ctx.fillText(text, n / 2, y);
  }
  return c;
}

/** Build a .ico holding PNG images (supported by every browser since IE 11). */
async function makeIco(pngs: { size: number; blob: Blob }[]) {
  const datas = await Promise.all(pngs.map(async (p) => new Uint8Array(await p.blob.arrayBuffer())));
  const head = 6 + 16 * pngs.length;
  const total = head + datas.reduce((a, d) => a + d.length, 0);
  const out = new Uint8Array(total);
  const dv = new DataView(out.buffer);
  dv.setUint16(2, 1, true); dv.setUint16(4, pngs.length, true);
  let off = head;
  pngs.forEach((p, i) => {
    const e = 6 + i * 16;
    out[e] = p.size >= 256 ? 0 : p.size; out[e + 1] = p.size >= 256 ? 0 : p.size;
    dv.setUint16(e + 4, 1, true); dv.setUint16(e + 6, 32, true);
    dv.setUint32(e + 8, datas[i].length, true); dv.setUint32(e + 12, off, true);
    out.set(datas[i], off); off += datas[i].length;
  });
  return out;
}

const HTML = `<link rel="icon" href="/favicon.ico" sizes="32x32">
<link rel="icon" type="image/png" sizes="16x16" href="/favicon-16x16.png">
<link rel="icon" type="image/png" sizes="32x32" href="/favicon-32x32.png">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
<link rel="manifest" href="/site.webmanifest">`;

export default function FaviconGenerator() {
  const [o, setO] = useState<Opts>({ src: 'text', text: 'P', fg: '#ffffff', bg: '#4f46e5', shape: 'rounded', pad: 14, weight: 800, font: FONTS[0][0] });
  const [img, setImg] = useState<ImageBitmap | null>(null);
  const [name, setName] = useState(() => t('mySite'));
  const [busy, setBusy] = useState(false);
  const previews = useRef<(HTMLCanvasElement | null)[]>([]);
  const set = <K extends keyof Opts>(k: K, v: Opts[K]) => setO((c) => ({ ...c, [k]: v }));
  const SIZES = [128, 64, 32, 16];

  useEffect(() => { SIZES.forEach((s, i) => { const c = previews.current[i]; if (c) { draw(c, s * 2, o, img); c.style.width = c.style.height = `${s}px`; } }); });
  useEffect(() => () => img?.close(), [img]);

  const load = async (files: File[]) => {
    const f = files.find((x) => x.type.startsWith('image/'));
    if (!f) return;
    try { setImg(await createImageBitmap(f)); setO((c) => ({ ...c, src: 'image', pad: 6, shape: 'none' })); } catch { /* unreadable */ }
  };

  const manifest = useMemo(() => JSON.stringify({ name, short_name: name.slice(0, 12), icons: [{ src: '/icon-192.png', sizes: '192x192', type: 'image/png' }, { src: '/icon-512.png', sizes: '512x512', type: 'image/png' }], theme_color: o.bg, background_color: o.bg, display: 'standalone' }, null, 2), [name, o.bg]);

  const build = async () => {
    setBusy(true);
    const png = async (n: number, opaque = false) => canvasToBlob(draw(document.createElement('canvas'), n, o, img, opaque), 'image/png');
    const icoParts = await Promise.all([16, 32, 48].map(async (size) => ({ size, blob: await png(size) })));
    const files = [
      { name: 'favicon.ico', data: await makeIco(icoParts) },
      ...(await Promise.all(([[16, 'favicon-16x16.png'], [32, 'favicon-32x32.png'], [192, 'icon-192.png'], [512, 'icon-512.png']] as const).map(async ([n, f]) => ({ name: f, data: new Uint8Array(await (await png(n)).arrayBuffer()) })))),
      { name: 'apple-touch-icon.png', data: new Uint8Array(await (await png(180, true)).arrayBuffer()) },
      { name: 'site.webmanifest', data: new TextEncoder().encode(manifest) },
      { name: 'README.txt', data: new TextEncoder().encode(`${t('readme', { tag: '<head>' })}\n\n${HTML}\n`) },
    ];
    downloadBlob(await zipFiles(files), t('zipName'));
    setBusy(false);
  };

  return (
    <Stack>
      <Segmented<Src> value={o.src} onChange={(v) => set('src', v)} options={[{ value: 'text', label: t('fromText') }, { value: 'image', label: t('fromImage') }]} />
      {o.src === 'image' && <Dropzone accept="image/*" multiple={false} onFiles={load} sample="logo">{img ? t('dropAnother', { w: String(img.width), h: String(img.height) }) : t.rich('drop', MARKS)}</Dropzone>}
      <Grid2 top>
        <Panel className="stack">
          {o.src === 'text' && (
            <Row>
              <Fixed width={110}><label htmlFor="fv-t">{t('text')}</label><input className="u-fs-1_2rem" id="fv-t" type="text" value={o.text} maxLength={3} onChange={(e) => set('text', e.target.value)} /></Fixed>
              <div><label htmlFor="fv-f">{t('font')}</label><select id="fv-f" value={o.font} onChange={(e) => set('font', e.target.value)}>{FONTS.map(([v, l]) => <option key={l} value={v}>{t(l)}</option>)}</select></div>
              <Fixed><label>{t('weight')}</label><Segmented value={String(o.weight)} onChange={(v) => set('weight', Number(v))} options={[{ value: '500', label: t('regular') }, { value: '800', label: tu('bold') }]} /></Fixed>
            </Row>
          )}
          <div><label>{t('shape')}</label><Segmented<Shape> value={o.shape} onChange={(v) => set('shape', v)} options={[{ value: 'rounded', label: t('rounded') }, { value: 'circle', label: t('circle') }, { value: 'square', label: t('square') }, { value: 'none', label: t('noShape') }]} /></div>
          <Row align="center">
            {o.shape !== 'none' && <label className="check shrink">{t('background')} <input type="color" value={o.bg} onChange={(e) => set('bg', e.target.value)} className="color-sm" /></label>}
            {o.src === 'text' && <label className="check shrink">{t('text')} <input type="color" value={o.fg} onChange={(e) => set('fg', e.target.value)} className="color-sm" /></label>}
          </Row>
          <div><label htmlFor="fv-p">{t('padding', { percent: o.pad })}</label><input id="fv-p" type="range" min={0} max={30} value={o.pad} onChange={(e) => set('pad', Number(e.target.value))} /></div>
          <div><label htmlFor="fv-n">{t('siteName')}</label><input id="fv-n" type="text" value={name} onChange={(e) => setName(e.target.value)} /></div>
        </Panel>
        <Panel>
          <label>{t('preview')}</label>
          <div className="u-d-flex-items-end-gap-18-wrap-wrap-p-0_5rem-0">
            {SIZES.map((s, i) => <canvas key={s} ref={(el) => { previews.current[i] = el; }} aria-label={t('previewSize', { size: s })} />)}
          </div>
          <div className="u-d-flex-gap-8-items-center-bg-color-chrome-tab-r-9px-9px-0-0-p-8px-12px-maxw-260-mt-8">
            <canvas ref={(el) => { if (el) { draw(el, 32, o, img); el.style.width = el.style.height = '16px'; } }} aria-hidden="true" />
            <span className="u-fs-13-c-color-chrome-text-ws-nowrap-of-hidden-text-overflow-ellipsis">{name}</span>
          </div>
          <Button className="wraps u-mt-0_75rem" variant="primary" disabled={busy || (o.src === 'image' && !img)} onClick={build}><Icon name="download" size={15} />{t(busy ? 'building' : 'download')}</Button>
          <p className="muted small">{t('contents')}</p>
        </Panel>
      </Grid2>
      <Panel>
        <Row align="center" bar><b>{t('addToHead', { tag: '<head>' })}</b><span className="shrink push"><CopyButton text={HTML} /></span></Row>
        <pre className="output flush" data-no-i18n>{HTML}</pre>
      </Panel>
    </Stack>
  );
}
