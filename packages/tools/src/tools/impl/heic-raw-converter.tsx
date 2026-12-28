// HEIC & RAW Converter (TOOL-129): phone HEIC/HEIF photos and camera RAW files to JPEG, PNG, WebP
// or AVIF, one or a batch, keeping EXIF (optionally without the location). The decoders load on
// first use; see lib/heic-raw.ts.
import { useEffect, useRef, useState } from 'react';
import Icon from '../../components/Icon';
import { downloadBlob, Dropzone, formatBytes, MARKS, Segmented, tu } from '../../components/ui';
import { Button, Checkbox, ErrorText, Field, Fixed, Note, Panel, Row, Slider, Stack } from '../../components/ds';
import { commas, messages } from '../../i18n';
import en from '../../i18n/en/heic-raw-converter';
import { fixed } from '../../lib/bytes';
import { zipFiles } from '../../lib/pdf';
import { Converter, kindOf, type Options, type OutType, type RawOptions, type Result } from '../../lib/heic-raw';

const t = messages('heic-raw-converter', en);

interface Item { file: File; kind: 'heic' | 'raw' | 'other'; state: 'waiting' | 'working' | 'done' | 'error'; result?: Result; url?: string; error?: string }

/** What was made of a photo, in whole sentences. */
function about(r: Result) {
  const values = { name: r.name, w: String(r.w), h: String(r.h), size: formatBytes(r.blob.size) };
  return [
    r.camera ? t('resultCamera', { ...values, camera: r.camera }) : t('result', values),
    t(`exif-${r.exif === 'kept' && r.hadGps ? 'kept-gps' : r.exif}`),
    r.preview ? t('preview') : '',
  ].filter(Boolean).join(' ');
}

export default function HeicRawConverter() {
  const [items, setItems] = useState<Item[]>([]);
  const [type, setType] = useState<OutType>('image/jpeg');
  const [quality, setQuality] = useState(90);
  const [keepExif, setKeepExif] = useState(true);
  const [dropGps, setDropGps] = useState(false);
  const [raw, setRaw] = useState<RawOptions>({ wb: 'camera', ev: 0, half: false });
  const [busy, setBusy] = useState(false);
  const [summary, setSummary] = useState('');
  const [error, setError] = useState('');
  const conv = useRef<Converter | null>(null);
  const urls = useRef<string[]>([]);
  useEffect(() => () => { conv.current?.close(); urls.current.forEach((u) => URL.revokeObjectURL(u)); }, []);

  const add = (files: File[]) => {
    setError(''); setSummary('');
    const next = files.map((file) => ({ file, kind: kindOf(file), state: 'waiting' as const }));
    const others = next.filter((n) => n.kind === 'other');
    if (others.length) setError(t('notOurs', { n: others.length, names: commas(others.map((o) => o.file.name)) }));
    setItems((cur) => [...cur.map((c) => ({ ...c, state: c.state === 'error' ? c.state : ('waiting' as const), result: undefined })), ...next.filter((n) => n.kind !== 'other')]);
  };

  const opts = (): Options => ({ type, quality: quality / 100, keepExif, dropGps: keepExif && dropGps, raw });

  const run = async () => {
    if (!items.length) return;
    setBusy(true); setError(''); setSummary('');
    conv.current ??= new Converter();
    const c = conv.current, o = opts();
    const t0 = performance.now();
    const list: Item[] = items.map((it) => ({ ...it, state: 'waiting', result: undefined, error: undefined }));
    setItems(list);
    const update = (i: number, patch: Partial<Item>) => setItems((cur) => cur.map((x, k) => (k === i ? { ...x, ...patch } : x)));
    // HEIC files run several at once in the decoder pool; RAW files run one at a time.
    const heic = list.map((it, i) => [it, i] as const).filter(([it]) => it.kind === 'heic');
    const raws = list.map((it, i) => [it, i] as const).filter(([it]) => it.kind === 'raw');
    const one = async ([it, i]: readonly [Item, number]) => {
      update(i, { state: 'working' });
      try {
        const result = await c.convert(it.file, o);
        const url = URL.createObjectURL(result.blob);
        urls.current.push(url);
        list[i] = { ...it, state: 'done', result, url };
        update(i, { state: 'done', result, url });
      } catch (e) {
        list[i] = { ...it, state: 'error', error: (e as Error).message };
        update(i, { state: 'error', error: (e as Error).message });
      }
    };
    await Promise.all([
      Promise.all(heic.map(one)),
      (async () => { for (const r of raws) await one(r); })(),
    ]);
    const done = list.filter((x) => x.state === 'done' && x.result);
    const seconds = fixed((performance.now() - t0) / 1000, 1);
    if (done.length) {
      setSummary(t('done', { done: done.length, n: list.length, seconds }));
      if (done.length === 1) downloadBlob(done[0].result!.blob, done[0].result!.name);
      else {
        const names = new Map<string, number>();
        const files = await Promise.all(done.map(async (d) => {
          let name = d.result!.name;
          const n = (names.get(name.toLowerCase()) ?? 0) + 1;
          names.set(name.toLowerCase(), n);
          if (n > 1) name = name.replace(/(\.[^.]+)$/, ` (${n})$1`);
          return { name, data: new Uint8Array(await d.result!.blob.arrayBuffer()) };
        }));
        downloadBlob(await zipFiles(files), t('zipName'));
      }
    }
    if (done.length < list.length) setError(t('failed', { n: list.length - done.length }));
    setBusy(false);
  };

  const hasRaw = items.some((i) => i.kind === 'raw');
  const scaled = items.filter((i) => i.result?.scaled).length;

  return (
    <Stack>
      <Dropzone accept=".heic,.heif,.hif,image/heic,image/heif,.dng,.cr2,.cr3,.crw,.nef,.nrw,.arw,.srf,.sr2,.raf,.rw2,.rwl,.orf,.pef,.srw,.x3f,.3fr,.fff,.iiq,.mos,.mef,.mrw,.erf,.kdc,.dcr,.raw" onFiles={add} sample="heic">
        {items.length ? t.rich('dropMore', MARKS, { n: items.length }) : t.rich('drop', MARKS)}
      </Dropzone>
      {error && <ErrorText>{error}</ErrorText>}
      <Panel className="stack">
        <Row>
          <Fixed><Field label={t('convertTo')}><Segmented<OutType> label={t('convertTo')} value={type} onChange={setType} options={[{ value: 'image/jpeg', label: 'JPEG' }, { value: 'image/png', label: 'PNG' }, { value: 'image/webp', label: 'WebP' }, { value: 'image/avif', label: 'AVIF' }]} /></Field></Fixed>
          {type !== 'image/png' && <Slider id="hr-quality" label={t('quality')} value={quality} unit="%" min={50} max={100} step={1} onValue={setQuality} />}
        </Row>
        <Row>
          <Checkbox label={t('keepExif')} checked={keepExif} onChange={(e) => setKeepExif(e.target.checked)} />
          <Checkbox label={t('dropGps')} checked={keepExif && dropGps} disabled={!keepExif} onChange={(e) => setDropGps(e.target.checked)} />
        </Row>
        {type === 'image/avif' && keepExif && <Note>{t('avifNote')}</Note>}
        {hasRaw && (
          <fieldset className="hr-raw">
            <legend>{t('development')}</legend>
            <Row>
              <Fixed><Field label={t('whiteBalance')}><Segmented<RawOptions['wb']> label={t('whiteBalance')} value={raw.wb} onChange={(wb) => setRaw({ ...raw, wb })} options={[{ value: 'camera', label: t('asShot') }, { value: 'auto', label: t('auto') }, { value: 'daylight', label: t('daylight') }]} /></Field></Fixed>
              <Slider id="hr-ev" label={t('exposure')} value={raw.ev} unit=" EV" min={-2} max={3} step={0.5} onValue={(ev) => setRaw({ ...raw, ev })} />
              <Checkbox label={t('half')} checked={raw.half} onChange={(e) => setRaw({ ...raw, half: e.target.checked })} />
            </Row>
          </fieldset>
        )}
        <Note>{t('decoders')}</Note>
      </Panel>
      {items.length > 0 && (
        <Panel className="stack">
          <ul className="hr-list" aria-label={t('photos')} data-testid="hr-list">
            {items.map((it, i) => (
              <li key={i} data-state={it.state}>
                {it.url ? <img src={it.url} alt="" /> : <span className="hr-ph" aria-hidden="true"><Icon name="images" size={18} /></span>}
                <span className="small break">
                  <b>{it.file.name}</b> <span className="muted">({it.kind === 'heic' ? 'HEIC' : 'RAW'}, {formatBytes(it.file.size)})</span><br />
                  {it.state === 'waiting' && <span className="muted">{t('ready')}</span>}
                  {it.state === 'working' && <span className="muted">{t('converting')}</span>}
                  {it.state === 'error' && <span className="hr-err">{it.error}</span>}
                  {it.result && <span className="muted">{about(it.result)}</span>}
                </span>
                <span>
                  {it.result
                    ? <Button variant="ghost" compact onClick={() => downloadBlob(it.result!.blob, it.result!.name)} aria-label={t('downloadItem', { name: it.result.name })}><Icon name="download" size={14} /></Button>
                    : <Button variant="ghost" compact disabled={busy} onClick={() => setItems(items.filter((x) => x !== it))} aria-label={tu('removeItem', { item: it.file.name })}>✕</Button>}
                </span>
              </li>
            ))}
          </ul>
          <Row>
            <Button variant="primary" disabled={busy} onClick={run}><Icon name="download" size={15} />{busy ? t('converting') : items.length === 1 ? t('convertOne') : t('convertAll', { n: items.length })}</Button>
            <Button variant="ghost" disabled={busy} onClick={() => { setItems([]); setSummary(''); setError(''); }}>{tu('clear')}</Button>
          </Row>
          {summary && <p className="ok" role="status" data-testid="hr-summary">{summary}{scaled ? ` ${t('scaled', { n: scaled })}` : ''}</p>}
        </Panel>
      )}
    </Stack>
  );
}
