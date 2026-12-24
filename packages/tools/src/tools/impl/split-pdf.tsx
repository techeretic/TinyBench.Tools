import { useState } from 'react';
import { downloadBlob, DropText, Dropzone, formatBytes, Segmented, tu } from '../../components/ui';
import { baseName, loadPdfLib, parseRanges, pdfBlob, zipFiles } from '../../lib/pdf';
import { Button, Row, Stack } from '../../components/ds';
import { messages } from '../../i18n';
import en from '../../i18n/en/split-pdf';

const t = messages('split-pdf', en);

type Mode = 'each' | 'chunks' | 'ranges';

export default function SplitPdf() {
  const [file, setFile] = useState<File | null>(null);
  const [pages, setPages] = useState(0);
  const [mode, setMode] = useState<Mode>('ranges');
  const [chunk, setChunk] = useState(2);
  const [ranges, setRanges] = useState('1-2, 3-');
  const [merged, setMerged] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState('');

  const load = async (files: File[]) => {
    const f = files.find((x) => x.type === 'application/pdf' || /\.pdf$/i.test(x.name));
    if (!f) return;
    setError(''); setDone('');
    try {
      const doc = await loadPdfLib(await f.arrayBuffer());
      setFile(f); setPages(doc.getPageCount());
    } catch (e) { setError((e as Error).message); setFile(null); }
  };

  const groups = (): number[][] => {
    if (mode === 'each') return Array.from({ length: pages }, (_, i) => [i]);
    if (mode === 'chunks') {
      const n = Math.max(1, chunk);
      return Array.from({ length: Math.ceil(pages / n) }, (_, i) => Array.from({ length: Math.min(n, pages - i * n) }, (_, j) => i * n + j));
    }
    return parseRanges(ranges, pages);
  };

  let preview = '';
  let previewErr = '';
  if (file) {
    try {
      const g = groups();
      preview = mode === 'ranges' && merged ? t('resultExtract', { n: g.flat().length }) : t('result', { n: g.length });
    } catch (e) { previewErr = (e as Error).message; }
  }

  const split = async () => {
    if (!file) return;
    setBusy(true); setError(''); setDone('');
    try {
      const { PDFDocument } = await import('pdf-lib');
      const src = await loadPdfLib(await file.arrayBuffer());
      const g = groups();
      const sets = mode === 'ranges' && merged ? [g.flat()] : g;
      const name = baseName(file.name);
      // Page numbers as text: a file's name has no "1,000".
      const partName = (idx: number[]) => (idx.length === 1 ? t('pageFile', { name, page: String(idx[0] + 1) }) : t('rangeFile', { name, first: String(idx[0] + 1), last: String(idx[idx.length - 1] + 1) }));
      const outputs: { name: string; data: Uint8Array }[] = [];
      for (const idx of sets) {
        const out = await PDFDocument.create();
        (await out.copyPages(src, idx)).forEach((p) => out.addPage(p));
        outputs.push({ name: sets.length === 1 && merged ? t('extractFile', { name }) : partName(idx), data: await out.save() });
      }
      if (outputs.length === 1) {
        downloadBlob(pdfBlob(outputs[0].data), outputs[0].name);
        setDone(t('downloaded', { file: outputs[0].name, size: formatBytes(outputs[0].data.length) }));
      } else {
        const zip = await zipFiles(outputs);
        downloadBlob(zip, t('zipFile', { name }));
        setDone(t('downloadedZip', { n: outputs.length, size: formatBytes(zip.size) }));
      }
    } catch (e) { setError((e as Error).message); }
    setBusy(false);
  };

  return (
    <Stack>
      <Dropzone sample="pdf" accept="application/pdf,.pdf" multiple={false} onFiles={load}>
        <DropText file={file} pdf about={file ? `${tu('pages', { n: pages })} · ${formatBytes(file.size)}` : undefined} />
      </Dropzone>
      {file && (
        <>
          <Segmented value={mode} onChange={setMode} options={[{ value: 'ranges', label: t('ranges') }, { value: 'each', label: t('each') }, { value: 'chunks', label: t('chunks') }]} />
          {mode === 'ranges' && (
            <Stack className="u-gap-0_5rem">
              <div><label>{t('rangesLabel')}</label><input type="text" value={ranges} onChange={(e) => setRanges(e.target.value)} /></div>
              <label className="check"><input type="checkbox" checked={merged} onChange={(e) => setMerged(e.target.checked)} /> {t('extract')}</label>
            </Stack>
          )}
          {mode === 'chunks' && <div className="u-maxw-200"><label>{t('chunk')}</label><input type="number" min={1} max={pages} value={chunk} onChange={(e) => setChunk(Number(e.target.value))} /></div>}
          <Row>
            <span className={previewErr ? 'error' : 'muted'}>{previewErr || preview}</span>
            <Button variant="primary" disabled={busy || !!previewErr} onClick={split}>{busy ? t('splitting') : t('split')}</Button>
          </Row>
        </>
      )}
      {error && <p className="error">{error}</p>}
      {done && <p className="ok">✓ {done}</p>}
    </Stack>
  );
}
