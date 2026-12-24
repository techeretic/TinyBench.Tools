import { useState } from 'react';
import type { PDFDocument } from 'pdf-lib';
import Icon from '../../components/Icon';
import { downloadBlob, DropText, Dropzone, formatBytes, tu } from '../../components/ui';
import { baseName, loadPdfLib, pdfBlob } from '../../lib/pdf';
import { Button, Grid2, Note, Panel, Row, Stack } from '../../components/ds';
import { messages } from '../../i18n';
import en from '../../i18n/en/pdf-metadata';

const t = messages('pdf-metadata', en);

interface Meta { title: string; author: string; subject: string; keywords: string; creator: string; producer: string; created: string; modified: string }
const FIELDS = ['title', 'author', 'subject', 'keywords', 'creator', 'producer'] as const;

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
      downloadBlob(pdfBlob(await doc.save()), t(wipe ? 'cleanFile' : 'editedFile', { name: baseName(file.name) }));
    } catch (e) { setError((e as Error).message); }
    setBusy(false);
  };

  const changed = meta && orig && JSON.stringify(meta) !== JSON.stringify(orig);
  const set = (k: keyof Meta, v: string) => setMeta((m) => (m ? { ...m, [k]: v } : m));

  return (
    <Stack>
      <Dropzone sample="pdf" accept="application/pdf,.pdf" multiple={false} onFiles={load}>
        <DropText file={file} pdf about={file ? `${formatBytes(file.size)} · ${tu('pages', { n: info.pages })}` : undefined} />
      </Dropzone>
      {error && <p className="error">{error}</p>}
      {meta && (
        <Panel className="stack">
          <Grid2>
            {FIELDS.map((k) => (
              <div key={k}><label htmlFor={`pm-${k}`}>{t(k)}</label><input id={`pm-${k}`} type="text" value={meta[k]} onChange={(e) => set(k, e.target.value)} placeholder={t('empty')} /></div>
            ))}
            <div><label htmlFor="pm-created">{t('created')}</label><input id="pm-created" type="datetime-local" value={meta.created} onChange={(e) => set('created', e.target.value)} /></div>
            <div><label htmlFor="pm-modified">{t('modified')}</label><input id="pm-modified" type="datetime-local" value={meta.modified} onChange={(e) => set('modified', e.target.value)} /></div>
          </Grid2>
          {info.xmp && <Note>{t('xmp')}</Note>}
          <Row>
            <Button variant="primary" disabled={busy || !changed} onClick={() => save(false)}><Icon name="download" size={15} />{t('save')}</Button>
            <Button disabled={busy} onClick={() => save(true)}>{t('removeAll')}</Button>
            <Button variant="ghost" disabled={!changed} onClick={() => setMeta(orig)}>{tu('reset')}</Button>
          </Row>
        </Panel>
      )}
    </Stack>
  );
}
