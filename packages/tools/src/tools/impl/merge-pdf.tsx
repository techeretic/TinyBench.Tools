import { useState } from 'react';
import SortableList from '../../components/SortableList';
import { downloadBlob, Dropzone, formatBytes } from '../../components/ui';
import { loadPdfLib, pdfBlob } from '../../lib/pdf';
import { Button, Row, Stack } from '../../components/ds';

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
      const { PDFDocument } = await import('pdf-lib');
      const out = await PDFDocument.create();
      for (const it of items) {
        const src = await loadPdfLib(await it.file.arrayBuffer());
        const pages = await out.copyPages(src, src.getPageIndices());
        pages.forEach((p) => out.addPage(p));
      }
      const blob = pdfBlob(await out.save());
      setResult(blob);
      downloadBlob(blob, 'merged.pdf');
    } catch (e) {
      setError((e as Error).message);
    }
    setBusy(false);
  };

  const valid = items.filter((i) => !i.error);
  const totalPages = valid.reduce((s, i) => s + (i.pages ?? 0), 0);

  return (
    <Stack>
      <Dropzone accept="application/pdf,.pdf" onFiles={add}>Drop PDF files here, or <u>browse</u>. Add as many as you like.</Dropzone>
      {items.length > 0 && (
        <SortableList
          items={items}
          onChange={(v) => { setItems(v); setResult(null); }}
          getKey={(i) => i.id}
          render={(it, i) => (
            <div>
              <div className="break"><span className="muted">{i + 1}.</span> {it.file.name}</div>
              <div className="small muted">{formatBytes(it.file.size)}{it.pages ? ` · ${it.pages} page${it.pages > 1 ? 's' : ''}` : ''}{it.error && <span className="error"> · {it.error}</span>}</div>
            </div>
          )}
        />
      )}
      {error && <p className="error">{error}</p>}
      {items.length > 0 && (
        <Row>
          <span className="muted">{valid.length} file{valid.length === 1 ? '' : 's'} · {totalPages} pages</span>
          <Button variant="primary" disabled={busy || valid.length < 2 || valid.length !== items.length} onClick={merge}>{busy ? 'Merging…' : 'Merge PDFs'}</Button>
          {result && <Button onClick={() => downloadBlob(result, 'merged.pdf')}>Download again ({formatBytes(result.size)})</Button>}
        </Row>
      )}
      {items.some((i) => i.error) && <p className="muted small">Remove files that can’t be read to continue.</p>}
    </Stack>
  );
}
