import { Fragment, useState } from 'react';
import Icon from '../../components/Icon';
import { downloadBlob, Dropzone, formatBytes, MARKS, tu } from '../../components/ui';
import { inspect, strip, type MetaReport } from '../../lib/metadata';
import { zipFiles } from '../../lib/pdf';
import { Button, Note, Panel, Row, Stack } from '../../components/ds';
import { commas, messages } from '../../i18n';
import en from '../../i18n/en/remove-image-metadata';

const t = messages('remove-image-metadata', en);

interface Item { file: File; thumb: string; report?: MetaReport; clean?: Blob; error?: string }

const cleanName = (name: string) => name.replace(/^(.*)(\.[^.]+)$/s, (_, base: string, ext: string) => t('cleanFile', { name: base, ext }));

export default function RemoveImageMetadata() {
  const [items, setItems] = useState<Item[]>([]);

  const add = async (files: File[]) => {
    const next: Item[] = [];
    for (const f of files) {
      const it: Item = { file: f, thumb: URL.createObjectURL(f) };
      try {
        const buf = await f.arrayBuffer();
        it.report = inspect(buf);
        const bytes = strip(buf);
        it.clean = new Blob([bytes as BlobPart], { type: f.type || 'application/octet-stream' });
      } catch (e) { it.error = (e as Error).message; }
      next.push(it);
    }
    setItems((cur) => [...next, ...cur]);
  };

  const ok = items.filter((i) => i.clean);
  const downloadAll = async () => {
    if (ok.length === 1) return downloadBlob(ok[0].clean!, cleanName(ok[0].file.name));
    const files = await Promise.all(ok.map(async (i) => ({ name: cleanName(i.file.name), data: new Uint8Array(await i.clean!.arrayBuffer()) })));
    downloadBlob(await zipFiles(files), t('zipName'));
  };

  return (
    <Stack>
      <Dropzone accept="image/jpeg,image/png,image/webp" onFiles={add} sample="exif-photo">{t.rich('drop', MARKS)}</Dropzone>
      {ok.length > 1 && (
        <Row>
          <Button variant="primary" onClick={downloadAll}><Icon name="download" size={15} />{t('downloadAll')}</Button>
          <Button variant="ghost" onClick={() => setItems([])}>{tu('clear')}</Button>
        </Row>
      )}
      {items.map((it, i) => {
        const r = it.report;
        const found = r?.blocks ?? [];
        return (
          <Panel key={i}>
            <Row className="u-items-center-wrap-nowrap">
              <img className="u-w-56-h-56-fit-cover-r-8-flex-0-0-auto" src={it.thumb} alt="" />
              <div className="u-minw-0">
                <b className="break">{it.file.name}</b>
                <div className="muted small">
                  {r ? <>{r.format} · {formatBytes(it.file.size)}{it.clean && <> → {formatBytes(it.clean.size)}</>}</> : formatBytes(it.file.size)}
                </div>
              </div>
              {it.clean && <Button variant="primary" onClick={() => downloadBlob(it.clean!, cleanName(it.file.name))}><Icon name="download" size={15} />{t('cleanCopy')}</Button>}
            </Row>
            {it.error && <p className="error u-mb-0">{it.error}</p>}
            {r && (
              <div className="u-mt-0_6rem">
                {r.gps && (
                  <p className="error u-m-0-0-0_5rem-fw-600">
                    {t.rich('gps', { link: (c) => <a href={`https://www.openstreetmap.org/?mlat=${r.gps!.lat}&mlon=${r.gps!.lon}#map=15/${r.gps!.lat}/${r.gps!.lon}`} target="_blank" rel="noopener noreferrer">{c}</a> })}
                  </p>
                )}
                {r.fields.length > 0 ? (
                  <dl className="kv flush">{r.fields.map(([k, v], j) => <Fragment key={j}><dt>{k}</dt><dd>{v}</dd></Fragment>)}</dl>
                ) : <Note>{t(found.length ? 'noFields' : 'none')}</Note>}
                {found.length > 0 && <p className="small u-m-0_5rem-0-0">{t.rich('removed', { ok: (c) => <span className="ok">{c}</span> }, { blocks: commas(found) })}</p>}
              </div>
            )}
          </Panel>
        );
      })}
      <p className="muted small">{t('mapNote')}</p>
    </Stack>
  );
}
