import { useEffect, useMemo, useRef, useState } from 'react';
import Icon from '../../components/Icon';
import ModelPanel from '../../components/ModelPanel';
import { Button, ColorInput, Dropzone, ErrorText, Fixed, Note, Panel, Row, Segmented, Slider, Stack, downloadBlob, formatBytes } from '../../components/ds';
import { MARKS, tu } from '../../components/ui';
import { messages } from '../../i18n';
import en from '../../i18n/en/background-remover';
import imageEn from '../../i18n/en/image';
import modelEn from '../../i18n/en/ai-model';
import { ModelSession, useModel, type ModelState } from '../../lib/ai-runtime';
import { fixed } from '../../lib/bytes';
import { CUTOUT_MODELS, edgeCurve, fitPixels, modelPixels, render, toInput, toMask, type Background, type CutoutModel } from '../../lib/cutout';
import { encodeCanvas, type OutType } from '../../lib/image';
import { zipFiles } from '../../lib/pdf';
import { handOffFiles } from '../../lib/handoff';
import { toolsConfig } from '../../config';

const t = messages('background-remover', en);
const ti = messages('image', imageEn);
const tm = messages('ai-model', modelEn);

type Quality = keyof typeof CUTOUT_MODELS;
type BgKind = Background['kind'];
type Fmt = 'image/png' | 'image/webp' | 'image/jpeg';

interface Item {
  id: number;
  file: File;
  bmp: ImageBitmap;
  thumb: string;
  /** The mask from the model, at the model's size, and which model made it. */
  mask?: Uint8ClampedArray;
  maskSize?: number;
  model?: string;
  ms?: number;
  error?: string;
}

/** Preview size: big enough to judge edges, small enough to redraw while dragging a slider. */
const PREVIEW = 1400;
const EXT: Record<Fmt, string> = { 'image/png': 'png', 'image/webp': 'webp', 'image/jpeg': 'jpg' };
const SEND_TO = [{ slug: 'image-resizer', name: 'toResizer' }, { slug: 'image-compressor', name: 'toCompressor' }] as const;

let nextId = 1;

export default function BackgroundRemover() {
  const quick = useModel(CUTOUT_MODELS.quick.id);
  const fine = useModel(CUTOUT_MODELS.fine.id);
  const [quality, setQuality] = useState<Quality>('quick');
  const chosen = useRef(false);
  // Default to fine edges once it's downloaded; never start a large download by default.
  useEffect(() => { if (!chosen.current && fine.status === 'ready') setQuality('fine'); }, [fine.status]);
  const model: ModelState = quality === 'fine' ? fine : quick;
  const cfg: CutoutModel = CUTOUT_MODELS[quality];

  const [items, setItems] = useState<Item[]>([]);
  const [sel, setSel] = useState(0);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [hardness, setHardness] = useState(30);
  const [shift, setShift] = useState(0);
  const [bgKind, setBgKind] = useState<BgKind>('none');
  const [color, setColor] = useState('#ffffff');
  const [blur, setBlur] = useState(12);
  const [bgImage, setBgImage] = useState<ImageBitmap | null>(null);
  const [fmt, setFmt] = useState<Fmt>('image/png');
  const [compare, setCompare] = useState(100);
  const [preview, setPreview] = useState('');

  const sessions = useRef(new Map<string, ModelSession>());
  useEffect(() => () => { for (const s of sessions.current.values()) s.close(); }, []);
  const urls = useRef<string[]>([]);
  useEffect(() => () => urls.current.forEach((u) => URL.revokeObjectURL(u)), []);

  const bg: Background = useMemo(() => {
    if (bgKind === 'color') return { kind: 'color', color };
    if (bgKind === 'blur') return { kind: 'blur', amount: blur };
    if (bgKind === 'image' && bgImage) return { kind: 'image', image: bgImage };
    return { kind: 'none' };
  }, [bgKind, color, blur, bgImage]);
  const lut = useMemo(() => edgeCurve(hardness / 100, shift / 100), [hardness, shift]);
  const transparent = bg.kind === 'none';
  const outFmt: Fmt = transparent && fmt === 'image/jpeg' ? 'image/png' : fmt;

  const add = async (files: File[]) => {
    setError('');
    const next: Item[] = [];
    for (const file of files.filter((f) => f.type.startsWith('image/') || /\.(avif|heic|bmp|gif|webp)$/i.test(f.name))) {
      try {
        const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
        const thumb = URL.createObjectURL(file);
        urls.current.push(thumb);
        next.push({ id: nextId++, file, bmp, thumb });
      } catch { setError(ti('unreadableNamed', { name: file.name })); }
    }
    if (!next.length) return;
    if (!items.length) setSel(0);
    setItems((cur) => [...cur, ...next]);
  };

  const session = async () => {
    let s = sessions.current.get(cfg.id);
    if (!s) {
      s = await ModelSession.open(model.spec, model.backend!);
      if (model.spec.webgpu === 'required' && s.backend !== 'webgpu') {
        // WebGPU failed to start and the runtime fell back to the processor, where this model doesn't fit.
        s.close();
        throw new Error(t('fineFailed'));
      }
      sessions.current.set(cfg.id, s);
    }
    return s;
  };

  const run = async () => {
    setError('');
    try {
      setBusy(tm('starting'));
      const s = await session();
      const done: Item[] = [];
      for (const [i, it] of items.entries()) {
        if (it.mask && it.model === cfg.id) { done.push(it); continue; }
        setBusy(t('removing', { done: i + 1, total: items.length }));
        const t0 = performance.now();
        try {
          const data = toInput(modelPixels(it.bmp, cfg.size), cfg.size);
          const out = await s.run({ [s.inputs[0]]: { type: 'float32', dims: [1, 3, cfg.size, cfg.size], data } }, [s.outputs[0]]);
          const mask = toMask(out[s.outputs[0]].data as Float32Array, cfg.normalize);
          done.push({ ...it, mask, maskSize: cfg.size, model: cfg.id, ms: Math.round(performance.now() - t0), error: undefined });
        } catch (e) {
          const msg = (e as Error).message;
          done.push({ ...it, error: /bad_alloc|memory/i.test(msg) ? t('noMemory') : msg });
        }
      }
      setItems(done);
    } catch (e) { setError((e as Error).message); }
    setBusy('');
  };

  const current = items[Math.min(sel, items.length - 1)];

  // Redraw the preview whenever the result or a setting changes.
  useEffect(() => {
    if (!current?.mask || !current.maskSize) { setPreview(''); return; }
    const { bmp } = current;
    const k = Math.min(1, PREVIEW / Math.max(bmp.width, bmp.height));
    const c = render(bmp, current.mask, current.maskSize, Math.round(bmp.width * k), Math.round(bmp.height * k), bg, lut);
    let url = '';
    let live = true;
    c.toBlob((b) => { if (!b || !live) return; url = URL.createObjectURL(b); setPreview(url); });
    return () => { live = false; if (url) URL.revokeObjectURL(url); };
  }, [current, bg, lut]);

  const exportItem = async (it: Item) => {
    const { w, h } = fitPixels(it.bmp.width, it.bmp.height);
    const c = render(it.bmp, it.mask!, it.maskSize!, w, h, bg, lut);
    const blob = await encodeCanvas(c, outFmt as OutType, 0.92);
    c.width = c.height = 0;
    return { name: t('resultFile', { name: it.file.name.replace(/\.[^.]+$/, ''), ext: EXT[outFmt] }), blob };
  };

  const ready = items.filter((it) => it.mask);
  const saveOne = async (it: Item) => {
    setBusy(tu('saving'));
    try { const o = await exportItem(it); downloadBlob(o.blob, o.name); } catch (e) { setError((e as Error).message); }
    setBusy('');
  };
  const saveAll = async () => {
    setBusy(tu('saving'));
    try {
      const files = [];
      for (const it of ready) { const o = await exportItem(it); files.push({ name: o.name, data: new Uint8Array(await o.blob.arrayBuffer()) }); }
      downloadBlob(await zipFiles(files), t('zipFile'));
    } catch (e) { setError((e as Error).message); }
    setBusy('');
  };
  const sendTo = async (slug: string) => {
    setBusy(tu('saving'));
    try {
      const outs = [];
      for (const it of ready) { const o = await exportItem(it); outs.push(new File([o.blob], o.name, { type: outFmt })); }
      await handOffFiles(slug, outs);
      location.href = toolsConfig().href({ tool: slug });
    } catch (e) { setError((e as Error).message); setBusy(''); }
  };

  const chooseBgImage = async (files: File[]) => {
    try { setBgImage(await createImageBitmap(files[0], { imageOrientation: 'from-image' })); setBgKind('image'); }
    catch { setError(t('backgroundUnreadable')); }
  };

  const fit = current ? fitPixels(current.bmp.width, current.bmp.height) : null;
  const canRun = model.status === 'ready' && items.length > 0 && !busy;

  return (
    <Stack>
      <Panel className="stack">
        <Segmented<Quality>
          value={quality}
          onChange={(q) => { chosen.current = true; setQuality(q); }}
          options={[{ value: 'quick', label: t('quick') }, { value: 'fine', label: t('fine') }]}
        />
        <Note>{quality === 'quick'
          ? t('quickNote')
          : t('fineNote')}</Note>
        <ModelPanel model={model} />
      </Panel>

      <Dropzone accept="image/*" onFiles={add} sample="portrait">
        {items.length ? t.rich('dropMore', MARKS, { n: items.length }) : t.rich('drop', MARKS)}
      </Dropzone>
      {error && <ErrorText>{error}</ErrorText>}

      {items.length > 0 && (
        <Panel className="stack">
          <ul className="bgr-list" aria-label={ti('photos')}>
            {items.map((it, i) => (
              <li key={it.id}>
                <button type="button" className={'bgr-thumb' + (i === sel ? ' active' : '')} aria-pressed={i === sel} aria-label={ti('show', { name: it.file.name })} onClick={() => setSel(i)}>
                  <img src={it.thumb} alt="" />
                  {it.mask && <span className="bgr-done"><Icon name="check" size={12} /></span>}
                </button>
              </li>
            ))}
          </ul>
          <Row spaced>
            <Button variant="primary" icon="ai" disabled={!canRun} onClick={run}>
              {items.length > 1 ? t('runMany', { n: items.length }) : t('run')}
            </Button>
            <Button variant="ghost" disabled={!!busy} onClick={() => { items.forEach((it) => it.bmp.close()); setItems([]); setSel(0); }}>{tu('clear')}</Button>
          </Row>
          {busy && <Note aria-live="polite" data-testid="bgr-busy">{busy}</Note>}
          {model.status !== 'ready' && <Note>{tm('needed')}</Note>}
        </Panel>
      )}

      {current?.error && <ErrorText>{current.file.name}: {current.error}</ErrorText>}

      {current?.mask && preview && (
        <Panel result className="stack" data-testid="bgr-result">
          <div className="bgr-stage checker">
            <img className="bgr-img" src={preview} alt={t('result', { name: current.file.name })} data-testid="bgr-preview" />
            <img className="bgr-img bgr-before" src={current.thumb} alt="" aria-hidden="true" style={{ clipPath: `inset(0 0 0 ${compare}%)` }} />
          </div>
          <Slider id="bgr-compare" label={t('compare')} shown={t('afterShare', { percent: compare })} min={0} max={100} value={compare} onValue={setCompare} />
          <Row>
            <Fixed width={200}><Slider id="bgr-hard" label={t('hardness')} unit="%" min={0} max={100} value={hardness} onValue={setHardness} /></Fixed>
            <Fixed width={200}><Slider id="bgr-shift" label={t('shift')} min={-100} max={100} step={5} value={shift} onValue={setShift} /></Fixed>
          </Row>
          <div>
            <label>{ti('background')}</label>
            <Segmented<BgKind> value={bgKind} onChange={setBgKind} options={[{ value: 'none', label: t('transparent') }, { value: 'color', label: tu('color') }, { value: 'blur', label: t('blurred') }, { value: 'image', label: t('image') }]} />
          </div>
          {bgKind === 'color' && <ColorInput size="md" label={t('backgroundColor')} value={color} onValue={setColor} />}
          {bgKind === 'blur' && <Fixed width={240}><Slider id="bgr-blur" label={t('blur')} min={2} max={40} value={blur} onValue={setBlur} /></Fixed>}
          {bgKind === 'image' && <Dropzone accept="image/*" multiple={false} onFiles={chooseBgImage}>{bgImage ? t.rich('dropAnotherBackground', MARKS) : t.rich('dropBackground', MARKS)}</Dropzone>}
          <div>
            <label>{tu('format')}</label>
            <Segmented<Fmt> value={outFmt} onChange={setFmt} options={[{ value: 'image/png', label: 'PNG' }, { value: 'image/webp', label: 'WebP' }, ...(transparent ? [] : [{ value: 'image/jpeg' as Fmt, label: 'JPEG' }])]} />
          </div>
          {fit?.scaled && <Note>{t('scaled', { w: String(current.bmp.width), h: String(current.bmp.height), newW: String(fit.w), newH: String(fit.h) })}</Note>}
          <Row spaced>
            <Button variant="primary" icon="download" disabled={!!busy} onClick={() => saveOne(current)}>{tu('downloadAs', { format: EXT[outFmt].toUpperCase() })}</Button>
            {ready.length > 1 && <Button icon="download" disabled={!!busy} onClick={saveAll}>{t('downloadAll', { n: ready.length })}</Button>}
          </Row>
          <Row align="center">
            <Note>{ready.length > 1 ? t('sendMany') : t('sendOne')}</Note>
            {SEND_TO.map((to) => <Button key={to.slug} compact disabled={!!busy} onClick={() => sendTo(to.slug)}>{t(to.name)}</Button>)}
          </Row>
          <Note className="muted small">{current.file.name} · {formatBytes(current.file.size)} · {current.model === CUTOUT_MODELS.fine.id ? t('usedFine') : t('usedQuick')}{current.ms !== undefined && ` · ${fixed(current.ms / 1000, 1)} s`}</Note>
        </Panel>
      )}
    </Stack>
  );
}
