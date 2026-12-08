import { useState } from 'react';
import type { PDFDocument } from 'pdf-lib';
import Icon from '../../components/Icon';
import { downloadBlob, Dropzone, formatBytes } from '../../components/ui';
import { baseName, loadPdfLib, pdfBlob } from '../../lib/pdf';
import { Button, Grid2, Note, Panel, Row, Stack } from '../../components/ds';

interface Meta { title: string; author: string; subject: string; keywords: string; creator: string; producer: string; created: string; modified: string }
const FIELDS: [keyof Meta, string][] = [['title', 'Title'], ['author', 'Author'], ['subject', 'Subject'], ['keywords', 'Keywords (comma-separated)'], ['creator', 'Creator (app that made it)'], ['producer', 'Producer (PDF library)']];

// datetime-local wants "YYYY-MM-DDTHH:mm" in local time.
const toLocal = (d?: Date) => (d ? new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16) : '');

function read(doc: PDFDocument): Meta {
  return {
    title: doc.getTitle() ?? '', author: doc.getAuthor() ?? '', subject: doc.getSubject() ?? '', keywords: doc.getKeywords() ?? '',
    creator: doc.getCreator() ?? '', producer: doc.getProducer() ?? '', created: toLocal(doc.getCreationDate()), modified: toLocal(doc.getModificationDate()),
  };
}

export default function PdfMetadata() {
  const [file, setFile] = useState<File | null>(null);
  const [orig, setOrig] = useState<Meta | null>(null);
  const [meta, setMeta] = useState<Meta | null>(null);
  const [info, setInfo] = useState({ pages: 0, xmp: false });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const load = async (files: File[]) => {
    const f = files.find((x) => x.type === 'application/pdf' || /\.pdf$/i.test(x.name));
    if (!f) return;
    setError('');
    try {
      const doc = await loadPdfLib(await f.arrayBuffer());
      const { PDFName } = await import('pdf-lib');
      const m = read(doc);
      setFile(f); setOrig(m); setMeta(m);
      setInfo({ pages: doc.getPageCount(), xmp: !!doc.catalog.get(PDFName.of('Metadata')) });
    } catch (e) { setError((e as Error).message); }
  };

  const save = async (wipe: boolean) => {
    if (!file || !meta) return;
    setBusy(true); setError('');
    try {
      const { PDFName } = await import('pdf-lib');
      const doc = await loadPdfLib(await file.arrayBuffer());
      doc.catalog.delete(PDFName.of('Metadata')); // XMP copy of the metadata; it would contradict the edits
      if (wipe) {
        doc.context.trailerInfo.Info = doc.context.register(doc.context.obj({}));
      } else {
        doc.setTitle(meta.title); doc.setAuthor(meta.author); doc.setSubject(meta.subject);
        doc.setKeywords(meta.keywords.split(',').map((k) => k.trim()).filter(Boolean));
        doc.setCreator(meta.creator); doc.setProducer(meta.producer);
        if (meta.created) doc.setCreationDate(new Date(meta.created));
        if (meta.modified) doc.setModificationDate(new Date(meta.modified));
      }
      downloadBlob(pdfBlob(await doc.save()), `${baseName(file.name)}-${wipe ? 'clean' : 'edited'}.pdf`);
    } catch (e) { setError((e as Error).message); }
    setBusy(false);
  };

  const changed = meta && orig && JSON.stringify(meta) !== JSON.stringify(orig);
  const set = (k: keyof Meta, v: string) => setMeta((m) => (m ? { ...m, [k]: v } : m));

  return (
    <Stack>
      <Dropzone accept="application/pdf,.pdf" multiple={false} onFiles={load}>
        {file ? <><b>{file.name}</b> · {formatBytes(file.size)} · {info.pages} pages — drop another to replace</> : <>Drop a PDF here, or <u>browse</u></>}
      </Dropzone>
      {error && <p className="error">{error}</p>}
      {meta && (
        <Panel className="stack">
          <Grid2>
            {FIELDS.map(([k, label]) => (
              <div key={k}><label htmlFor={`pm-${k}`}>{label}</label><input id={`pm-${k}`} type="text" value={meta[k]} onChange={(e) => set(k, e.target.value)} placeholder="(empty)" /></div>
            ))}
            <div><label htmlFor="pm-created">Created</label><input id="pm-created" type="datetime-local" value={meta.created} onChange={(e) => set('created', e.target.value)} /></div>
            <div><label htmlFor="pm-modified">Modified</label><input id="pm-modified" type="datetime-local" value={meta.modified} onChange={(e) => set('modified', e.target.value)} /></div>
          </Grid2>
          {info.xmp && <Note>This PDF also has an XMP metadata block. It is removed on save so it can’t contradict your edits.</Note>}
          <Row>
            <Button variant="primary" disabled={busy || !changed} onClick={() => save(false)}><Icon name="download" size={15} />Save edited PDF</Button>
            <Button disabled={busy} onClick={() => save(true)}>Remove all metadata</Button>
            <Button variant="ghost" disabled={!changed} onClick={() => setMeta(orig)}>Reset</Button>
          </Row>
        </Panel>
      )}
    </Stack>
  );
}
