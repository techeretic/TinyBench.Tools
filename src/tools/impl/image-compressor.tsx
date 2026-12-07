import { useEffect, useState } from 'react';
import { Dropzone, downloadBlob, formatBytes, Segmented } from '../../components/ui';
import { EXT, reencode, renameExt, type OutType } from '../../lib/image';
import { Button, Fixed, Panel, Row, Stack } from '../../components/ds';

interface Item { id: number; file: File; url: string; out?: Blob; outUrl?: string; dims?: string; error?: string; busy: boolean }
let nextId = 1;

export default function ImageCompressor() {
  const [items, setItems] = useState<Item[]>([]);
  const [quality, setQuality] = useState(0.75);
  const [maxDim, setMaxDim] = useState(0);
  const [format, setFormat] = useState<'keep' | OutType>('keep');

  const outType = (f: File): OutType => (format !== 'keep' ? format : f.type === 'image/png' ? 'image/png' : f.type === 'image/webp' ? 'image/webp' : 'image/jpeg');

  const add = (files: File[]) => {
    const imgs = files.filter((f) => f.type.startsWith('image/'));
    setItems((cur) => [...cur, ...imgs.map((file) => ({ id: nextId++, file, url: URL.createObjectURL(file), busy: true }))]);
  };

  // Re-run compression whenever settings or the file list change.
  const key = items.map((i) => i.id).join(',');
  useEffect(() => {
    let cancelled = false;
    const t = setTimeout(async () => {
      for (const it of items) {
        try {
          const { blob, width, height } = await reencode(it.file, outType(it.file), quality, maxDim);
          if (cancelled) return;
          setItems((cur) => cur.map((c) => {
            if (c.id !== it.id) return c;
            if (c.outUrl) URL.revokeObjectURL(c.outUrl);
            return { ...c, out: blob, outUrl: URL.createObjectURL(blob), dims: `${width}×${height}`, busy: false, error: undefined };
          }));
        } catch (e) {
          if (!cancelled) setItems((cur) => cur.map((c) => (c.id === it.id ? { ...c, error: (e as Error).message, busy: false } : c)));
        }
      }
    }, 250);
    return () => { cancelled = true; clearTimeout(t); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, quality, maxDim, format]);

  const totalIn = items.reduce((s, i) => s + i.file.size, 0);
  const totalOut = items.reduce((s, i) => s + (i.out?.size ?? 0), 0);

  return (
    <Stack>
      <Dropzone accept="image/*" onFiles={add}>Drop JPEG, PNG, or WebP images here, or <u>browse</u>. They stay on your device.</Dropzone>
      <Row>
        <div><label>Quality: {Math.round(quality * 100)}%</label><input type="range" min={0.1} max={1} step={0.05} value={quality} onChange={(e) => setQuality(Number(e.target.value))} /></div>
        <div><label>Max width/height (0 = original)</label><input type="number" min={0} step={100} value={maxDim} onChange={(e) => setMaxDim(Number(e.target.value))} /></div>
        <Fixed><label>Output format</label>
          <Segmented value={format} onChange={setFormat} options={[{ value: 'keep', label: 'Same' }, { value: 'image/jpeg', label: 'JPEG' }, { value: 'image/webp', label: 'WebP' }]} />
        </Fixed>
      </Row>
      {format === 'keep' && items.some((i) => i.file.type === 'image/png') && <p className="muted small">Tip: PNG is lossless, so quality has no effect on PNGs. Choose WebP or JPEG for big savings.</p>}
      {items.length > 0 && (
        <Panel className="u-ox-auto">
          <table className="list">
            <thead><tr><th></th><th>File</th><th>Before</th><th>After</th><th>Saved</th><th></th></tr></thead>
            <tbody>
              {items.map((it) => {
                const saved = it.out ? 1 - it.out.size / it.file.size : 0;
                return (
                  <tr key={it.id}>
                    <td className="u-w-56"><img className="u-w-48-h-48-fit-cover-r-6" src={it.outUrl ?? it.url} alt="" /></td>
                    <td className="break">{it.file.name}<div className="muted small">{it.dims}</div></td>
                    <td>{formatBytes(it.file.size)}</td>
                    <td>{it.error ? <span className="error">{it.error}</span> : it.busy || !it.out ? '…' : formatBytes(it.out.size)}</td>
                    <td className={saved > 0 ? 'ok' : 'error'}>{it.out ? `${saved > 0 ? '−' : '+'}${Math.abs(Math.round(saved * 100))}%` : ''}</td>
                    <td className="u-ws-nowrap">
                      <Button disabled={!it.out} onClick={() => it.out && downloadBlob(it.out, renameExt(it.file.name, EXT[outType(it.file)]))}>Download</Button>{' '}
                      <Button variant="ghost" onClick={() => setItems((cur) => cur.filter((c) => c.id !== it.id))} aria-label="Remove">✕</Button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <Row spaced>
            <span className="size-drop u-items-center">
              <span className="before">{formatBytes(totalIn)}</span>
              <b className="u-font-variant-numeric-tabular-nums">{formatBytes(totalOut)}</b>
              {totalOut > 0 && !items.some((i) => i.busy) && <span key={Math.round(totalOut / 1024)} className={'savings' + (totalOut < totalIn ? '' : ' worse')}>{totalOut < totalIn ? `−${Math.round((1 - totalOut / totalIn) * 100)}% smaller` : 'No savings'}</span>}
            </span>
            <Button variant="primary" onClick={() => items.forEach((it) => it.out && downloadBlob(it.out, renameExt(it.file.name, EXT[outType(it.file)])))}>Download all</Button>
            <Button onClick={() => setItems([])}>Clear</Button>
          </Row>
        </Panel>
      )}
    </Stack>
  );
}
