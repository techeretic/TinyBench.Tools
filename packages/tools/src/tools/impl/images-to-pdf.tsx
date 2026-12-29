import { useEffect, useState } from 'react';
import SortableList from '../../components/SortableList';
import { downloadBlob, Dropzone, formatBytes, MARKS, Segmented, tu } from '../../components/ui';
import { pdfBlob } from '../../lib/pdf';
import { imagesToPdf, type PageOrient as Orient, type PageSize as Size } from '../../lib/pdf-steps';
import { Button, Fixed, Row, Stack } from '../../components/ds';
import { messages } from '../../i18n';
import en from '../../i18n/en/images-to-pdf';

const t = messages('images-to-pdf', en);

interface Item { id: number; file: File; url: string }
let nextId = 1;

export default function ImagesToPdf() {
  const [items, setItems] = useState<Item[]>([]);
  const [size, setSize] = useState<Size>('a4');
  const [orient, setOrient] = useState<Orient>('auto');
  const [margin, setMargin] = useState(24);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => () => items.forEach((i) => URL.revokeObjectURL(i.url)), []); // eslint-disable-line react-hooks/exhaustive-deps

  const add = (files: File[]) => {
    const imgs = files.filter((f) => f.type.startsWith('image/'));
    setItems((cur) => [...cur, ...imgs.map((file) => ({ id: nextId++, file, url: URL.createObjectURL(file) }))]);
  };

  const create = async () => {
    setBusy(true); setError('');
    try {
      downloadBlob(pdfBlob(await imagesToPdf(items.map((i) => i.file), { size, orient, margin })), t('fileName'));
    } catch (e) {
      setError(t('unreadable', { reason: (e as Error).message }));
    }
    setBusy(false);
  };

  return (
    <Stack>
      <Dropzone sample="photos" accept="image/*" onFiles={add}>{t.rich('drop', MARKS)}</Dropzone>
      {items.length > 0 && (
        <>
          <SortableList items={items} onChange={setItems} getKey={(i) => i.id} render={(it, i) => (
            <div className="u-d-flex-items-center-gap-0_75rem">
              <img className="u-w-44-h-44-fit-cover-r-6" src={it.url} alt="" />
              <div className="u-minw-0">
                <div className="break"><span className="muted">{i + 1}.</span> {it.file.name}</div>
                <div className="small muted">{formatBytes(it.file.size)}</div>
              </div>
            </div>
          )} />
          <Row>
            <Fixed><label>{t('pageSize')}</label><Segmented value={size} onChange={setSize} options={[{ value: 'a4', label: 'A4' }, { value: 'letter', label: t('letter') }, { value: 'fit', label: t('fit') }]} /></Fixed>
            {size !== 'fit' && <Fixed><label>{t('orientation')}</label><Segmented value={orient} onChange={setOrient} options={[{ value: 'auto', label: t('auto') }, { value: 'portrait', label: t('portrait') }, { value: 'landscape', label: t('landscape') }]} /></Fixed>}
            <Fixed><label>{t('margin')}</label><Segmented value={String(margin)} onChange={(v) => setMargin(Number(v))} options={[{ value: '0', label: t('marginNone') }, { value: '24', label: t('marginSmall') }, { value: '56', label: t('marginLarge') }]} /></Fixed>
          </Row>
          {error && <p className="error">{error}</p>}
          <Row>
            <span className="muted">{t('images', { n: items.length })} → {tu('pages', { n: items.length })}</span>
            <Button variant="primary" disabled={busy} onClick={create}>{busy ? t('creating') : t('create')}</Button>
            <Button onClick={() => setItems([])}>{tu('clear')}</Button>
          </Row>
        </>
      )}
    </Stack>
  );
}
