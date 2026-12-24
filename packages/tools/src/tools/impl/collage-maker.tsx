// Collage Maker (TOOL-123): lay out 2–12 photos in a grid, mosaic or film strip. Drag a photo to
// pan it, drop it on another cell to swap, or use the keyboard on a cell: arrows pan, + and −
// zoom, [ and ] swap with the previous or next cell. Exports PNG or JPEG up to 4096 px.
import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent as RPointerEvent } from 'react';
import { Button, Checkbox, ColorInput, Dropzone, ErrorText, Field, IconButton, Note, OkText, Panel, Row, Segmented, Slider, Stack, downloadBlob, formatBytes } from '../../components/ds';
import {
  ASPECTS, VIEW, clamp, drawCollage, frameSize, layoutIcon, layoutName, layoutsFor, panBy, placeCells, type Photo, type View,
} from '../../lib/collage';
import { encodeCanvas, type OutType } from '../../lib/image';
import { fixed } from '../../lib/bytes';
import { MARKS, tu } from '../../components/ui';
import { messages } from '../../i18n';
import en from '../../i18n/en/collage-maker';
import imageEn from '../../i18n/en/image';

const t = messages('collage-maker', en);
const ti = messages('image', imageEn);

const MAX = 12;
const SIZES = [1080, 2048, 4096];

interface Item extends Photo { name: string; image: ImageBitmap }

async function decode(f: File): Promise<Item> {
  let bmp = await createImageBitmap(f, { imageOrientation: 'from-image' });
  // Keep photos at most 4096 px on the long side: the output is never larger, and twelve
  // full-size phone photos would use a lot of memory.
  const long = Math.max(bmp.width, bmp.height);
  if (long > 4096) {
    const k = 4096 / long;
    const small = await createImageBitmap(bmp, { resizeWidth: Math.round(bmp.width * k), resizeHeight: Math.round(bmp.height * k), resizeQuality: 'high' });
    bmp.close();
    bmp = small;
  }
  return { name: f.name, image: bmp, w: bmp.width, h: bmp.height };
}

export default function CollageMaker() {
  const [items, setItems] = useState<Item[]>([]);
  const [order, setOrder] = useState<number[]>([]);
  const [views, setViews] = useState<View[]>([]);
  const [layoutId, setLayoutId] = useState('grid');
  const [aspect, setAspect] = useState<string>('1:1');
  const [size, setSize] = useState(2048);
  const [gap, setGap] = useState(1); // percent of the short side
  const [radius, setRadius] = useState(0);
  const [bg, setBg] = useState('#ffffff');
  const [blurBg, setBlurBg] = useState(false);
  const [format, setFormat] = useState<OutType>('image/jpeg');
  const [sel, setSel] = useState(0);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState('');
  const preview = useRef<HTMLCanvasElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const drag = useRef<{ cell: number; x: number; y: number; start: View; moved: boolean } | null>(null);

  const n = items.length;
  const layouts = useMemo(() => layoutsFor(n), [n]);
  const layout = layouts.find((l) => l.id === layoutId) ?? layouts[0];
  const ratio = ASPECTS.find((a) => a.id === aspect)!.value;
  const aspects = useMemo(() => order.map((i) => (items[i] ? items[i].w / items[i].h : 1)), [order, items]);
  const cells = useMemo(() => (layout && n ? layout.cells(n, aspects, ratio) : []), [layout, n, aspects, ratio]);
  const out = frameSize(ratio, size);
  const style = (W: number, H: number) => ({ gap: (Math.min(W, H) * gap) / 100, radius: (Math.min(W, H) * radius) / 100, background: bg, blurBackground: blurBg });

  useEffect(() => () => items.forEach((i) => i.image.close()), []); // eslint-disable-line react-hooks/exhaustive-deps

  const add = async (files: File[]) => {
    setError(''); setResult('');
    const imgs = files.filter((f) => f.type.startsWith('image/') || /\.(avif|heic|heif|bmp)$/i.test(f.name));
    const room = MAX - items.length;
    if (!imgs.length) { setError(t('chooseImages')); return; }
    const take = imgs.slice(0, room);
    const loaded: Item[] = [];
    for (const f of take) {
      try { loaded.push(await decode(f)); } catch { setError(ti('notAnImageNamed', { name: f.name })); }
    }
    if (imgs.length > room) setError(t('tooMany', { n: imgs.length - room, max: MAX }));
    const next = [...items, ...loaded];
    setItems(next);
    setOrder(next.map((_, i) => i));
    setViews((v) => [...v, ...loaded.map(() => VIEW)]);
  };

  const remove = (k: number) => {
    items[k].image.close();
    const next = items.filter((_, i) => i !== k);
    setItems(next);
    setOrder(next.map((_, i) => i));
    setViews((v) => v.filter((_, i) => i !== k));
    setSel(0); setResult('');
  };

  // Draw the preview (long side 1200 px) whenever anything changes.
  useEffect(() => {
    const c = preview.current;
    if (!c || !n) return;
    const p = frameSize(ratio, 1200);
    c.width = p.w; c.height = p.h;
    drawCollage(c.getContext('2d')!, p.w, p.h, cells, items, order, views, style(p.w, p.h));
  }); // eslint-disable-line react-hooks/exhaustive-deps

  const display = () => {
    const r = stage.current?.getBoundingClientRect();
    return { W: r?.width ?? 1, H: r?.height ?? 1 };
  };
  const shownCells = useMemo(() => placeCells(cells, 1000, 1000 / ratio, (Math.min(1000, 1000 / ratio) * gap) / 100), [cells, ratio, gap]);

  const swap = (a: number, b: number) => {
    if (b < 0 || b >= n || a === b) return;
    setOrder((o) => { const x = [...o]; [x[a], x[b]] = [x[b], x[a]]; return x; });
    setSel(b);
  };
  const setView = (photo: number, f: (v: View) => View) => setViews((vs) => vs.map((v, i) => (i === photo ? f(v) : v)));

  const cellPx = (i: number) => {
    const { W } = display();
    const c = shownCells[i];
    const k = W / 1000;
    return { cw: c.w * k, ch: c.h * k };
  };

  const onKey = (e: KeyboardEvent, i: number) => {
    const photo = order[i];
    const it = items[photo];
    const { cw, ch } = cellPx(i);
    const step = Math.max(cw, ch) * 0.05;
    const pan = (dx: number, dy: number) => setView(photo, (v) => panBy(v, it.w, it.h, cw, ch, dx, dy));
    const k = e.key;
    if (k === 'ArrowLeft') pan(step, 0);
    else if (k === 'ArrowRight') pan(-step, 0);
    else if (k === 'ArrowUp') pan(0, step);
    else if (k === 'ArrowDown') pan(0, -step);
    else if (k === '+' || k === '=') setView(photo, (v) => ({ ...v, zoom: clamp(v.zoom + 0.1, 1, 4) }));
    else if (k === '-' || k === '_') setView(photo, (v) => ({ ...v, zoom: clamp(v.zoom - 0.1, 1, 4) }));
    else if (k === '[') { swap(i, i - 1); requestAnimationFrame(() => focusCell(i - 1)); }
    else if (k === ']') { swap(i, i + 1); requestAnimationFrame(() => focusCell(i + 1)); }
    else return;
    e.preventDefault();
    setResult('');
  };
  const focusCell = (i: number) => stage.current?.querySelector<HTMLButtonElement>(`[data-cell="${i}"]`)?.focus();

  const down = (e: RPointerEvent, i: number) => {
    setSel(i);
    drag.current = { cell: i, x: e.clientX, y: e.clientY, start: views[order[i]], moved: false };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };
  const move = (e: RPointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const dx = e.clientX - d.x, dy = e.clientY - d.y;
    if (Math.hypot(dx, dy) > 3) d.moved = true;
    const photo = order[d.cell], it = items[photo];
    const { cw, ch } = cellPx(d.cell);
    setView(photo, () => panBy(d.start, it.w, it.h, cw, ch, dx, dy));
  };
  const up = (e: RPointerEvent) => {
    const d = drag.current;
    drag.current = null;
    if (!d) return;
    // Dropped on another cell: swap the photos, and undo the pan of the drag.
    const target = document.elementsFromPoint(e.clientX, e.clientY).map((el) => (el as HTMLElement).dataset?.cell).find((v) => v !== undefined);
    if (d.moved && target !== undefined && Number(target) !== d.cell) {
      setView(order[d.cell], () => d.start);
      swap(d.cell, Number(target));
    }
    setResult('');
  };

  const save = async () => {
    if (!n) return;
    setBusy(true); setError('');
    try {
      const t0 = performance.now();
      const c = document.createElement('canvas');
      c.width = out.w; c.height = out.h;
      drawCollage(c.getContext('2d')!, out.w, out.h, cells, items, order, views, style(out.w, out.h));
      const blob = await encodeCanvas(c, format, 0.92);
      c.width = c.height = 0;
      downloadBlob(blob, t('collageFile', { ext: format === 'image/png' ? 'png' : 'jpg' }));
      setResult(t('saved', { w: String(out.w), h: String(out.h), format: format === 'image/png' ? 'PNG' : 'JPEG', size: formatBytes(blob.size), seconds: fixed((performance.now() - t0) / 1000, 1) }));
    } catch (e) { setError(t('failed', { message: (e as Error).message })); }
    setBusy(false);
  };

  const selPhoto = order[sel];
  const selView = views[selPhoto] ?? VIEW;

  return (
    <Stack>
      <Dropzone sample="photos" accept="image/*,.avif,.heic" onFiles={add}>
        {n ? t.rich('dropMore', MARKS, { n, max: MAX }) : t.rich('drop', MARKS, { max: MAX })}
      </Dropzone>
      {error && <ErrorText>{error}</ErrorText>}
      {n === 1 && <Note>{t('oneMore')}</Note>}

      {n >= 2 && (
        <>
          <fieldset className="cm-layouts">
            <legend>{t('layout')}</legend>
            <div role="radiogroup" aria-label={t('layout')} className="cm-layout-list">
              {layouts.map((l) => {
                const on = l.id === layout.id;
                return (
                  <button key={l.id} type="button" role="radio" aria-checked={on} className={`cm-layout${on ? ' on' : ''}`} title={layoutName(l)} aria-label={layoutName(l)}
                    onClick={() => { setLayoutId(l.id); setResult(''); }}>
                    <svg viewBox="0 0 40 40" width="40" height="40" aria-hidden="true" dangerouslySetInnerHTML={{ __html: layoutIcon(l.cells(n, aspects, 1)) }} />
                  </button>
                );
              })}
            </div>
          </fieldset>
          <Row align="end">
            <Segmented label={t('shape')} value={aspect} onChange={(v) => { setAspect(v); setResult(''); }} options={ASPECTS.map((a) => ({ value: a.id, label: t(a.name) }))} />
          </Row>

          <div className="cm-stage" ref={stage} style={{ aspectRatio: `${ratio}` }}>
            <canvas ref={preview} className="cm-canvas" aria-hidden="true" />
            {shownCells.map((c, i) => (
              <button key={i} type="button" data-cell={i} className={`cm-cell${sel === i ? ' on' : ''}`}
                style={{ left: `${c.x / 10}%`, top: `${(c.y / (1000 / ratio)) * 100}%`, width: `${c.w / 10}%`, height: `${(c.h / (1000 / ratio)) * 100}%` }}
                aria-label={t('cell', { i: i + 1, total: n, name: items[order[i]]?.name ?? '' })}
                aria-pressed={sel === i}
                onFocus={() => setSel(i)} onKeyDown={(e) => onKey(e, i)}
                onPointerDown={(e) => down(e, i)} onPointerMove={move} onPointerUp={up} onPointerCancel={() => { drag.current = null; }}
                onWheel={(e) => { if (sel === i) setView(order[i], (v) => ({ ...v, zoom: clamp(v.zoom - e.deltaY / 500, 1, 4) })); }} />
            ))}
          </div>
          <Note className="muted small">{t('howTo')}</Note>

          {items[selPhoto] && (
            <Panel className="stack" aria-label={t('selected')}>
              <Row align="end">
                <Slider id="cm-zoom" label={t('zoom', { i: sel + 1 })} unit="%" min={100} max={400} step={5} value={Math.round(selView.zoom * 100)}
                  onValue={(v) => setView(selPhoto, (x) => ({ ...x, zoom: v / 100 }))} />
                <Button compact onClick={() => swap(sel, sel - 1)} disabled={sel === 0}>{t('swapPrevious')}</Button>
                <Button compact onClick={() => swap(sel, sel + 1)} disabled={sel === n - 1}>{t('swapNext')}</Button>
                <Button compact onClick={() => setView(selPhoto, () => VIEW)}>{tu('reset')}</Button>
              </Row>
            </Panel>
          )}

          <Row align="end">
            <Slider id="cm-gap" label={t('spacing')} unit="%" min={0} max={6} step={0.1} value={gap} onValue={setGap} />
            <Slider id="cm-radius" label={t('radius')} unit="%" min={0} max={10} step={0.5} value={radius} onValue={setRadius} />
            <ColorInput label={ti('background')} value={bg} onValue={setBg} aria-label={t('backgroundColor')} />
            <Checkbox label={t('blur')} checked={blurBg} onChange={(e) => setBlurBg(e.target.checked)} />
          </Row>
          <Row align="end">
            <Field label={t('longSide')} htmlFor="cm-size">
              <select id="cm-size" value={size} onChange={(e) => setSize(Number(e.target.value))}>
                {SIZES.map((s) => <option key={s} value={s}>{s} px</option>)}
              </select>
            </Field>
            <Segmented<OutType> label={tu('format')} value={format} onChange={setFormat} options={[{ value: 'image/jpeg', label: 'JPEG' }, { value: 'image/png', label: 'PNG' }]} />
            <Button variant="primary" icon="download" onClick={save} disabled={busy}>{t('download', { w: String(out.w), h: String(out.h) })}</Button>
          </Row>
          {result && <div data-testid="cm-result"><OkText>{result}</OkText></div>}

          <ul className="cm-photos" aria-label={t('photos')}>
            {items.map((it, k) => (
              <li key={k}><span className="cm-name">{it.name}</span> <span className="muted small">{it.w} × {it.h}</span> <IconButton icon="trash" label={tu('removeItem', { item: it.name })} onClick={() => remove(k)} /></li>
            ))}
          </ul>
        </>
      )}
    </Stack>
  );
}
