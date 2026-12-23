// Alt Text (TOOL-116): drop images and get alt text for the web, a longer description and
// keyword tags, written by a small vision-language model on the device. Alt text is kept within
// 125 characters (screen readers read it in one go) and can be edited; batches export as CSV or
// JSON, and each image's alt text copies as an <img> tag.
import { useEffect, useRef, useState } from 'react';
import ModelPanel from '../../components/ModelPanel';
import { Button, Checkbox, Chip, Chips, CopyButton, Dropzone, ErrorText, Meter, Note, Panel, Row, Stack, Warning, downloadBlob } from '../../components/ds';
import { useModel } from '../../lib/ai-runtime';
import { assetUrl, toolsConfig } from '../../config';
import { fixed } from '../../lib/bytes';
import { MARKS, tu } from '../../components/ui';
import { messages } from '../../i18n';
import en from '../../i18n/en/alt-text';
import { ALT_LIMIT, SIZE, altText, imgTag, tags as makeTags, toCsv } from '../../lib/caption';
import { errorText } from '../../i18n/error-text';

const t = messages('alt-text', en);

const MODEL = 'describe-image-v1';

interface Item {
  id: number;
  file: File;
  url: string;
  status: 'waiting' | 'working' | 'done' | 'error';
  alt: string;
  description: string;
  tags: string[];
  error?: string;
}

/** The image as the model's 768 × 768 RGBA input (stretched, as the model was trained). */
async function pixelsOf(file: File): Promise<Uint8ClampedArray> {
  // Decoded and scaled in one step, so a large photo never needs a full-size canvas.
  const bmp = await createImageBitmap(file, { resizeWidth: SIZE, resizeHeight: SIZE, resizeQuality: 'high' });
  const c = new OffscreenCanvas(SIZE, SIZE);
  const g = c.getContext('2d')!;
  g.fillStyle = '#fff'; // transparent areas read as white
  g.fillRect(0, 0, SIZE, SIZE);
  g.drawImage(bmp, 0, 0);
  bmp.close();
  return g.getImageData(0, 0, SIZE, SIZE).data;
}

/** The model, in a worker. */
class Describer {
  private worker = new Worker(new URL('../../lib/caption.worker.ts', import.meta.url), { type: 'module' });
  private pending = new Map<number, { resolve: (r: { caption: string; description: string; objects: string[] }) => void; reject: (e: Error) => void }>();
  private opened: Promise<void>;
  constructor() {
    this.opened = new Promise((resolve, reject) => {
      this.worker.onmessage = (e) => {
        const d = e.data;
        if (d.type === 'opened') resolve();
        else if (d.type === 'result') { this.pending.get(d.index)?.resolve(d); this.pending.delete(d.index); }
        else if (d.type === 'error') {
          if (d.index === undefined) reject(new Error(errorText(d.error)));
          else { this.pending.get(d.index)?.reject(new Error(errorText(d.error))); this.pending.delete(d.index); }
        }
      };
      this.worker.onerror = (e) => reject(new Error(e.message || t('notStarted')));
      this.worker.postMessage({ type: 'open', id: MODEL, ortBase: new URL(assetUrl('vendor/ort/'), location.href).href });
    });
  }
  ready() { return this.opened; }
  describe(index: number, pixels: Uint8ClampedArray, describe: boolean, objects: boolean) {
    return new Promise<{ caption: string; description: string; objects: string[] }>((resolve, reject) => {
      this.pending.set(index, { resolve, reject });
      this.worker.postMessage({ type: 'describe', index, pixels, describe, objects }, [pixels.buffer]);
    });
  }
  close() { this.worker.terminate(); }
}

export default function AltText() {
  const model = useModel(MODEL);
  const [items, setItems] = useState<Item[]>([]);
  const [long, setLong] = useState(true);
  const [withTags, setWithTags] = useState(true);
  const [busy, setBusy] = useState(false);
  const [info, setInfo] = useState('');
  const [error, setError] = useState('');
  const worker = useRef<Describer | null>(null);
  const stop = useRef(false);
  const nextId = useRef(1);
  const urls = useRef<string[]>([]);
  useEffect(() => () => { worker.current?.close(); urls.current.forEach((u) => URL.revokeObjectURL(u)); }, []);

  const update = (id: number, patch: Partial<Item>) => setItems((list) => list.map((x) => (x.id === id ? { ...x, ...patch } : x)));

  const add = (files: File[]) => {
    const imgs = files.filter((f) => f.type.startsWith('image/') || /\.(jpe?g|png|webp|gif|bmp|avif)$/i.test(f.name));
    if (imgs.length < files.length) setError(t('skipped')); else setError('');
    const fresh = imgs.map((file) => {
      const url = URL.createObjectURL(file);
      urls.current.push(url);
      return { id: nextId.current++, file, url, status: 'waiting' as const, alt: '', description: '', tags: [] };
    });
    setItems((list) => [...list, ...fresh]);
  };

  const run = async () => {
    const todo = items.filter((x) => x.status === 'waiting' || x.status === 'error');
    if (!todo.length) return;
    setBusy(true); setError(''); setInfo(''); stop.current = false;
    const t0 = performance.now();
    let done = 0;
    try {
      if (!worker.current) {
        worker.current = new Describer();
        setInfo(t('starting'));
        await worker.current.ready();
        setInfo('');
      }
      for (const it of todo) {
        if (stop.current) break;
        update(it.id, { status: 'working', error: undefined });
        try {
          const r = await worker.current.describe(it.id, await pixelsOf(it.file), long, withTags);
          update(it.id, { status: 'done', alt: altText(r.caption), description: r.description, tags: withTags ? makeTags(r.objects, r.caption, r.description) : [] });
          done++;
        } catch (e) {
          update(it.id, { status: 'error', error: t('unreadable', { reason: (e as Error).message }) });
        }
      }
      const s = (performance.now() - t0) / 1000;
      setInfo(t(stop.current ? 'doneStopped' : 'done', { n: done, seconds: fixed(s, 1) }));
    } catch (e) {
      setError((e as Error).message);
      worker.current?.close(); worker.current = null;
      setItems((list) => list.map((x) => (x.status === 'working' ? { ...x, status: 'waiting' } : x)));
    }
    setBusy(false);
  };

  const remove = (id: number) => setItems((list) => list.filter((x) => x.id !== id));
  const waiting = items.filter((x) => x.status === 'waiting' || x.status === 'error').length;
  const finished = items.filter((x) => x.status === 'done');
  const rows = finished.map((x) => ({ file: x.file.name, alt: x.alt, description: x.description, tags: x.tags }));
  const progress = items.length ? items.filter((x) => x.status === 'done' || x.status === 'error').length / items.length : 0;

  return (
    <Stack>
      <Panel className="stack">
        {toolsConfig().language !== 'en' && <Warning data-testid="alt-english">{t.rich('english', MARKS)}</Warning>}
        <ModelPanel model={model} />
        <Row>
          <Checkbox label={t('longer')} checked={long} onChange={(e) => setLong(e.target.checked)} />
          <Checkbox label={t('tags')} checked={withTags} onChange={(e) => setWithTags(e.target.checked)} />
        </Row>
      </Panel>

      <Dropzone accept="image/*" onFiles={add} sample="cabin-photo">
        {t.rich('drop', MARKS)}
      </Dropzone>

      <Row>
        <Button variant="primary" icon="altText" onClick={run} disabled={busy || model.status !== 'ready' || !waiting}>{t('describe', { n: Math.max(1, waiting) })}</Button>
        {busy && <Button onClick={() => { stop.current = true; }}>{tu('stop')}</Button>}
        {finished.length > 0 && !busy && (
          <>
            <Button icon="download" onClick={() => downloadBlob(new Blob([toCsv(rows)], { type: 'text/csv;charset=utf-8' }), 'alt-text.csv')}>CSV</Button>
            <Button icon="download" onClick={() => downloadBlob(new Blob([JSON.stringify(rows, null, 2) + '\n'], { type: 'application/json' }), 'alt-text.json')}>JSON</Button>
          </>
        )}
        {items.length > 0 && !busy && <Button onClick={() => setItems([])}>{tu('clear')}</Button>}
      </Row>
      {busy && items.length > 1 && <Meter value={progress} label={t('progress')} />}
      {error && <ErrorText>{error}</ErrorText>}
      {info && <Note className="muted small" aria-live="polite" data-testid="alt-info">{info}</Note>}

      {items.map((it) => (
        <Panel key={it.id} result={it.status === 'done'} className="alt-item" data-testid="alt-item">
          <img className="alt-thumb" src={it.url} alt={it.alt || ''} />
          <div className="stack">
            <Row>
              <strong className="alt-name">{it.file.name}</strong>
              <span className="muted small">{it.status === 'waiting' ? t('waiting') : it.status === 'working' ? t('working') : ''}</span>
              {!busy && <Button compact icon="trash" aria-label={tu('removeItem', { item: it.file.name })} onClick={() => remove(it.id)} />}
            </Row>
            {it.error && <ErrorText>{it.error}</ErrorText>}
            {it.status === 'done' && (
              <>
                <div>
                  <label htmlFor={`alt-${it.id}`}>{t('altText')} <span className="muted small">({it.alt.length}/{ALT_LIMIT})</span></label>
                  <textarea id={`alt-${it.id}`} rows={2} maxLength={ALT_LIMIT} lang="en" value={it.alt} onChange={(e) => update(it.id, { alt: e.target.value })} />
                </div>
                <Row>
                  <CopyButton className="btn wraps" text={it.alt} label={t('copyAlt')} />
                  <CopyButton className="btn wraps" text={imgTag(it.file.name, it.alt)} label={t('copyImg', { tag: '<img>' })} />
                </Row>
                {it.description && <p className="small" lang="en" data-testid="alt-description">{it.description}</p>}
                {it.tags.length > 0 && (
                  <Chips>
                    {it.tags.map((tag) => <Chip key={tag} aria-label={t('copyTag', { tag })} onClick={() => void navigator.clipboard?.writeText(tag)}><span lang="en">{tag}</span></Chip>)}
                  </Chips>
                )}
              </>
            )}
          </div>
        </Panel>
      ))}
      <Note className="muted small">{t('about')}</Note>
    </Stack>
  );
}
