import { useState } from 'react';
import SortableList from '../../components/SortableList';
import { downloadBlob, Dropzone, formatBytes, MARKS, tu } from '../../components/ui';
import { loadPdfLib, pdfBlob } from '../../lib/pdf';
import { mergePdfs } from '../../lib/pdf-steps';
import { Button, Row, Stack } from '../../components/ds';
import { messages } from '../../i18n';
import en from '../../i18n/en/merge-pdf';

const t = messages('merge-pdf', en);

interface Item { id: number; file: File; pages?: number; error?: string }
let nextId = 1;

export default function MergePdf() {
  const [items, setItems] = useState<Item[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<Blob | null>(null);

  const add = async (files: File[]) => {
    setResult(null);
    const added = files.filter((f) => f.type === 'application/pdf' || /\.pdf$/i.test(f.name)).map((file) => ({ id: nextId++, file }));
    setItems((cur) => [...cur, ...added]);
    for (const it of added) {
      try {
        const doc = await loadPdfLib(await it.file.arrayBuffer());
        setItems((cur) => cur.map((c) => (c.id === it.id ? { ...c, pages: doc.getPageCount() } : c)));
      } catch (e) {
        setItems((cur) => cur.map((c) => (c.id === it.id ? { ...c, error: (e as Error).message } : c)));
      }
    }
  };

  const merge = async () => {
    setBusy(true); setError(''); setResult(null);
    try {
      const blob = pdfBlob(await mergePdfs(await Promise.all(items.map((it) => it.file.arrayBuffer()))));
      setResult(blob);
      downloadBlob(blob, t('fileName'));
    } catch (e) {
      setError((e as Error).message);
    }
    setBusy(false);
  };

  const valid = items.filter((i) => !i.error);
  const totalPages = valid.reduce((s, i) => s + (i.pages ?? 0), 0);

  return (
    <Stack>
      <Dropzone sample="pdfs" accept="application/pdf,.pdf" onFiles={add}>{t.rich('drop', MARKS)}</Dropzone>
      {items.length > 0 && (
        <SortableList
          items={items}
          onChange={(v) => { setItems(v); setResult(null); }}
          getKey={(i) => i.id}
          render={(it, i) => (
            <div>
              <div className="break"><span className="muted">{i + 1}.</span> {it.file.name}</div>
              <div className="small muted">{formatBytes(it.file.size)}{it.pages ? ` · ${tu('pages', { n: it.pages })}` : ''}{it.error && <span className="error"> · {it.error}</span>}</div>
            </div>
          )}
        />
      )}
      {error && <p className="error">{error}</p>}
      {items.length > 0 && (
        <Row>
          <span className="muted">{tu('files', { n: valid.length })} · {tu('pages', { n: totalPages })}</span>
          <Button variant="primary" disabled={busy || valid.length < 2 || valid.length !== items.length} onClick={merge}>{busy ? t('merging') : t('merge')}</Button>
          {result && <Button onClick={() => downloadBlob(result, t('fileName'))}>{t('again', { size: formatBytes(result.size) })}</Button>}
        </Row>
      )}
      {items.some((i) => i.error) && <p className="muted small">{t('unreadable')}</p>}
    </Stack>
  );
}
