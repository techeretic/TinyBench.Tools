// HEIC & RAW Converter (TOOL-129): phone HEIC/HEIF photos and camera RAW files to JPEG, PNG, WebP
// or AVIF, one or a batch, keeping EXIF (optionally without the location). The decoders load on
// first use; see lib/heic-raw.ts.
import { useEffect, useRef, useState } from 'react';
import Icon from '../../components/Icon';
import { downloadBlob, Dropzone, formatBytes, Segmented } from '../../components/ui';
import { Button, Checkbox, ErrorText, Field, Fixed, Note, Panel, Row, Slider, Stack } from '../../components/ds';
import { zipFiles } from '../../lib/pdf';
import { Converter, kindOf, type Options, type OutType, type RawOptions, type Result } from '../../lib/heic-raw';

interface Item { file: File; kind: 'heic' | 'raw' | 'other'; state: 'waiting' | 'working' | 'done' | 'error'; result?: Result; url?: string; error?: string }

const EXIF_NOTE: Record<Result['exif'], string> = {
  kept: 'EXIF kept', 'kept-no-gps': 'EXIF kept, location removed', none: 'No EXIF in the original', unsupported: 'AVIF: EXIF not kept', removed: 'EXIF removed',
};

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
    if (others.length) setError(`${others.map((o) => o.file.name).join(', ')} ${others.length === 1 ? 'isn’t a HEIC or RAW file' : 'aren’t HEIC or RAW files'}. For JPEG, PNG and WebP, use Image Converter.`);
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
    const secs = ((performance.now() - t0) / 1000).toFixed(1);
    if (done.length) {
      setSummary(`Converted ${done.length} of ${list.length} ${list.length === 1 ? 'photo' : 'photos'} in ${secs} s.`);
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
        downloadBlob(await zipFiles(files), 'converted-photos.zip');
      }
    }
    if (done.length < list.length) setError(`${list.length - done.length} ${list.length - done.length === 1 ? 'file' : 'files'} couldn’t be converted: see the list.`);
    setBusy(false);
  };

  const hasRaw = items.some((i) => i.kind === 'raw');
  const scaled = items.filter((i) => i.result?.scaled).length;

  return (
    <Stack>
      <Dropzone accept=".heic,.heif,.hif,image/heic,image/heif,.dng,.cr2,.cr3,.crw,.nef,.nrw,.arw,.srf,.sr2,.raf,.rw2,.rwl,.orf,.pef,.srw,.x3f,.3fr,.fff,.iiq,.mos,.mef,.mrw,.erf,.kdc,.dcr,.raw" onFiles={add}>
        {items.length ? <>{items.length} {items.length === 1 ? 'photo' : 'photos'}: drop more, or <u>browse</u></> : <>Drop HEIC photos from a phone or RAW files from a camera, or <u>browse</u></>}
      </Dropzone>
      {error && <ErrorText>{error}</ErrorText>}
      <Panel className="stack">
        <Row>
          <Fixed><Field label="Convert to"><Segmented<OutType> label="Convert to" value={type} onChange={setType} options={[{ value: 'image/jpeg', label: 'JPEG' }, { value: 'image/png', label: 'PNG' }, { value: 'image/webp', label: 'WebP' }, { value: 'image/avif', label: 'AVIF' }]} /></Field></Fixed>
          {type !== 'image/png' && <Slider id="hr-quality" label="Quality" value={quality} unit="%" min={50} max={100} step={1} onValue={setQuality} />}
        </Row>
        <Row>
          <Checkbox label="Keep EXIF (camera, date, settings)" checked={keepExif} onChange={(e) => setKeepExif(e.target.checked)} />
          <Checkbox label="Remove location" checked={keepExif && dropGps} disabled={!keepExif} onChange={(e) => setDropGps(e.target.checked)} />
        </Row>
        {type === 'image/avif' && keepExif && <Note>AVIF files are saved without EXIF.</Note>}
        {hasRaw && (
          <fieldset className="hr-raw">
            <legend>RAW development</legend>
            <Row>
              <Fixed><Field label="White balance"><Segmented<RawOptions['wb']> label="White balance" value={raw.wb} onChange={(wb) => setRaw({ ...raw, wb })} options={[{ value: 'camera', label: 'As shot' }, { value: 'auto', label: 'Auto' }, { value: 'daylight', label: 'Daylight' }]} /></Field></Fixed>
              <Slider id="hr-ev" label="Exposure" value={raw.ev} unit=" EV" min={-2} max={3} step={0.5} onValue={(ev) => setRaw({ ...raw, ev })} />
              <Checkbox label="Half size (about 4× faster)" checked={raw.half} onChange={(e) => setRaw({ ...raw, half: e.target.checked })} />
            </Row>
          </fieldset>
        )}
        <Note>The HEIC decoder (2 MB) and the RAW decoder (1.5 MB) download the first time a file needs them, then work offline. Both are open-source (LGPL) and run on this device: nothing is uploaded.</Note>
      </Panel>
      {items.length > 0 && (
        <Panel className="stack">
          <ul className="hr-list" aria-label="Photos" data-testid="hr-list">
            {items.map((it, i) => (
              <li key={i} data-state={it.state}>
                {it.url ? <img src={it.url} alt="" /> : <span className="hr-ph" aria-hidden="true"><Icon name="images" size={18} /></span>}
                <span className="small break">
                  <b>{it.file.name}</b> <span className="muted">({it.kind === 'heic' ? 'HEIC' : 'RAW'}, {formatBytes(it.file.size)})</span><br />
                  {it.state === 'waiting' && <span className="muted">Ready</span>}
                  {it.state === 'working' && <span className="muted">Converting…</span>}
                  {it.state === 'error' && <span className="hr-err">{it.error}</span>}
                  {it.result && <span className="muted">{it.result.name}: {it.result.w} × {it.result.h}, {formatBytes(it.result.blob.size)}{it.result.camera ? `, ${it.result.camera}` : ''}. {EXIF_NOTE[it.result.exif]}{it.result.hadGps && it.result.exif === 'kept' ? ' (with location)' : ''}.{it.result.preview ? ' The RAW decoder doesn’t fully support this camera yet, so the camera’s own JPEG inside the file was used; RAW development settings don’t apply to it.' : ''}</span>}
                </span>
                <span>
                  {it.result
                    ? <Button variant="ghost" compact onClick={() => downloadBlob(it.result!.blob, it.result!.name)} aria-label={`Download ${it.result.name}`}><Icon name="download" size={14} /></Button>
                    : <Button variant="ghost" compact disabled={busy} onClick={() => setItems(items.filter((x) => x !== it))} aria-label={`Remove ${it.file.name}`}>✕</Button>}
                </span>
              </li>
            ))}
          </ul>
          <Row>
            <Button variant="primary" disabled={busy} onClick={run}><Icon name="download" size={15} />{busy ? 'Converting…' : items.length === 1 ? 'Convert and download' : `Convert all ${items.length} (ZIP)`}</Button>
            <Button variant="ghost" disabled={busy} onClick={() => { setItems([]); setSummary(''); setError(''); }}>Clear</Button>
          </Row>
          {summary && <p className="ok" role="status" data-testid="hr-summary">{summary}{scaled ? ` ${scaled} ${scaled === 1 ? 'was' : 'were'} scaled down to 16 megapixels, the most this device can draw.` : ''}</p>}
        </Panel>
      )}
    </Stack>
  );
}
