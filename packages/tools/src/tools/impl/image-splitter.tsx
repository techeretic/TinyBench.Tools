// Image Splitter (TOOL-128): cut one image into a grid (carousel posts, print tiles), equal slices
// or sprite-sheet frames, with a live preview of the cuts; or join several images into one strip.
// Tiles are copied from the decoded image without scaling, so PNG tiles are pixel-exact.
import { useEffect, useMemo, useRef, useState } from 'react';
import Icon from '../../components/Icon';
import { downloadBlob, Dropzone, formatBytes, Segmented } from '../../components/ui';
import { Button, Checkbox, Chip, Chips, ColorInput, ErrorText, Field, Fixed, Note, Panel, Row, Stack } from '../../components/ds';
import { zipFiles } from '../../lib/pdf';
import { grid, isEmpty, joinLayout, MAX_CANVAS, spriteFrames, tileName, type Direction, type Fit, type Naming, type Sprite, type Tile } from '../../lib/split';

type Mode = 'split' | 'join';
type Kind = 'grid' | 'sprite';
type Fmt = 'image/png' | 'image/jpeg' | 'image/webp';
const EXT: Record<Fmt, string> = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' };
const PRESETS: { label: string; rows: number; cols: number }[] = [
  { label: '2 × 2', rows: 2, cols: 2 }, { label: '3 × 3', rows: 3, cols: 3 }, { label: '1 × 3 (carousel)', rows: 1, cols: 3 },
  { label: '1 × 2', rows: 1, cols: 2 }, { label: '3 × 1 (slices)', rows: 3, cols: 1 }, { label: '2 × 3', rows: 2, cols: 3 },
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
  const ws = tiles.map((t) => t.w), hs = tiles.map((t) => t.h);
  const r = (a: number[]) => (Math.min(...a) === Math.max(...a) ? `${a[0]}` : `${Math.min(...a)}–${Math.max(...a)}`);
  return `${r(ws)} × ${r(hs)} px`;
}

export default function ImageSplitter() {
  const [mode, setMode] = useState<Mode>('split');
  return (
    <Stack>
      <Segmented<Mode> label="Mode" value={mode} onChange={setMode} options={[{ value: 'split', label: 'Split one image' }, { value: 'join', label: 'Join images' }]} />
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
    try { setPic(await open(files[0])); } catch { setError('Couldn’t read that image. This browser may not support its format.'); }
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
      const rowsN = Math.max(...tiles.map((t) => t.row)) + 1, colsN = Math.max(...tiles.map((t) => t.col)) + 1;
      let n = 0;
      for (const t of tiles) {
        const c = new OffscreenCanvas(t.w, t.h);
        const ctx = c.getContext('2d', { willReadFrequently: kind === 'sprite' && sprite.skipEmpty })!;
        if (fmt === 'image/jpeg') { ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, t.w, t.h); }
        ctx.drawImage(pic.bmp, t.x, t.y, t.w, t.h, 0, 0, t.w, t.h);
        if (kind === 'sprite' && sprite.skipEmpty && isEmpty(ctx.getImageData(0, 0, t.w, t.h).data)) { skipped++; continue; }
        const blob = await encode(c, fmt);
        out.push({ name: tileName(pic.file.name, { ...t, index: n++ }, tiles.length, rowsN, colsN, naming, EXT[fmt]), data: new Uint8Array(await blob.arrayBuffer()) });
      }
      if (!out.length) { setError('Every frame is empty. Check the frame size and offset.'); return; }
      const zip = await zipFiles(out);
      const stem = pic.file.name.replace(/\.[^.]+$/, '') || 'image';
      downloadBlob(zip, `${stem}-${kind === 'grid' ? `${rows}x${cols}` : 'frames'}.zip`);
      setDone(`Saved ${out.length} ${kind === 'grid' ? 'tiles' : 'frames'} in a ZIP (${formatBytes(zip.size)})${skipped ? `, leaving out ${skipped} empty ${skipped === 1 ? 'frame' : 'frames'}` : ''}.`);
    } catch (e) { setError(`Something went wrong: ${(e as Error).message}`); } finally { setBusy(false); }
  };

  return (
    <>
      <Dropzone accept="image/*" multiple={false} onFiles={load}>{pic ? <>{pic.file.name} ({W} × {H}): drop another, or <u>browse</u></> : <>Drop an image to split, or <u>browse</u></>}</Dropzone>
      {error && <ErrorText>{error}</ErrorText>}
      <Panel className="stack">
        <Segmented<Kind> label="Split into" value={kind} onChange={(v) => { setKind(v); setDone(''); }} options={[{ value: 'grid', label: 'Grid' }, { value: 'sprite', label: 'Sprite sheet frames' }]} />
        {kind === 'grid' ? (
          <>
            <div role="group" aria-label="Common grids">
              <Chips>
                {PRESETS.map((p) => (
                  <Chip key={p.label} className={rows === p.rows && cols === p.cols ? 'on' : undefined} aria-pressed={rows === p.rows && cols === p.cols} onClick={() => { setRows(p.rows); setCols(p.cols); setDone(''); }}>{p.label}</Chip>
                ))}
              </Chips>
            </div>
            <Row>
              <Fixed width={110}><Field label="Rows" htmlFor="sp-rows"><input id="sp-rows" type="number" min={1} max={20} value={rows} onChange={(e) => { setRows(num(e.target.value, 1, 20)); setDone(''); }} /></Field></Fixed>
              <Fixed width={110}><Field label="Columns" htmlFor="sp-cols"><input id="sp-cols" type="number" min={1} max={20} value={cols} onChange={(e) => { setCols(num(e.target.value, 1, 20)); setDone(''); }} /></Field></Fixed>
              <Fixed width={170}><Field label="Gutter (px left out)" htmlFor="sp-gutter"><input id="sp-gutter" type="number" min={0} max={2000} value={gutter} onChange={(e) => { setGutter(num(e.target.value, 0, 2000)); setDone(''); }} /></Field></Fixed>
            </Row>
            <Note>A gutter leaves out a strip between tiles: use it when the tiles are shown with gaps between them (a profile grid) or printed with a margin, so the picture still lines up across the gaps.</Note>
          </>
        ) : (
          <>
            <Row>
              {([['frameW', 'Frame width'], ['frameH', 'Frame height'], ['offsetX', 'Offset left'], ['offsetY', 'Offset top'], ['spacingX', 'Spacing across'], ['spacingY', 'Spacing down']] as const).map(([k, label]) => (
                <Fixed key={k} width={120}><Field label={`${label} (px)`} htmlFor={`sp-${k}`}><input id={`sp-${k}`} type="number" min={k.startsWith('frame') ? 1 : 0} max={10000} value={sprite[k]} onChange={(e) => setS(k, num(e.target.value, k.startsWith('frame') ? 1 : 0, 10000))} /></Field></Fixed>
              ))}
            </Row>
            <Checkbox label="Leave out empty (fully transparent) frames" checked={sprite.skipEmpty} onChange={(e) => setS('skipEmpty', e.target.checked)} />
          </>
        )}
        <Row>
          <Fixed><Field label="Format"><Segmented<Fmt> label="Format" value={fmt} onChange={(v) => { setFmt(v); setDone(''); }} options={[{ value: 'image/png', label: 'PNG (exact)' }, { value: 'image/jpeg', label: 'JPEG' }, { value: 'image/webp', label: 'WebP' }]} /></Field></Fixed>
          <Fixed><Field label="File names"><Segmented<Naming> label="File names" value={naming} onChange={setNaming} options={[{ value: 'number', label: 'image-01, 02, …' }, { value: 'rowcol', label: 'image-r1-c1, …' }]} /></Field></Fixed>
        </Row>
      </Panel>
      {pic && (
        <Panel className="stack">
          <figure className="sp-figure">
            <div className="sp-stage">
              <img src={pic.url} alt={`${pic.file.name}, with the cut lines drawn over it`} className="sp-img" />
              <svg className="sp-cuts" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden="true" data-testid="sp-cuts">
                {kind === 'grid' && gutter > 0 && (
                  <>
                    <mask id="sp-mask"><rect x={0} y={0} width={W} height={H} fill="white" />{tiles.map((t) => <rect key={t.index} x={t.x} y={t.y} width={t.w} height={t.h} fill="black" />)}</mask>
                    <rect x={0} y={0} width={W} height={H} className="sp-gutter" mask="url(#sp-mask)" />
                  </>
                )}
                {tiles.map((t) => <rect key={t.index} x={t.x} y={t.y} width={t.w} height={t.h} className="sp-tile" />)}
                {tiles.length <= 100 && tiles.map((t) => (
                  <text key={`n${t.index}`} x={t.x + t.w / 2} y={t.y + t.h / 2} className="sp-num" fontSize={Math.max(8, Math.min(t.w, t.h) / 4)}>{t.index + 1}</text>
                ))}
              </svg>
            </div>
          </figure>
          {tooBigGutter
            ? <ErrorText>The gutter is too wide for this many tiles.</ErrorText>
            : <p data-testid="sp-summary">{tiles.length} {kind === 'grid' ? 'tiles' : 'frames'}{tiles.length ? `, ${sizeRange(tiles)} each` : ''}.{kind === 'grid' && (W % cols || H % rows) && !gutter ? ' The size doesn’t divide evenly, so some tiles are 1 pixel larger; together they still make up the whole image.' : ''}</p>}
          <Row>
            <Button variant="primary" disabled={busy || !tiles.length} onClick={run}><Icon name="download" size={15} />{busy ? 'Cutting…' : 'Download tiles (ZIP)'}</Button>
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
      try { const p = await open(f); all.current.push(p); next.push(p); } catch { setError(`Couldn’t read ${f.name}. This browser may not support its format.`); }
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
      downloadBlob(blob, `joined-${dir}.${EXT[fmt]}`);
      setDone(`Saved joined-${dir}.${EXT[fmt]}, ${outW} × ${outH} px (${formatBytes(blob.size)}).`);
    } catch (e) { setError(`Something went wrong: ${(e as Error).message}`); }
  };

  return (
    <>
      <Dropzone accept="image/*" onFiles={add}>{pics.length ? <>{pics.length} {pics.length === 1 ? 'image' : 'images'}: drop more, or <u>browse</u></> : <>Drop the images to join, or <u>browse</u></>}</Dropzone>
      {error && <ErrorText>{error}</ErrorText>}
      <Panel className="stack">
        <Row>
          <Fixed><Field label="Direction"><Segmented<Direction> label="Direction" value={dir} onChange={(v) => { setDir(v); setDone(''); }} options={[{ value: 'vertical', label: 'Top to bottom' }, { value: 'horizontal', label: 'Left to right' }]} /></Field></Fixed>
          <Fixed><Field label="Sizes"><Segmented<Fit> label="Sizes" value={fit} onChange={(v) => { setFit(v); setDone(''); }} options={[{ value: 'match', label: dir === 'vertical' ? 'Same width' : 'Same height' }, { value: 'keep', label: 'Keep sizes' }]} /></Field></Fixed>
          <Fixed width={120}><Field label="Gap (px)" htmlFor="jn-gap"><input id="jn-gap" type="number" min={0} max={1000} value={gap} onChange={(e) => { setGap(num(e.target.value, 0, 1000)); setDone(''); }} /></Field></Fixed>
          <ColorInput label="Background" value={bg} onValue={(v) => { setBg(v); setDone(''); }} />
          <Fixed><Field label="Format"><Segmented<Fmt> label="Format" value={fmt} onChange={setFmt} options={[{ value: 'image/png', label: 'PNG' }, { value: 'image/jpeg', label: 'JPEG' }, { value: 'image/webp', label: 'WebP' }]} /></Field></Fixed>
        </Row>
      </Panel>
      {pics.length > 0 && (
        <Panel className="stack">
          <ol className="jn-list" aria-label="Images in order">
            {pics.map((p, i) => (
              <li key={p.url}>
                <img src={p.url} alt="" />
                <span className="small break">{p.file.name}<br /><span className="muted">{p.bmp.width} × {p.bmp.height}</span></span>
                <span className="jn-btns">
                  <Button variant="ghost" compact disabled={i === 0} onClick={() => move(i, -1)} aria-label={`Move ${p.file.name} earlier`}>↑</Button>
                  <Button variant="ghost" compact disabled={i === pics.length - 1} onClick={() => move(i, 1)} aria-label={`Move ${p.file.name} later`}>↓</Button>
                  <Button variant="ghost" compact onClick={() => { setPics(pics.filter((x) => x !== p)); setDone(''); }} aria-label={`Remove ${p.file.name}`}>✕</Button>
                </span>
              </li>
            ))}
          </ol>
          <canvas ref={preview} className="jn-preview" role="img" aria-label="Preview of the joined image" />
          {k < 1 && <Note>The joined image would be {layout.W} × {layout.H}, more than phone browsers can draw, so it is saved at {outW} × {outH}.</Note>}
          <Row>
            <Button variant="primary" onClick={save}><Icon name="download" size={15} />Download joined image ({outW} × {outH} px)</Button>
          </Row>
          {done && <p className="ok" role="status" data-testid="jn-done">{done}</p>}
        </Panel>
      )}
    </>
  );
}
