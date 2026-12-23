// Image Splitter (TOOL-128): cut one image into a grid (carousel posts, print tiles), equal slices
// or sprite-sheet frames, with a live preview of the cuts; or join several images into one strip.
// Tiles are copied from the decoded image without scaling, so PNG tiles are pixel-exact.
import { useEffect, useMemo, useRef, useState } from 'react';
import Icon from '../../components/Icon';
import { downloadBlob, Dropzone, formatBytes, MARKS, Segmented, tu } from '../../components/ui';
import { Button, Checkbox, Chip, Chips, ColorInput, ErrorText, Field, Fixed, Note, Panel, Row, Stack } from '../../components/ds';
import { zipFiles } from '../../lib/pdf';
import { grid, isEmpty, joinLayout, MAX_CANVAS, spriteFrames, tileName, type Direction, type Fit, type Naming, type Sprite, type Tile } from '../../lib/split';
import { messages } from '../../i18n';
import en from '../../i18n/en/image-splitter';
import imageEn from '../../i18n/en/image';

const t = messages('image-splitter', en);
const ti = messages('image', imageEn);

type Mode = 'split' | 'join';
type Kind = 'grid' | 'sprite';
type Fmt = 'image/png' | 'image/jpeg' | 'image/webp';
const EXT: Record<Fmt, string> = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' };
const PRESETS: { rows: number; cols: number; use?: 'carousel' | 'slices' }[] = [
  { rows: 2, cols: 2 }, { rows: 3, cols: 3 }, { rows: 1, cols: 3, use: 'carousel' }, { rows: 1, cols: 2 }, { rows: 3, cols: 1, use: 'slices' }, { rows: 2, cols: 3 },
];

interface Pic { file: File; bmp: ImageBitmap; url: string }

async function open(file: File): Promise<Pic> {
  const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
  return { file, bmp, url: URL.createObjectURL(file) };
}

function num(v: string, min: number, max: number) {
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : min;
}

async function encode(c: OffscreenCanvas, type: Fmt) {
  return c.convertToBlob({ type, quality: 0.92 });
}

function sizeRange(tiles: Tile[]) {
  const ws = tiles.map((x) => x.w), hs = tiles.map((x) => x.h);
  const r = (a: number[]) => (Math.min(...a) === Math.max(...a) ? `${a[0]}` : `${Math.min(...a)}–${Math.max(...a)}`);
  return `${r(ws)} × ${r(hs)} px`;
}

export default function ImageSplitter() {
  const [mode, setMode] = useState<Mode>('split');
  return (
    <Stack>
      <Segmented<Mode> label={t('mode')} value={mode} onChange={setMode} options={[{ value: 'split', label: t('split') }, { value: 'join', label: t('join') }]} />
      {mode === 'split' ? <Split /> : <Join />}
    </Stack>
  );
}

function Split() {
  const [pic, setPic] = useState<Pic | null>(null);
  const [kind, setKind] = useState<Kind>('grid');
  const [rows, setRows] = useState(3);
  const [cols, setCols] = useState(3);
  const [gutter, setGutter] = useState(0);
  const [sprite, setSprite] = useState<Sprite>({ frameW: 64, frameH: 64, offsetX: 0, offsetY: 0, spacingX: 0, spacingY: 0, skipEmpty: true });
  const [fmt, setFmt] = useState<Fmt>('image/png');
  const [naming, setNaming] = useState<Naming>('number');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState('');
  const [error, setError] = useState('');
  useEffect(() => () => { if (pic) { URL.revokeObjectURL(pic.url); pic.bmp.close(); } }, [pic]);

  const load = async (files: File[]) => {
    setError(''); setDone('');
    try { setPic(await open(files[0])); } catch { setError(ti('unreadable')); }
  };

  const W = pic?.bmp.width ?? 0, H = pic?.bmp.height ?? 0;
  const tiles = useMemo(() => (!pic ? [] : kind === 'grid' ? grid(W, H, rows, cols, gutter) : spriteFrames(W, H, sprite)), [pic, kind, rows, cols, gutter, sprite, W, H]);
  const setS = (k: keyof Sprite, v: number | boolean) => { setSprite((s) => ({ ...s, [k]: v })); setDone(''); };
  const tooBigGutter = kind === 'grid' && pic && tiles.length === 0;

  const run = async () => {
    if (!pic || !tiles.length) return;
    setBusy(true); setError(''); setDone('');
    try {
      const out: { name: string; data: Uint8Array }[] = [];
      let skipped = 0;
      const rowsN = Math.max(...tiles.map((x) => x.row)) + 1, colsN = Math.max(...tiles.map((x) => x.col)) + 1;
      let n = 0;
      for (const tile of tiles) {
        const c = new OffscreenCanvas(tile.w, tile.h);
        const ctx = c.getContext('2d', { willReadFrequently: kind === 'sprite' && sprite.skipEmpty })!;
        if (fmt === 'image/jpeg') { ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, tile.w, tile.h); }
        ctx.drawImage(pic.bmp, tile.x, tile.y, tile.w, tile.h, 0, 0, tile.w, tile.h);
        if (kind === 'sprite' && sprite.skipEmpty && isEmpty(ctx.getImageData(0, 0, tile.w, tile.h).data)) { skipped++; continue; }
        const blob = await encode(c, fmt);
        out.push({ name: tileName(pic.file.name, { ...tile, index: n++ }, tiles.length, rowsN, colsN, naming, EXT[fmt]), data: new Uint8Array(await blob.arrayBuffer()) });
      }
      if (!out.length) { setError(t('allEmpty')); return; }
      const zip = await zipFiles(out);
      const stem = pic.file.name.replace(/\.[^.]+$/, '') || 'image';
      downloadBlob(zip, kind === 'grid' ? t('tilesFile', { name: stem, grid: `${rows}x${cols}` }) : t('framesFile', { name: stem }));
      setDone(t(kind === 'grid' ? 'savedTiles' : 'savedFrames', { n: out.length, size: formatBytes(zip.size) }) + (skipped ? ` ${t('leftOut', { n: skipped })}` : ''));
    } catch (e) { setError(ti('failed', { message: (e as Error).message })); } finally { setBusy(false); }
  };

  return (
    <>
      <Dropzone sample="photo" accept="image/*" multiple={false} onFiles={load}>{pic ? t.rich('dropAnother', MARKS, { name: pic.file.name, size: `${W} × ${H}` }) : t.rich('drop', MARKS)}</Dropzone>
      {error && <ErrorText>{error}</ErrorText>}
      <Panel className="stack">
        <Segmented<Kind> label={t('splitInto')} value={kind} onChange={(v) => { setKind(v); setDone(''); }} options={[{ value: 'grid', label: t('grid') }, { value: 'sprite', label: t('sprite') }]} />
        {kind === 'grid' ? (
          <>
            <div role="group" aria-label={t('commonGrids')}>
              <Chips>
                {PRESETS.map((p) => (
                  <Chip key={`${p.rows}x${p.cols}`} className={rows === p.rows && cols === p.cols ? 'on' : undefined} aria-pressed={rows === p.rows && cols === p.cols} onClick={() => { setRows(p.rows); setCols(p.cols); setDone(''); }}>{p.use ? t(p.use, { grid: `${p.rows} × ${p.cols}` }) : `${p.rows} × ${p.cols}`}</Chip>
                ))}
              </Chips>
            </div>
            <Row>
              <Fixed width={110}><Field label={t('rows')} htmlFor="sp-rows"><input id="sp-rows" type="number" min={1} max={20} value={rows} onChange={(e) => { setRows(num(e.target.value, 1, 20)); setDone(''); }} /></Field></Fixed>
              <Fixed width={110}><Field label={t('columns')} htmlFor="sp-cols"><input id="sp-cols" type="number" min={1} max={20} value={cols} onChange={(e) => { setCols(num(e.target.value, 1, 20)); setDone(''); }} /></Field></Fixed>
              <Fixed width={170}><Field label={t('gutter')} htmlFor="sp-gutter"><input id="sp-gutter" type="number" min={0} max={2000} value={gutter} onChange={(e) => { setGutter(num(e.target.value, 0, 2000)); setDone(''); }} /></Field></Fixed>
            </Row>
            <Note>{t('gutterHelp')}</Note>
          </>
        ) : (
          <>
            <Row>
              {(['frameW', 'frameH', 'offsetX', 'offsetY', 'spacingX', 'spacingY'] as const).map((k) => (
                <Fixed key={k} width={120}><Field label={t(k)} htmlFor={`sp-${k}`}><input id={`sp-${k}`} type="number" min={k.startsWith('frame') ? 1 : 0} max={10000} value={sprite[k]} onChange={(e) => setS(k, num(e.target.value, k.startsWith('frame') ? 1 : 0, 10000))} /></Field></Fixed>
              ))}
            </Row>
            <Checkbox label={t('skipEmpty')} checked={sprite.skipEmpty} onChange={(e) => setS('skipEmpty', e.target.checked)} />
          </>
        )}
        <Row>
          <Fixed><Field label={tu('format')}><Segmented<Fmt> label={tu('format')} value={fmt} onChange={(v) => { setFmt(v); setDone(''); }} options={[{ value: 'image/png', label: t('pngExact') }, { value: 'image/jpeg', label: 'JPEG' }, { value: 'image/webp', label: 'WebP' }]} /></Field></Fixed>
          <Fixed><Field label={t('fileNames')}><Segmented<Naming> label={t('fileNames')} value={naming} onChange={setNaming} options={[{ value: 'number', label: t('byNumber') }, { value: 'rowcol', label: t('byRowCol') }]} /></Field></Fixed>
        </Row>
      </Panel>
      {pic && (
        <Panel className="stack">
          <figure className="sp-figure">
            <div className="sp-stage">
              <img src={pic.url} alt={t('preview', { name: pic.file.name })} className="sp-img" />
              <svg className="sp-cuts" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden="true" data-testid="sp-cuts">
                {kind === 'grid' && gutter > 0 && (
                  <>
                    <mask id="sp-mask"><rect x={0} y={0} width={W} height={H} fill="white" />{tiles.map((c) => <rect key={c.index} x={c.x} y={c.y} width={c.w} height={c.h} fill="black" />)}</mask>
                    <rect x={0} y={0} width={W} height={H} className="sp-gutter" mask="url(#sp-mask)" />
                  </>
                )}
                {tiles.map((c) => <rect key={c.index} x={c.x} y={c.y} width={c.w} height={c.h} className="sp-tile" />)}
                {tiles.length <= 100 && tiles.map((c) => (
                  <text key={`n${c.index}`} x={c.x + c.w / 2} y={c.y + c.h / 2} className="sp-num" fontSize={Math.max(8, Math.min(c.w, c.h) / 4)}>{c.index + 1}</text>
                ))}
              </svg>
            </div>
          </figure>
          {tooBigGutter
            ? <ErrorText>{t('gutterTooWide')}</ErrorText>
            : <p data-testid="sp-summary">{tiles.length ? t(kind === 'grid' ? 'tiles' : 'frames', { n: tiles.length, size: sizeRange(tiles) }) : t('noFrames')}{kind === 'grid' && (W % cols || H % rows) && !gutter ? ` ${t('uneven')}` : ''}</p>}
          <Row>
            <Button variant="primary" disabled={busy || !tiles.length} onClick={run}><Icon name="download" size={15} />{t(busy ? 'cutting' : 'downloadTiles')}</Button>
          </Row>
          {done && <p className="ok" role="status" data-testid="sp-done">{done}</p>}
        </Panel>
      )}
    </>
  );
}

function Join() {
  const [pics, setPics] = useState<Pic[]>([]);
  const [dir, setDir] = useState<Direction>('vertical');
  const [fit, setFit] = useState<Fit>('match');
  const [gap, setGap] = useState(0);
  const [bg, setBg] = useState('#ffffff');
  const [fmt, setFmt] = useState<Fmt>('image/png');
  const [error, setError] = useState('');
  const [done, setDone] = useState('');
  const preview = useRef<HTMLCanvasElement>(null);
  const all = useRef<Pic[]>([]);
  useEffect(() => () => all.current.forEach((p) => { URL.revokeObjectURL(p.url); p.bmp.close(); }), []);

  const add = async (files: File[]) => {
    setError(''); setDone('');
    const next: Pic[] = [];
    for (const f of files) {
      try { const p = await open(f); all.current.push(p); next.push(p); } catch { setError(ti('unreadableNamed', { name: f.name })); }
    }
    setPics((cur) => [...cur, ...next]);
  };

  const layout = useMemo(() => joinLayout(pics.map((p) => ({ w: p.bmp.width, h: p.bmp.height })), dir, fit, gap), [pics, dir, fit, gap]);
  const k = layout.W * layout.H > MAX_CANVAS ? Math.sqrt(MAX_CANVAS / (layout.W * layout.H)) : 1;
  const outW = Math.max(1, Math.floor(layout.W * k)), outH = Math.max(1, Math.floor(layout.H * k));

  const draw = (ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D, s: number, transparent: boolean) => {
    if (!transparent) { ctx.fillStyle = bg; ctx.fillRect(0, 0, layout.W * s, layout.H * s); }
    ctx.imageSmoothingQuality = 'high';
    pics.forEach((p, i) => { const r = layout.rects[i]; ctx.drawImage(p.bmp, r.x * s, r.y * s, r.w * s, r.h * s); });
  };

  useEffect(() => {
    const c = preview.current;
    if (!c || !pics.length) return;
    const s = Math.min(1, 900 / Math.max(layout.W, layout.H));
    c.width = Math.max(1, Math.round(layout.W * s)); c.height = Math.max(1, Math.round(layout.H * s));
    draw(c.getContext('2d')!, s, false);
  }, [pics, layout, bg]);

  const move = (i: number, d: -1 | 1) => { const j = i + d; if (j < 0 || j >= pics.length) return; const n = [...pics]; [n[i], n[j]] = [n[j], n[i]]; setPics(n); setDone(''); };

  const save = async () => {
    setError('');
    try {
      const c = new OffscreenCanvas(outW, outH);
      draw(c.getContext('2d')!, k, false);
      const blob = await encode(c, fmt);
      const file = t(dir === 'vertical' ? 'verticalFile' : 'horizontalFile', { ext: EXT[fmt] });
      downloadBlob(blob, file);
      setDone(t('savedJoined', { file, w: String(outW), h: String(outH), bytes: formatBytes(blob.size) }));
    } catch (e) { setError(ti('failed', { message: (e as Error).message })); }
  };

  return (
    <>
      <Dropzone accept="image/*" onFiles={add}>{pics.length ? t.rich('dropMore', MARKS, { n: pics.length }) : t.rich('dropJoin', MARKS)}</Dropzone>
      {error && <ErrorText>{error}</ErrorText>}
      <Panel className="stack">
        <Row>
          <Fixed><Field label={t('direction')}><Segmented<Direction> label={t('direction')} value={dir} onChange={(v) => { setDir(v); setDone(''); }} options={[{ value: 'vertical', label: t('vertical') }, { value: 'horizontal', label: t('horizontal') }]} /></Field></Fixed>
          <Fixed><Field label={t('sizes')}><Segmented<Fit> label={t('sizes')} value={fit} onChange={(v) => { setFit(v); setDone(''); }} options={[{ value: 'match', label: t(dir === 'vertical' ? 'sameWidth' : 'sameHeight') }, { value: 'keep', label: t('keepSizes') }]} /></Field></Fixed>
          <Fixed width={120}><Field label={t('gap')} htmlFor="jn-gap"><input id="jn-gap" type="number" min={0} max={1000} value={gap} onChange={(e) => { setGap(num(e.target.value, 0, 1000)); setDone(''); }} /></Field></Fixed>
          <ColorInput label={ti('background')} value={bg} onValue={(v) => { setBg(v); setDone(''); }} />
          <Fixed><Field label={tu('format')}><Segmented<Fmt> label={tu('format')} value={fmt} onChange={setFmt} options={[{ value: 'image/png', label: 'PNG' }, { value: 'image/jpeg', label: 'JPEG' }, { value: 'image/webp', label: 'WebP' }]} /></Field></Fixed>
        </Row>
      </Panel>
      {pics.length > 0 && (
        <Panel className="stack">
          <ol className="jn-list" aria-label={t('order')}>
            {pics.map((p, i) => (
              <li key={p.url}>
                <img src={p.url} alt="" />
                <span className="small break">{p.file.name}<br /><span className="muted">{p.bmp.width} × {p.bmp.height}</span></span>
                <span className="jn-btns">
                  <Button variant="ghost" compact disabled={i === 0} onClick={() => move(i, -1)} aria-label={t('moveEarlier', { name: p.file.name })}>↑</Button>
                  <Button variant="ghost" compact disabled={i === pics.length - 1} onClick={() => move(i, 1)} aria-label={t('moveLater', { name: p.file.name })}>↓</Button>
                  <Button variant="ghost" compact onClick={() => { setPics(pics.filter((x) => x !== p)); setDone(''); }} aria-label={tu('removeItem', { item: p.file.name })}>✕</Button>
                </span>
              </li>
            ))}
          </ol>
          <canvas ref={preview} className="jn-preview" role="img" aria-label={t('joinPreview')} />
          {k < 1 && <Note>{t('joinScaled', { full: `${layout.W} × ${layout.H}`, size: `${outW} × ${outH}` })}</Note>}
          <Row>
            <Button variant="primary" onClick={save}><Icon name="download" size={15} />{t('downloadJoined', { w: String(outW), h: String(outH) })}</Button>
          </Row>
          {done && <p className="ok" role="status" data-testid="jn-done">{done}</p>}
        </Panel>
      )}
    </>
  );
}
