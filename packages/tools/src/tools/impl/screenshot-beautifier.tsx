import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as RPointerEvent } from 'react';
import { Button, Chip, Chips, ColorInput, Dropzone, ErrorText, Field, Fixed, Note, Panel, Row, Segmented, Stack, downloadBlob, formatBytes } from '../../components/ds';
import { GRADIENTS, SHADOWS, gradientCss, presetName, type PresetName } from '../../lib/design-presets';
import { compose, fitScale, layout, type Background, type Frame, type Mark, type Options } from '../../lib/beautify';
import { MARKS, tu } from '../../components/ui';
import { messages } from '../../i18n';
import en from '../../i18n/en/screenshot-beautifier';
import imageEn from '../../i18n/en/image';

const t = messages('screenshot-beautifier', en);
const ti = messages('image', imageEn);

const MAX_PIXELS = 16_000_000;
/** [saved value, shape, ratio]: the first and "Link card" have names in the message file. */
const ASPECTS: [string, 'fit' | 'linkCard' | `${number}:${number}`, number][] = [['auto', 'fit', 0], ['1', '1:1', 1], ['0.8', '4:5', 4 / 5], ['1.7778', '16:9', 16 / 9], ['0.5625', '9:16', 9 / 16], ['1.91', 'linkCard', 1.91], ['1.3333', '4:3', 4 / 3]];
const TOOLS = ['box', 'arrow', 'text', 'cover', 'blur', 'pixelate'] as const;
type Tool = (typeof TOOLS)[number];
type BgKind = 'gradient' | 'solid' | 'image' | 'none';
const SHADOW_CHOICES = SHADOWS.filter(([, l]) => !l.some((x) => x.inset));

/** The name of a screenshot that was pasted, so has none. */
const pasted = () => `${t('pastedName')}.png`;
const markLabel = (m: Mark, i: number) => (m.type === 'text' ? t('textMark', { i: i + 1, text: m.text }) : t(`${m.type}Mark`, { i: i + 1 }));

export default function ScreenshotBeautifier() {
  const [img, setImg] = useState<ImageBitmap | null>(null);
  const [name, setName] = useState(pasted);
  const [density, setDensity] = useState(2);
  const [padding, setPadding] = useState(64);
  const [radius, setRadius] = useState(12);
  const [shadow, setShadow] = useState<PresetName | ''>('Soft lift');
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
  const [text, setText] = useState(() => t('lookHere'));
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
      setName(fileName ?? pasted());
      setError(''); setStatus('');
    } catch { setError(ti('notAnImage')); }
  }, []);

  // Paste a screenshot anywhere on the page.
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const f = [...(e.clipboardData?.files ?? [])].find((x) => x.type.startsWith('image/'));
      if (f) { e.preventDefault(); void load(f, pasted()); }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [load]);

  const pasteButton = async () => {
    try {
      for (const item of await navigator.clipboard.read()) {
        const type = item.types.find((x) => x.startsWith('image/'));
        if (type) { await load(await item.getType(type), pasted()); return; }
      }
      setError(t('noImage'));
    } catch { setError(t('pasteBlocked')); }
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
    if (!blob) throw new Error(t('saveFailed'));
    return blob;
  };
  const save = async () => {
    try {
      const blob = await render();
      const file = t('styledFile', { name: name.replace(/\.[^.]+$/, ''), scale: scale > 1 ? `@${scale}x` : '' });
      downloadBlob(blob, file);
      setStatus(t('saved', { file, w: String(outW), h: String(outH), size: formatBytes(blob.size) }));
    } catch (e) { setError((e as Error).message); }
  };
  const copy = async () => {
    try {
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': render() })]);
      setStatus(t('copied', { w: String(outW), h: String(outH) }));
    } catch { setError(t('copyBlocked')); }
  };

  const pickBg = async (files: FileList | null) => {
    const f = files?.[0];
    if (!f) return;
    try { const b = await createImageBitmap(f); setBgImage((old) => { old?.close(); return b; }); setBgKind('image'); } catch { setError(t('imageUnreadable')); }
  };

  return (
    <Stack>
      <Dropzone sample="photo" accept="image/*" multiple={false} onFiles={(f) => f[0] && void load(f[0], f[0].name)}>
        {img ? t('dropAnother') : t.rich('drop', MARKS)}
      </Dropzone>
      {!img && <Row><Button onClick={pasteButton} icon="copy">{t('paste')}</Button></Row>}
      {error && <ErrorText>{error}</ErrorText>}

      {img && lay && (
        <>
          <Row>
            <Button variant="primary" icon="copy" onClick={copy}>{t('copy')}</Button>
            <Button icon="download" onClick={save}>{t('download')}</Button>
            <Segmented label={t('outputSize')} value={String(scale)} onChange={(v) => setScale(Number(v))} options={[{ value: '1', label: '1×' }, { value: '2', label: '2×' }, { value: '3', label: '3×' }]} />
            <span className="mono small shrink muted" data-testid="sb-size">{outW} × {outH}</span>
          </Row>
          {status && <Note aria-live="polite" data-testid="sb-status">{status}</Note>}
          {outScale < scale && <Note>{t('scaled')}</Note>}

          <div className="sb-stage">
            <canvas ref={preview} className="sb-canvas" role="img" aria-label={t('preview')} data-testid="sb-preview"
              onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} />
          </div>

          <Panel className="stack">
            <Row align="center">
              <Segmented<Tool> label={t('draw')} value={tool} onChange={setTool} options={TOOLS.map((value) => ({ value, label: t(value) }))} />
              <ColorInput label={tu('color')} value={color} onValue={setColor} />
              {tool === 'text' && (
                <Fixed width={220}><Field label={t('textToPlace')} htmlFor="sb-text"><input id="sb-text" type="text" value={text} onChange={(e) => setText(e.target.value)} /></Field></Fixed>
              )}
            </Row>
            <Note className="muted small">{t(tool === 'text' ? 'placeText' : tool === 'cover' ? 'coverHint' : tool === 'blur' || tool === 'pixelate' ? 'hide' : 'dragToDraw')}</Note>
            {marks.length > 0 && (
              <Chips>
                {marks.map((m, i) => <Chip key={i} onClick={() => setMarks(marks.filter((_, j) => j !== i))} aria-label={tu('removeItem', { item: markLabel(m, i) })}>{markLabel(m, i)} ✕</Chip>)}
              </Chips>
            )}
          </Panel>

          <Panel className="stack">
            <Segmented<BgKind> label={ti('background')} value={bgKind} onChange={setBgKind} options={[{ value: 'gradient', label: t('gradient') }, { value: 'solid', label: tu('color') }, { value: 'image', label: t('image') }, { value: 'none', label: t('none') }]} />
            {bgKind === 'gradient' && (
              <div className="sb-swatches" role="radiogroup" aria-label={t('gradient')}>
                {GRADIENTS.map((g, i) => (
                  <button key={g.name} type="button" role="radio" aria-checked={gradient === i} aria-label={presetName(g.name)} title={presetName(g.name)} className="sb-swatch" style={{ background: gradientCss(g) }} onClick={() => setGradient(i)} />
                ))}
              </div>
            )}
            {bgKind === 'solid' && <ColorInput label={t('backgroundColor')} value={solid} onValue={setSolid} />}
            {bgKind === 'image' && (
              <Row align="center">
                <label className="btn shrink pe-file">
                  <input type="file" accept="image/*" className="pe-file-input" onChange={(e) => { void pickBg(e.target.files); e.target.value = ''; }} />
                  {t(bgImage ? 'changeImage' : 'chooseImage')}
                </label>
                <Fixed width={200}>
                  <label htmlFor="sb-bgblur">{tu('setting', { label: t('backgroundBlur'), value: bgBlur })}</label>
                  <input id="sb-bgblur" type="range" min={0} max={40} value={bgBlur} onChange={(e) => setBgBlur(Number(e.target.value))} />
                </Fixed>
              </Row>
            )}
            <div className="sb-grid">
              <div><label htmlFor="sb-pad">{tu('setting', { label: t('padding'), value: padding })}</label><input id="sb-pad" type="range" min={0} max={200} value={padding} onChange={(e) => setPadding(Number(e.target.value))} /></div>
              <div><label htmlFor="sb-rad">{tu('setting', { label: t('radius'), value: radius })}</label><input id="sb-rad" type="range" min={0} max={40} value={radius} onChange={(e) => setRadius(Number(e.target.value))} /></div>
              <Field label={t('shadow')} htmlFor="sb-shadow">
                <select id="sb-shadow" value={shadow} onChange={(e) => setShadow(e.target.value as PresetName | '')}>
                  <option value="">{t('noShadow')}</option>
                  {SHADOW_CHOICES.map(([n]) => <option key={n} value={n}>{presetName(n)}</option>)}
                </select>
              </Field>
              <Field label={t('shape')} htmlFor="sb-aspect">
                <select id="sb-aspect" value={aspect} onChange={(e) => setAspect(e.target.value)}>
                  {ASPECTS.map(([v, l]) => <option key={v} value={v}>{l === 'fit' || l === 'linkCard' ? t(l) : l}</option>)}
                </select>
              </Field>
            </div>
            <Row align="center">
              <Segmented<Frame> label={t('frame')} value={frame} onChange={setFrame} options={[{ value: 'none', label: t('noFrame') }, { value: 'light', label: t('lightWindow') }, { value: 'dark', label: t('darkWindow') }]} />
              {frame !== 'none' && <Fixed width={240}><Field label={t('address')} htmlFor="sb-addr"><input id="sb-addr" type="text" value={address} onChange={(e) => setAddress(e.target.value)} placeholder="example.com" /* text-ok: an address */ /></Field></Fixed>}
            </Row>
            <Row align="center">
              <Fixed width={240}><Field label={t('watermark')} htmlFor="sb-wm"><input id="sb-wm" type="text" value={watermark} onChange={(e) => setWatermark(e.target.value)} placeholder={t('you')} /></Field></Fixed>
              <Segmented label={t('takenOn')} value={String(density)} onChange={(v) => setDensity(Number(v))} options={[{ value: '1', label: t('standard') }, { value: '2', label: t('highDensity') }]} />
            </Row>
            <Note className="muted small">{t('exact', { density })}</Note>
          </Panel>
        </>
      )}
    </Stack>
  );
}
