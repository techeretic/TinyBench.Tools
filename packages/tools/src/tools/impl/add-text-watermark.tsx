// Add Text & Watermark (TOOL-126): a text or logo watermark, or meme captions, on one photo or a
// batch. The preview draws the first photo small with the same relative sizes as the full-size
// output. Batches are processed two photos at a time and streamed into a ZIP as they finish, so
// only the finished files (not every decoded photo) are held in memory.
import { useEffect, useRef, useState } from 'react';
import Icon from '../../components/Icon';
import { downloadBlob, Dropzone, formatBytes, MARKS, Segmented, tu } from '../../components/ui';
import { Button, Checkbox, ColorInput, ErrorText, Field, Note, Panel, Row, Slider, Stack } from '../../components/ds';
import { fitPixels } from '../../lib/cutout';
import { DEFAULT_MARK, FONTS, drawMark, fontName, loadFont, outName, outType, uniqueNames, type FontId, type Mark, type Place } from '../../lib/watermark';
import { messages } from '../../i18n';
import en from '../../i18n/en/add-text-watermark';
import imageEn from '../../i18n/en/image';

const t = messages('add-text-watermark', en);
const ti = messages('image', imageEn);

const GRID = ['tl', 'tc', 'tr', 'ml', 'mc', 'mr', 'bl', 'bc', 'br'] as const satisfies readonly Place[];
const EXT = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' } as const;
const PREVIEW = 900;

interface Item { file: File; thumb: string }
interface Done { name: string; size: number; scaled: boolean }

/** Decodes, watermarks and encodes one photo at full size (capped for phone canvases). */
async function process(file: File, mark: Mark, logo: ImageBitmap | null) {
  const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
  const { w, h, scaled } = fitPixels(bmp.width, bmp.height);
  const c = new OffscreenCanvas(w, h);
  const ctx = c.getContext('2d')!;
  const type = outType(file.type);
  if (type === 'image/jpeg') { ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, w, h); }
  ctx.drawImage(bmp, 0, 0, w, h);
  bmp.close();
  drawMark(ctx, w, h, mark, logo);
  const blob = await c.convertToBlob({ type, quality: 0.92 });
  c.width = c.height = 0;
  return { blob, type, scaled };
}

export default function AddTextWatermark() {
  const [items, setItems] = useState<Item[]>([]);
  const [mark, setMark] = useState<Mark>(() => ({ ...DEFAULT_MARK, text: t('yourName') }));
  const [logo, setLogo] = useState<{ bmp: ImageBitmap; name: string } | null>(null);
  const [keepNames, setKeepNames] = useState(false);
  const [busy, setBusy] = useState('');
  const [done, setDone] = useState<Done[] | null>(null);
  const [error, setError] = useState('');
  const [fontReady, setFontReady] = useState(0);
  const preview = useRef<HTMLCanvasElement>(null);
  const first = useRef<ImageBitmap | null>(null);
  const [firstReady, setFirstReady] = useState(0);
  const urls = useRef<string[]>([]);
  useEffect(() => () => urls.current.forEach((u) => URL.revokeObjectURL(u)), []);

  const set = <K extends keyof Mark>(k: K, v: Mark[K]) => { setMark((m) => ({ ...m, [k]: v })); setDone(null); };
  const text = mark.kind === 'caption' ? `${mark.top}${mark.bottom}`.toLocaleUpperCase() : mark.text;

  // Make sure the font has the glyphs for the text, then redraw.
  useEffect(() => {
    let live = true;
    loadFont(mark.font, text).then(() => live && setFontReady((n) => n + 1), () => live && setError(t('fontFailed')));
    return () => { live = false; };
  }, [mark.font, text]);

  // A small copy of the first photo for the preview.
  useEffect(() => {
    const it = items[0];
    first.current?.close(); first.current = null;
    if (!it) return;
    let live = true;
    createImageBitmap(it.file, { imageOrientation: 'from-image' }).then(async (b) => {
      const k = Math.min(1, PREVIEW / Math.max(b.width, b.height));
      const small = await createImageBitmap(b, { resizeWidth: Math.max(1, Math.round(b.width * k)), resizeHeight: Math.max(1, Math.round(b.height * k)), resizeQuality: 'high' });
      b.close();
      if (live) { first.current = small; setFirstReady((n) => n + 1); } else small.close();
    }, () => live && setError(ti('unreadableNamed', { name: it.file.name })));
    return () => { live = false; };
  }, [items[0]?.file]);

  useEffect(() => {
    const c = preview.current, b = first.current;
    if (!c || !b) return;
    c.width = b.width; c.height = b.height;
    const ctx = c.getContext('2d')!;
    ctx.drawImage(b, 0, 0);
    drawMark(ctx, b.width, b.height, mark, logo?.bmp ?? null);
  }, [mark, logo, firstReady, fontReady]);

  const add = (files: File[]) => {
    setError(''); setDone(null);
    const imgs = files.filter((f) => f.type.startsWith('image/') || /\.(avif|heic|bmp|gif)$/i.test(f.name));
    if (!imgs.length) { setError(ti('noImages')); return; }
    setItems((cur) => [...cur, ...imgs.map((file) => { const thumb = URL.createObjectURL(file); urls.current.push(thumb); return { file, thumb }; })]);
  };

  const pickLogo = async (files: File[]) => {
    const f = files[0];
    if (!f) return;
    try {
      const bmp = await createImageBitmap(f);
      logo?.bmp.close();
      setLogo({ bmp, name: f.name }); setDone(null);
    } catch { setError(t('logoUnreadable', { name: f.name })); }
  };

  const run = async () => {
    setError(''); setDone(null);
    const t0 = performance.now();
    try {
      await loadFont(mark.font, text);
      const names = uniqueNames(items.map((it) => outName(it.file.name, keepNames ? '' : t('suffix'), EXT[outType(it.file.type)])));
      if (items.length === 1) {
        setBusy(t('working'));
        const r = await process(items[0].file, mark, logo?.bmp ?? null);
        downloadBlob(r.blob, names[0]);
        setDone([{ name: names[0], size: r.blob.size, scaled: r.scaled }]);
        return;
      }
      // Stream finished photos into a ZIP (stored, since JPEG/PNG/WebP are already compressed).
      const { Zip, ZipPassThrough } = await import('fflate');
      const parts: BlobPart[] = [];
      let finish!: () => void, fail!: (e: Error) => void;
      const ended = new Promise<void>((res, rej) => { finish = res; fail = rej; });
      const zip = new Zip((err, chunk, final) => { if (err) fail(err); else { parts.push(chunk as BlobPart); if (final) finish(); } });
      const out: Done[] = new Array(items.length);
      const ready = new Map<number, Uint8Array>();
      let next = 0, count = 0, added = 0;
      const worker = async () => {
        while (next < items.length) {
          const i = next++;
          const r = await process(items[i].file, mark, logo?.bmp ?? null);
          ready.set(i, new Uint8Array(await r.blob.arrayBuffer()));
          out[i] = { name: names[i], size: r.blob.size, scaled: r.scaled };
          // Add to the ZIP in the order the photos were dropped: a photo that finishes early waits.
          while (ready.has(added)) {
            const entry = new ZipPassThrough(names[added]);
            zip.add(entry);
            entry.push(ready.get(added)!, true);
            ready.delete(added++);
          }
          setBusy(t('workingOn', { i: ++count, total: items.length }));
        }
      };
      setBusy(t('workingOn', { i: 0, total: items.length }));
      await Promise.all([worker(), worker()]);
      zip.end();
      await ended;
      downloadBlob(new Blob(parts, { type: 'application/zip' }), t('zipFile'));
      setDone(out);
      console.info(`watermarked ${items.length} images in ${Math.round(performance.now() - t0)} ms`);
    } catch (e) {
      setError(ti('failed', { message: (e as Error).message }));
    } finally { setBusy(''); }
  };

  const scaled = done?.filter((d) => d.scaled).length ?? 0;
  const total = done?.reduce((s, d) => s + d.size, 0) ?? 0;

  return (
    <Stack>
      <Dropzone sample="photo" accept="image/*" onFiles={add}>{items.length > 1 ? t.rich('dropMore', MARKS, { n: items.length }) : items.length ? t.rich('dropMoreOne', MARKS, { name: items[0].file.name }) : t.rich('drop', MARKS)}</Dropzone>
      {error && <ErrorText>{error}</ErrorText>}
      <Panel className="stack">
        <Segmented<Mark['kind']> label={t('kind')} value={mark.kind} onChange={(v) => { setMark((m) => ({ ...m, kind: v, opacity: v === 'caption' ? 100 : m.opacity === 100 && m.kind === 'caption' ? DEFAULT_MARK.opacity : m.opacity })); setDone(null); }} options={[{ value: 'text', label: t('text') }, { value: 'logo', label: t('logo') }, { value: 'caption', label: t('captions') }]} />
        {mark.kind === 'text' && (
          <Field label={t('text')} htmlFor="wm-text" hint={t('newLine')}>
            <textarea id="wm-text" className="wm-text" rows={2} value={mark.text} onChange={(e) => set('text', e.target.value)} />
          </Field>
        )}
        {mark.kind === 'caption' && (
          <Row>
            <Field label={t('topText')} htmlFor="wm-top"><input id="wm-top" value={mark.top} onChange={(e) => set('top', e.target.value)} /></Field>
            <Field label={t('bottomText')} htmlFor="wm-bottom"><input id="wm-bottom" value={mark.bottom} onChange={(e) => set('bottom', e.target.value)} /></Field>
          </Row>
        )}
        {mark.kind === 'logo' && (
          <Dropzone accept="image/*" multiple={false} onFiles={pickLogo}>{logo ? t.rich('dropLogoAnother', MARKS, { name: logo.name }) : t.rich('dropLogo', MARKS)}</Dropzone>
        )}
        <Row>
          {mark.kind !== 'logo' && (
            <Field label={t('font')} htmlFor="wm-font">
              <select id="wm-font" value={mark.font} onChange={(e) => set('font', e.target.value as FontId)}>
                {FONTS.map((f) => <option key={f} value={f}>{fontName(f)}</option>)}
              </select>
            </Field>
          )}
          {mark.kind !== 'logo' && <ColorInput label={t('color')} value={mark.color} onValue={(v) => set('color', v)} />}
          {mark.kind !== 'caption' && <Checkbox label={t('shadow')} checked={mark.shadow} onChange={(e) => set('shadow', e.target.checked)} />}
        </Row>
        <Row>
          <Slider id="wm-size" label={t('size')} value={mark.size} unit="%" min={1} max={mark.kind === 'logo' ? 30 : 20} step={0.5} onValue={(v) => set('size', v)} />
          <Slider id="wm-opacity" label={t('opacity')} value={mark.opacity} unit="%" min={5} max={100} step={5} onValue={(v) => set('opacity', v)} />
          {mark.kind !== 'caption' && <Slider id="wm-rotation" label={t('rotation')} value={mark.rotation} unit="°" min={-90} max={90} step={1} onValue={(v) => set('rotation', v)} />}
        </Row>
        {mark.kind !== 'caption' && (
          <Row align="start">
            <div>
              <label id="wm-place-label">{t('position')}</label>
              <div className="wm-grid" role="radiogroup" aria-labelledby="wm-place-label">
                {GRID.map((g) => (
                  <button key={g} type="button" role="radio" aria-checked={mark.place === g} aria-label={t(g)} className={mark.place === g ? 'on' : ''} onClick={() => set('place', g)}><span /></button>
                ))}
              </div>
            </div>
            <Stack>
              <Checkbox label={t('tiled')} checked={mark.place === 'tile'} onChange={(e) => set('place', e.target.checked ? 'tile' : 'br')} />
              {mark.place === 'tile'
                ? <Slider id="wm-spacing" label={t('spacing')} value={mark.spacing} unit="×" min={0.3} max={4} step={0.1} onValue={(v) => set('spacing', v)} />
                : <Slider id="wm-margin" label={t('margin')} value={mark.margin} unit="%" min={0} max={20} step={0.5} onValue={(v) => set('margin', v)} />}
            </Stack>
          </Row>
        )}
        {mark.kind === 'caption' && <Slider id="wm-margin" label={t('margin')} value={mark.margin} unit="%" min={0} max={15} step={0.5} onValue={(v) => set('margin', v)} />}
        <Note>{t('relative')}</Note>
      </Panel>
      {items.length > 0 && (
        <Panel className="stack">
          <figure className="wm-figure">
            <canvas ref={preview} className="wm-preview" data-testid="wm-preview" role="img" aria-label={t('preview', { name: items[0].file.name })} />
            {items.length > 1 && <figcaption className="muted small">{t('previewFirst', { n: items.length })}</figcaption>}
          </figure>
          <Checkbox label={t('keepNames', { suffix: t('suffix') })} checked={keepNames} onChange={(e) => { setKeepNames(e.target.checked); setDone(null); }} />
          <Row>
            <Button variant="primary" disabled={!!busy || (mark.kind === 'logo' && !logo)} onClick={run}>
              <Icon name="download" size={15} />{busy || (items.length === 1 ? t('downloadPhoto') : t('downloadAll', { n: items.length }))}
            </Button>
            <Button variant="ghost" disabled={!!busy} onClick={() => { setItems([]); setDone(null); }}>{tu('clear')}</Button>
          </Row>
          {busy && <p className="muted small" role="status">{busy}</p>}
          {done && (
            <p className="ok" role="status" data-testid="wm-done">
              {done.length === 1 ? t('saved', { file: done[0].name, size: formatBytes(total) }) : t('savedZip', { n: done.length, file: t('zipFile'), size: formatBytes(total) })}
              {scaled > 0 && ` ${done.length === 1 ? t('scaledIt') : t('scaled', { n: scaled })}`}
            </p>
          )}
          {items.length > 1 && (
            <ul className="wm-thumbs" aria-label={t('batch')}>
              {items.map((it, i) => (
                <li key={i}><img src={it.thumb} alt="" /><span className="small break">{it.file.name}</span>
                  <button type="button" className="wm-x" aria-label={tu('removeItem', { item: it.file.name })} disabled={!!busy} onClick={() => { setItems(items.filter((x) => x !== it)); setDone(null); }}>✕</button></li>
              ))}
            </ul>
          )}
        </Panel>
      )}
    </Stack>
  );
}
