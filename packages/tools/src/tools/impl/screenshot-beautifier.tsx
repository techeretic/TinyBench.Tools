import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as RPointerEvent } from 'react';
import { Button, Chip, Chips, ColorInput, Dropzone, ErrorText, Field, Fixed, Note, Panel, Row, Segmented, Stack, downloadBlob, formatBytes } from '../../components/ds';
import { GRADIENTS, SHADOWS, gradientCss } from '../../lib/design-presets';
import { compose, fitScale, layout, type Background, type Frame, type Mark, type Options } from '../../lib/beautify';
import { renameExt } from '../../lib/image';

const MAX_PIXELS = 16_000_000;
const ASPECTS: [string, string, number][] = [['auto', 'Fit', 0], ['1', '1:1', 1], ['0.8', '4:5', 4 / 5], ['1.7778', '16:9', 16 / 9], ['0.5625', '9:16', 9 / 16], ['1.91', 'Link card', 1.91], ['1.3333', '4:3', 4 / 3]];
const TOOLS = [['box', 'Box'], ['arrow', 'Arrow'], ['text', 'Text'], ['cover', 'Solid box'], ['blur', 'Blur'], ['pixelate', 'Pixelate']] as const;
type Tool = (typeof TOOLS)[number][0];
type BgKind = 'gradient' | 'solid' | 'image' | 'none';
const SHADOW_CHOICES = SHADOWS.filter(([, l]) => !l.some((x) => x.inset));

const markLabel = (m: Mark, i: number) => `${{ box: 'Box', arrow: 'Arrow', text: 'Text', cover: 'Solid box', blur: 'Blurred area', pixelate: 'Pixelated area' }[m.type]} ${i + 1}${m.type === 'text' ? `: “${m.text}”` : ''}`;

export default function ScreenshotBeautifier() {
  const [img, setImg] = useState<ImageBitmap | null>(null);
  const [name, setName] = useState('screenshot.png');
  const [density, setDensity] = useState(2);
  const [padding, setPadding] = useState(64);
  const [radius, setRadius] = useState(12);
  const [shadow, setShadow] = useState('Soft lift');
  const [bgKind, setBgKind] = useState<BgKind>('gradient');
  const [gradient, setGradient] = useState(0);
  const [solid, setSolid] = useState('#e8e9f3');
  const [bgImage, setBgImage] = useState<ImageBitmap | null>(null);
  const [bgBlur, setBgBlur] = useState(12);
  const [frame, setFrame] = useState<Frame>('none');
  const [address, setAddress] = useState('');
  const [aspect, setAspect] = useState('auto');
  const [scale, setScale] = useState(2);
  const [marks, setMarks] = useState<Mark[]>([]);
  const [tool, setTool] = useState<Tool>('box');
  const [color, setColor] = useState('#e11d48');
  const [text, setText] = useState('Look here');
  const [watermark, setWatermark] = useState('');
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');

  const preview = useRef<HTMLCanvasElement>(null);
  const shotRect = useRef({ x: 0, y: 0, w: 1, h: 1 });
  const drag = useRef<{ x: number; y: number } | null>(null);
  const [draft, setDraftState] = useState<Mark | null>(null);
  // The latest draft, for pointer-up (which can fire before React re-renders).
  const draftRef = useRef<Mark | null>(null);
  const setDraft = (m: Mark | null) => { draftRef.current = m; setDraftState(m); };

  const load = useCallback(async (f: Blob, fileName?: string) => {
    try {
      const b = await createImageBitmap(f);
      // Most laptop and phone screenshots are high-density (2×); small images are likely 1×.
      setDensity(b.width >= 1200 ? 2 : 1);
      setScale(b.width >= 1200 ? 2 : 1);
      setImg((old) => { old?.close(); return b; });
      setMarks([]);
      setName(fileName ?? 'screenshot.png');
      setError(''); setStatus('');
    } catch { setError('That file couldn’t be opened as an image.'); }
  }, []);

  // Paste a screenshot anywhere on the page.
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const f = [...(e.clipboardData?.files ?? [])].find((x) => x.type.startsWith('image/'));
      if (f) { e.preventDefault(); void load(f, 'screenshot.png'); }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [load]);

  const pasteButton = async () => {
    try {
      for (const item of await navigator.clipboard.read()) {
        const t = item.types.find((x) => x.startsWith('image/'));
        if (t) { await load(await item.getType(t), 'screenshot.png'); return; }
      }
      setError('There’s no image on the clipboard. Take a screenshot first, or drop a file.');
    } catch { setError('This browser didn’t allow reading the clipboard. Press ⌘V or Ctrl+V instead.'); }
  };

  const background: Background = bgKind === 'gradient' ? { kind: 'gradient', gradient: GRADIENTS[gradient] }
    : bgKind === 'solid' ? { kind: 'solid', color: solid }
    : bgKind === 'image' && bgImage ? { kind: 'image', image: bgImage, blur: bgBlur }
    : bgKind === 'image' ? { kind: 'solid', color: solid } : { kind: 'none' };
  const aspectValue = ASPECTS.find(([v]) => v === aspect)?.[2] ?? 0;

  const opts: Options = useMemo(() => ({
    density, padding, radius, background, frame, address, aspect: aspectValue, watermark,
    shadow: SHADOW_CHOICES.find(([n]) => n === shadow)?.[1] ?? [],
    marks: draft ? [...marks, draft] : marks,
  }), [density, padding, radius, bgKind, gradient, solid, bgImage, bgBlur, frame, address, aspectValue, watermark, shadow, marks, draft]); // eslint-disable-line react-hooks/exhaustive-deps

  const lay = img ? layout(img.width, img.height, opts) : null;
  const outScale = lay ? fitScale(lay, scale, MAX_PIXELS) : scale;
  const outW = lay ? Math.max(1, Math.floor(lay.w * outScale + 1e-6)) : 0, outH = lay ? Math.max(1, Math.floor(lay.h * outScale + 1e-6)) : 0;

  // Preview: drawn at 1 pixel per point times the screen's density, capped for speed.
  useEffect(() => {
    if (!img || !preview.current || !lay) return;
    const id = requestAnimationFrame(() => {
      const s = Math.min(Math.max(1, window.devicePixelRatio || 1), Math.sqrt(4_000_000 / (lay.w * lay.h)));
      const r = compose(img, opts, s, preview.current!);
      shotRect.current = r.shot;
    });
    return () => cancelAnimationFrame(id);
  }, [img, opts]); // eslint-disable-line react-hooks/exhaustive-deps

  /** Pointer position in screenshot pixels. */
  const toShot = (e: RPointerEvent) => {
    const c = preview.current!, box = c.getBoundingClientRect();
    const cx = ((e.clientX - box.left) / box.width) * c.width, cy = ((e.clientY - box.top) / box.height) * c.height;
    const r = shotRect.current;
    return { x: Math.round(((cx - r.x) / r.w) * img!.width), y: Math.round(((cy - r.y) / r.h) * img!.height) };
  };
  const down = (e: RPointerEvent) => {
    if (!img) return;
    const p = toShot(e);
    if (tool === 'text') {
      if (text.trim()) setMarks((m) => [...m, { type: 'text', x: p.x, y: p.y, text: text.trim(), color }]);
      return;
    }
    (e.target as Element).setPointerCapture(e.pointerId);
    drag.current = p;
    setDraft({ type: tool, x: p.x, y: p.y, x2: p.x, y2: p.y, color });
  };
  const move = (e: RPointerEvent) => {
    if (!drag.current) return;
    const p = toShot(e);
    setDraft({ type: tool as Exclude<Tool, 'text'>, x: drag.current.x, y: drag.current.y, x2: p.x, y2: p.y, color });
  };
  const up = () => {
    const d = draftRef.current;
    if (d && d.type !== 'text' && Math.hypot(d.x2 - d.x, d.y2 - d.y) > 4) setMarks((m) => [...m, d]);
    drag.current = null; setDraft(null);
  };

  const render = async () => {
    const { canvas } = compose(img!, opts, outScale);
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/png'));
    if (!blob) throw new Error('This browser couldn’t save the image.');
    return blob;
  };
  const save = async () => {
    try {
      const blob = await render();
      const file = renameExt(name, `styled${scale > 1 ? `@${scale}x` : ''}.png`);
      downloadBlob(blob, file);
      setStatus(`Saved ${file}: ${outW} × ${outH}, ${formatBytes(blob.size)}.`);
    } catch (e) { setError((e as Error).message); }
  };
  const copy = async () => {
    try {
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': render() })]);
      setStatus(`Copied a ${outW} × ${outH} image. Paste it anywhere.`);
    } catch { setError('This browser didn’t allow copying images. Use Download instead.'); }
  };

  const pickBg = async (files: FileList | null) => {
    const f = files?.[0];
    if (!f) return;
    try { const b = await createImageBitmap(f); setBgImage((old) => { old?.close(); return b; }); setBgKind('image'); } catch { setError('That background couldn’t be opened as an image.'); }
  };

  return (
    <Stack>
      <Dropzone sample="photo" accept="image/*" multiple={false} onFiles={(f) => f[0] && void load(f[0], f[0].name)}>
        {img ? <>Drop or paste another screenshot to replace this one</> : <>Paste a screenshot (⌘V or Ctrl+V), drop one here, or <u>browse</u></>}
      </Dropzone>
      {!img && <Row><Button onClick={pasteButton} icon="copy">Paste from clipboard</Button></Row>}
      {error && <ErrorText>{error}</ErrorText>}

      {img && lay && (
        <>
          <Row>
            <Button variant="primary" icon="copy" onClick={copy}>Copy image</Button>
            <Button icon="download" onClick={save}>Download PNG</Button>
            <Segmented label="Output size" value={String(scale)} onChange={(v) => setScale(Number(v))} options={[{ value: '1', label: '1×' }, { value: '2', label: '2×' }, { value: '3', label: '3×' }]} />
            <span className="mono small shrink muted" data-testid="sb-size">{outW} × {outH}</span>
          </Row>
          {status && <Note aria-live="polite" data-testid="sb-status">{status}</Note>}
          {outScale < scale && <Note>Scaled down to about 16 megapixels, the most phones can display.</Note>}

          <div className="sb-stage">
            <canvas ref={preview} className="sb-canvas" role="img" aria-label="Styled screenshot preview" data-testid="sb-preview"
              onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} />
          </div>

          <Panel className="stack">
            <Row align="center">
              <Segmented<Tool> label="Draw on the screenshot" value={tool} onChange={setTool} options={TOOLS.map(([value, label]) => ({ value, label }))} />
              <ColorInput label="Color" value={color} onValue={setColor} />
              {tool === 'text' && (
                <Fixed width={220}><Field label="Text to place" htmlFor="sb-text"><input id="sb-text" type="text" value={text} onChange={(e) => setText(e.target.value)} /></Field></Fixed>
              )}
            </Row>
            <Note className="muted small">{tool === 'text' ? 'Click the screenshot to place the text.' : tool === 'cover' ? 'Drag over anything private. Nothing of what is under the box is in the saved image.' : tool === 'blur' || tool === 'pixelate' ? 'Drag over the area. The pixels are changed, so it can’t be undone in the saved image. For passwords, account numbers and the like, use Solid box.' : 'Drag on the screenshot to draw.'}</Note>
            {marks.length > 0 && (
              <Chips>
                {marks.map((m, i) => <Chip key={i} onClick={() => setMarks(marks.filter((_, j) => j !== i))} aria-label={`Remove ${markLabel(m, i)}`}>{markLabel(m, i)} ✕</Chip>)}
              </Chips>
            )}
          </Panel>

          <Panel className="stack">
            <Segmented<BgKind> label="Background" value={bgKind} onChange={setBgKind} options={[{ value: 'gradient', label: 'Gradient' }, { value: 'solid', label: 'Color' }, { value: 'image', label: 'Image' }, { value: 'none', label: 'Transparent' }]} />
            {bgKind === 'gradient' && (
              <div className="sb-swatches" role="radiogroup" aria-label="Gradient">
                {GRADIENTS.map((g, i) => (
                  <button key={g.name} type="button" role="radio" aria-checked={gradient === i} aria-label={g.name} title={g.name} className="sb-swatch" style={{ background: gradientCss(g) }} onClick={() => setGradient(i)} />
                ))}
              </div>
            )}
            {bgKind === 'solid' && <ColorInput label="Background color" value={solid} onValue={setSolid} />}
            {bgKind === 'image' && (
              <Row align="center">
                <label className="btn shrink pe-file">
                  <input type="file" accept="image/*" className="pe-file-input" onChange={(e) => { void pickBg(e.target.files); e.target.value = ''; }} />
                  {bgImage ? 'Change background image…' : 'Choose a background image…'}
                </label>
                <Fixed width={200}>
                  <label htmlFor="sb-bgblur">Background blur: {bgBlur}</label>
                  <input id="sb-bgblur" type="range" min={0} max={40} value={bgBlur} onChange={(e) => setBgBlur(Number(e.target.value))} />
                </Fixed>
              </Row>
            )}
            <div className="sb-grid">
              <div><label htmlFor="sb-pad">Padding: {padding}</label><input id="sb-pad" type="range" min={0} max={200} value={padding} onChange={(e) => setPadding(Number(e.target.value))} /></div>
              <div><label htmlFor="sb-rad">Corner radius: {radius}</label><input id="sb-rad" type="range" min={0} max={40} value={radius} onChange={(e) => setRadius(Number(e.target.value))} /></div>
              <Field label="Shadow" htmlFor="sb-shadow">
                <select id="sb-shadow" value={shadow} onChange={(e) => setShadow(e.target.value)}>
                  <option value="">None</option>
                  {SHADOW_CHOICES.map(([n]) => <option key={n} value={n}>{n}</option>)}
                </select>
              </Field>
              <Field label="Shape" htmlFor="sb-aspect">
                <select id="sb-aspect" value={aspect} onChange={(e) => setAspect(e.target.value)}>
                  {ASPECTS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                </select>
              </Field>
            </div>
            <Row align="center">
              <Segmented<Frame> label="Window frame" value={frame} onChange={setFrame} options={[{ value: 'none', label: 'No frame' }, { value: 'light', label: 'Light window' }, { value: 'dark', label: 'Dark window' }]} />
              {frame !== 'none' && <Fixed width={240}><Field label="Address bar text (optional)" htmlFor="sb-addr"><input id="sb-addr" type="text" value={address} onChange={(e) => setAddress(e.target.value)} placeholder="example.com" /></Field></Fixed>}
            </Row>
            <Row align="center">
              <Fixed width={240}><Field label="Watermark or handle (optional)" htmlFor="sb-wm"><input id="sb-wm" type="text" value={watermark} onChange={(e) => setWatermark(e.target.value)} placeholder="@you" /></Field></Fixed>
              <Segmented label="Screenshot taken on" value={String(density)} onChange={(v) => setDensity(Number(v))} options={[{ value: '1', label: 'Standard screen' }, { value: '2', label: 'High-density screen' }]} />
            </Row>
            <Note className="muted small">At {density}× output the screenshot keeps every pixel exactly.</Note>
          </Panel>
        </>
      )}
    </Stack>
  );
}
