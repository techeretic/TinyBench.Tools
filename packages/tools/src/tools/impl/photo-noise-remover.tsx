// Photo Noise Remover (#12): grain and colour speckles out of high-ISO and low-light photos,
// camera RAW included, on the device. AI mode runs a denoising model in overlapping tiles;
// classic mode is a fast filter on the graphics chip. Both make a fully denoised copy, and the
// sliders mix it with the original (lib/photo-denoise.ts), so they update without re-running.
import { useEffect, useRef, useState, type KeyboardEvent, type MouseEvent } from 'react';
import Icon from '../../components/Icon';
import ModelPanel from '../../components/ModelPanel';
import { Button, Checkbox, Dropzone, ErrorText, Field, Meter, Note, Panel, Row, Segmented, Slider, Stack, downloadBlob, formatBytes } from '../../components/ds';
import { ModelSession, useModel } from '../../lib/ai-runtime';
import { zipFiles } from '../../lib/pdf';
import { blend, crop, estimateNoise, mixForIso, outName, shrink, tileCount, toRgba8, type Img16, type Mix } from '../../lib/photo-denoise';
import { classicDenoise, classicOnGpu } from '../../lib/photo-denoise-gl';
import { FORMAT_EXT, Reader, aiDenoise, memoryMessage, save, type OutFormat, type Photo } from '../../lib/photo-denoise-run';

type Mode = 'ai' | 'classic';
interface Item { file: File; state: 'waiting' | 'working' | 'done' | 'error'; blob?: Blob; name?: string; error?: string }
interface Done { photo: Photo; den: Img16; seconds: number; where: string; index: number }
interface Progress { done: number; total: number; started: number; label: string }

const MODEL_ID = 'photo-denoise-v1';
const PREVIEW = 1600, LOUPE = 240;
const ACCEPT = 'image/*,.heic,.heif,.hif,.dng,.cr2,.cr3,.crw,.nef,.nrw,.arw,.srf,.sr2,.raf,.rw2,.rwl,.orf,.pef,.srw,.x3f,.3fr,.fff,.iiq,.mos,.mef,.mrw,.erf,.kdc,.dcr,.raw';

const FORMAT_LABEL: Record<OutFormat, string> = { 'image/jpeg': 'JPEG', 'image/png': 'PNG', 'image/webp': 'WebP', 'image/avif': 'AVIF', png16: 'PNG', tiff16: 'TIFF' };
const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const pct = (v: number) => Math.round(v * 100);

/** Draws a 16-bit picture into a canvas at its own size. */
function paint(c: HTMLCanvasElement | null, img: Img16) {
  if (!c) return;
  if (c.width !== img.w || c.height !== img.h) { c.width = img.w; c.height = img.h; }
  c.getContext('2d')!.putImageData(new ImageData(toRgba8(img), img.w, img.h), 0, 0);
}

export default function PhotoNoiseRemover() {
  const [mode, setMode] = useState<Mode>('ai');
  const model = useModel(MODEL_ID);
  const [items, setItems] = useState<Item[]>([]);
  const [sel, setSel] = useState(0);
  const [mix, setMix] = useState<Mix>(mixForIso(undefined));
  const [auto, setAuto] = useState(true);
  const [format, setFormat] = useState<OutFormat>('image/jpeg');
  const [quality, setQuality] = useState(92);
  const [keepExif, setKeepExif] = useState(true);
  const [dropGps, setDropGps] = useState(false);
  const [busy, setBusy] = useState('');
  const [prog, setProg] = useState<Progress | null>(null);
  const [now, setNow] = useState(0);
  const [error, setError] = useState('');
  const [summary, setSummary] = useState('');
  const [done, setDone] = useState<Done | null>(null);
  const [compare, setCompare] = useState(50);
  const [spot, setSpot] = useState({ x: 0.5, y: 0.5 });
  const stop = useRef(false);
  const reader = useRef<Reader | null>(null);
  const session = useRef<ModelSession | null>(null);
  const small = useRef<{ orig: Img16; den: Img16 } | null>(null);
  const beforeC = useRef<HTMLCanvasElement>(null), afterC = useRef<HTMLCanvasElement>(null);
  const loupeB = useRef<HTMLCanvasElement>(null), loupeA = useRef<HTMLCanvasElement>(null);

  useEffect(() => () => { session.current?.close(); reader.current?.close(); }, []);
  // A clock for the elapsed and remaining time while working.
  useEffect(() => {
    if (!prog) return;
    const t = setInterval(() => setNow(performance.now()), 500);
    return () => clearInterval(t);
  }, [prog]);

  const add = (files: File[]) => {
    setError(''); setSummary('');
    if (!files.length) return;
    setItems((cur) => [...cur, ...files.map((file) => ({ file, state: 'waiting' as const }))]);
  };

  const mixFor = (p: Photo) => (auto ? mixForIso(p.iso) : mix);

  /** Reads one photo and makes its denoised copy. */
  const process = async (file: File, onPart: (done: number, total: number) => void): Promise<{ photo: Photo; den: Img16; where: string }> => {
    reader.current ??= new Reader();
    const photo = await reader.current.read(file);
    if (stop.current) throw new Error('Stopped.');
    if (mode === 'ai') {
      session.current ??= await ModelSession.open(model.spec, model.backend!);
      const s = session.current;
      onPart(0, tileCount(photo.img.w, photo.img.h));
      const ai = await aiDenoise(photo.img, s, onPart, () => stop.current);
      // The model's luminance, with colour cleaned by the colour filter guided by it: colour
      // speckles are blotchy and large, which that filter removes best.
      const den = (await classicDenoise(photo.img, estimateNoise(photo.img), undefined, () => stop.current, ai)).img;
      return { photo, den, where: s.backend === 'webgpu' ? 'the graphics chip (WebGPU)' : 'the processor (WebAssembly)' };
    }
    const r = await classicDenoise(photo.img, estimateNoise(photo.img), onPart, () => stop.current);
    return { photo, den: r.img, where: r.gpu ? 'the graphics chip (WebGL)' : 'the processor' };
  };

  const begin = (label: string) => { stop.current = false; setError(''); setSummary(''); const t = performance.now(); setNow(t); setProg({ done: 0, total: 0, started: t, label }); };
  const part = (label: string) => (d: number, total: number) => setProg((p) => (p ? { ...p, done: d, total, label } : p));

  const run = async () => {
    const it = items[sel];
    if (!it) return;
    setBusy('preview'); setDone(null); small.current = null;
    begin(`Reading ${it.file.name}…`);
    const t0 = performance.now();
    try {
      const r = await process(it.file, part(mode === 'ai' ? 'Removing noise, part' : 'Filtering, part'));
      if (auto) setMix(mixForIso(r.photo.iso));
      small.current = { orig: shrink(r.photo.img, PREVIEW), den: shrink(r.den, PREVIEW) };
      setDone({ ...r, seconds: (performance.now() - t0) / 1000, index: sel });
      setSpot({ x: 0.5, y: 0.5 });
    } catch (e) {
      if ((e as Error).message !== 'Stopped.') setError(memoryMessage(e));
      if (mode === 'ai') { session.current?.close(); session.current = null; }
    }
    setProg(null); setBusy('');
  };

  // Redraw the previews when the result or the sliders change.
  useEffect(() => {
    const s = small.current;
    if (!done || !s) return;
    paint(beforeC.current, s.orig);
    paint(afterC.current, blend(s.orig, s.den, mix));
  }, [done, mix]);
  useEffect(() => {
    if (!done) return;
    const { img } = done.photo, size = Math.min(LOUPE, img.w, img.h);
    const x = Math.round(Math.min(img.w - size, Math.max(0, spot.x * img.w - size / 2)));
    const y = Math.round(Math.min(img.h - size, Math.max(0, spot.y * img.h - size / 2)));
    const o = crop(img, x, y, size, size), d = crop(done.den, x, y, size, size);
    paint(loupeB.current, o);
    paint(loupeA.current, blend(o, d, mix));
  }, [done, mix, spot]);

  const pick = (e: MouseEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    setSpot({ x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height });
  };
  const nudge = (e: KeyboardEvent<HTMLDivElement>) => {
    const step = 0.05, k: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
    const d = k[e.key];
    if (!d) return;
    e.preventDefault();
    setSpot((s) => ({ x: Math.min(1, Math.max(0, s.x + d[0])), y: Math.min(1, Math.max(0, s.y + d[1])) }));
  };

  const opts = () => ({ format, quality: quality / 100, keepExif, dropGps: keepExif && dropGps });

  const saveOne = async () => {
    if (!done) return;
    setBusy('save');
    try {
      const full = blend(done.photo.img, done.den, mix);
      const s = await save(full, done.photo.exif, opts());
      downloadBlob(s.blob, outName(items[done.index]?.file.name ?? 'photo', FORMAT_EXT[format]));
    } catch (e) { setError(memoryMessage(e)); }
    setBusy('');
  };

  const runAll = async () => {
    if (!items.length) return;
    setBusy('all'); setDone(null); small.current = null;
    begin('Starting…');
    const t0 = performance.now();
    const list: Item[] = items.map((it) => ({ ...it, state: 'waiting', blob: undefined, error: undefined }));
    setItems(list);
    const update = (i: number, patch: Partial<Item>) => { list[i] = { ...list[i], ...patch }; setItems([...list]); };
    for (let i = 0; i < list.length; i++) {
      if (stop.current) break;
      update(i, { state: 'working' });
      try {
        const r = await process(list[i].file, part(`Photo ${i + 1} of ${list.length}, part`));
        const s = await save(blend(r.photo.img, r.den, mixFor(r.photo)), r.photo.exif, opts());
        update(i, { state: 'done', blob: s.blob, name: outName(list[i].file.name, FORMAT_EXT[format]) });
      } catch (e) {
        const m = (e as Error).message;
        update(i, m === 'Stopped.' ? { state: 'waiting' } : { state: 'error', error: memoryMessage(e) });
        if (mode === 'ai') { session.current?.close(); session.current = null; }
      }
    }
    const ok = list.filter((x) => x.state === 'done' && x.blob);
    if (ok.length) {
      const names = new Map<string, number>();
      const files = await Promise.all(ok.map(async (d) => {
        let name = d.name!;
        const n = (names.get(name.toLowerCase()) ?? 0) + 1;
        names.set(name.toLowerCase(), n);
        if (n > 1) name = name.replace(/(\.[^.]+)$/, ` (${n})$1`);
        return { name, data: new Uint8Array(await d.blob!.arrayBuffer()) };
      }));
      downloadBlob(await zipFiles(files), 'denoised-photos.zip');
      setSummary(`Removed noise from ${ok.length} of ${list.length} photos in ${clock((performance.now() - t0) / 1000)}.`);
    }
    if (ok.length < list.length && !stop.current) setError(`${list.length - ok.length} ${list.length - ok.length === 1 ? 'photo' : 'photos'} couldn’t be done: see the list.`);
    setProg(null); setBusy('');
  };

  const setOne = (k: keyof Mix) => (v: number) => { setAuto(false); setMix((m) => ({ ...m, [k]: v / 100 })); };
  const ready = mode === 'classic' || model.status === 'ready';
  const elapsed = prog ? Math.max(0, (now - prog.started) / 1000) : 0;
  const left = prog && prog.done > 0 && prog.total > 0 ? (elapsed / prog.done) * (prog.total - prog.done) : null;
  const iso = done?.photo.iso;

  return (
    <Stack>
      <Panel className="stack">
        <Segmented<Mode> label="Method" value={mode} onChange={(m) => { setMode(m); setDone(null); }} options={[{ value: 'ai', label: 'AI (best quality)' }, { value: 'classic', label: 'Classic (fast)' }]} />
        <Note>{mode === 'ai'
          ? 'An AI model trained on real camera noise separates grain from detail. It downloads once, then works offline.'
          : `A fast filter${classicOnGpu() ? ' on the graphics chip' : ''}, with no download. Good for a quick clean-up; AI mode keeps more fine detail.`}</Note>
        {mode === 'ai' && <ModelPanel model={model} />}
      </Panel>

      <Dropzone accept={ACCEPT} onFiles={add}>
        {items.length ? <>{items.length} {items.length === 1 ? 'photo' : 'photos'}: drop more, or <u>browse</u></> : <>Drop camera RAW files or photos (JPEG, PNG, HEIC, WebP), or <u>browse</u></>}
      </Dropzone>
      {error && <ErrorText>{error}</ErrorText>}

      {items.length > 0 && (
        <Panel className="stack">
          <ul className="hr-list" aria-label="Photos" data-testid="pn-list">
            {items.map((it, i) => (
              <li key={i} data-state={it.state}>
                <span className="hr-ph" aria-hidden="true"><Icon name="photoDenoise" size={18} /></span>
                <span className="small break">
                  <b>{it.file.name}</b> <span className="muted">({formatBytes(it.file.size)})</span><br />
                  {it.state === 'working' && <span className="muted">Working…</span>}
                  {it.state === 'error' && <span className="hr-err">{it.error}</span>}
                  {it.state === 'done' && <span className="muted">Done: {it.name}, {formatBytes(it.blob!.size)}</span>}
                  {it.state !== 'working' && items.length > 1 && <Button variant="ghost" compact active={sel === i} aria-pressed={sel === i} disabled={!!busy} onClick={() => { setSel(i); setDone(null); }}>{sel === i ? 'Previewing' : 'Preview this one'}</Button>}
                </span>
                <span>
                  {it.blob
                    ? <Button variant="ghost" compact onClick={() => downloadBlob(it.blob!, it.name!)} aria-label={`Download ${it.name}`}><Icon name="download" size={14} /></Button>
                    : <Button variant="ghost" compact disabled={!!busy} onClick={() => { setItems(items.filter((x) => x !== it)); setSel(0); setDone(null); }} aria-label={`Remove ${it.file.name}`}>✕</Button>}
                </span>
              </li>
            ))}
          </ul>

          <fieldset className="hr-raw">
            <legend>Strength</legend>
            <Row>
              <Slider id="pn-luma" label="Grain (luminance noise)" unit="%" min={0} max={100} value={pct(mix.luma)} onValue={setOne('luma')} />
              <Slider id="pn-color" label="Colour speckles" unit="%" min={0} max={100} value={pct(mix.color)} onValue={setOne('color')} />
              <Slider id="pn-detail" label="Keep detail" unit="%" min={0} max={100} value={pct(mix.detail)} onValue={setOne('detail')} />
            </Row>
            <Checkbox label="Set the strength from each photo’s ISO" checked={auto} onChange={(e) => { setAuto(e.target.checked); if (e.target.checked && done) setMix(mixForIso(done.photo.iso)); }} />
          </fieldset>

          <Note className="small" data-testid="pn-speed">
            <Icon name="info" size={14} /> How long this takes depends entirely on this device: on its graphics chip when the browser can use it, otherwise on its processor.
            A 24-megapixel RAW photo can take under a minute on a fast graphics chip, and many minutes on a phone or an older computer. Progress and the time left are shown as it goes.
          </Note>

          <Row>
            <Button variant="primary" icon="ai" disabled={!!busy || !ready} onClick={run}>Remove noise{items.length > 1 ? ' (preview)' : ''}</Button>
            {items.length > 1 && <Button disabled={!!busy || !ready} onClick={runAll}><Icon name="download" size={15} />All {items.length} photos (ZIP)</Button>}
            {prog && <Button onClick={() => { stop.current = true; }}>Stop</Button>}
            <Button variant="ghost" disabled={!!busy} onClick={() => { setItems([]); setDone(null); setSummary(''); setError(''); }}>Clear</Button>
          </Row>
          {!ready && <Note>Download the model above first, or use Classic.</Note>}
          {prog && (
            <div className="stack" data-testid="pn-progress">
              <Meter value={prog.total ? prog.done / prog.total : 0} label="Noise removal progress" />
              <Note aria-live="polite">
                {prog.total ? `${prog.label} ${Math.min(prog.done + 1, prog.total)} of ${prog.total}` : prog.label}
                {` · ${clock(elapsed)} so far`}{left !== null ? ` · about ${clock(left)} left` : ''}
              </Note>
            </div>
          )}
          {summary && <p className="ok" role="status" data-testid="pn-summary">{summary}</p>}
        </Panel>
      )}

      {done && (
        <Panel result className="stack" data-testid="pn-result">
          <Note className="muted small" data-testid="pn-info">
            {done.photo.img.w} × {done.photo.img.h}{done.photo.kind === 'raw' && !done.photo.preview ? ', 16-bit RAW' : ''}{done.photo.camera ? `, ${done.photo.camera}` : ''}{iso ? `, ISO ${iso}` : ''} · {clock(done.seconds)} on {done.where}
            {done.photo.preview && '. The RAW decoder doesn’t fully support this camera yet, so the camera’s own JPEG inside the file was used.'}
          </Note>
          <div className="up-stage pn-stage" tabIndex={0} role="group" aria-label="Before and after. Click, or use the arrow keys, to choose where the 100% view looks." onClick={pick} onKeyDown={nudge}>
            <div className="up-layers">
              <canvas ref={afterC} className="up-img" data-testid="pn-after" />
              <canvas ref={beforeC} className="up-img up-before" aria-hidden="true" style={{ clipPath: `inset(0 ${100 - compare}% 0 0)` }} />
            </div>
          </div>
          <Slider id="pn-compare" label="Original / cleaned" unit="% original" min={0} max={100} value={compare} onValue={setCompare} />
          <div className="pn-loupe" data-testid="pn-loupe">
            <figure><canvas ref={loupeB} aria-label="Original at 100%" role="img" /><figcaption className="small muted">Original, 100%</figcaption></figure>
            <figure><canvas ref={loupeA} aria-label="Cleaned at 100%" role="img" /><figcaption className="small muted">Cleaned, 100%</figcaption></figure>
          </div>
          <Row>
            <Field label="Save as" className="pn-format"><Segmented<OutFormat> label="Save as" value={format} onChange={setFormat} options={[{ value: 'image/jpeg', label: 'JPEG' }, { value: 'image/png', label: 'PNG' }, { value: 'image/webp', label: 'WebP' }, { value: 'image/avif', label: 'AVIF' }, { value: 'png16', label: 'PNG 16-bit' }, { value: 'tiff16', label: 'TIFF 16-bit' }]} /></Field>
            {(format === 'image/jpeg' || format === 'image/webp' || format === 'image/avif') && <Slider id="pn-quality" label="Quality" unit="%" min={50} max={100} value={quality} onValue={setQuality} />}
          </Row>
          <Row>
            <Checkbox label="Keep EXIF (camera, date, settings)" checked={keepExif} onChange={(e) => setKeepExif(e.target.checked)} />
            <Checkbox label="Remove location" checked={keepExif && dropGps} disabled={!keepExif} onChange={(e) => setDropGps(e.target.checked)} />
          </Row>
          {format === 'image/avif' && keepExif && <Note>AVIF files are saved without EXIF.</Note>}
          {format.endsWith('16') && <Note>16-bit files keep the full tonal range for further editing; they are large{format === 'tiff16' ? ' (TIFF is uncompressed: about 6 bytes per pixel)' : ''}.</Note>}
          <Row>
            <Button variant="primary" icon="download" disabled={!!busy} onClick={saveOne}>{busy === 'save' ? 'Saving…' : `Download ${FORMAT_LABEL[format]}`}</Button>
          </Row>
        </Panel>
      )}
    </Stack>
  );
}
