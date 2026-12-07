import { useState } from 'react';
import { downloadBlob, Dropzone, formatBytes, Segmented } from '../../components/ui';
import { baseName, loadPdfLib, parseRanges, pdfBlob, zipFiles } from '../../lib/pdf';
import { Button, Row, Stack } from '../../components/ds';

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
      preview = mode === 'ranges' && merged ? `1 PDF with ${g.flat().length} pages` : `${g.length} PDF${g.length > 1 ? 's' : ''}`;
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
      const label = (idx: number[]) => (idx.length === 1 ? `p${idx[0] + 1}` : `p${idx[0] + 1}-${idx[idx.length - 1] + 1}`);
      const outputs: { name: string; data: Uint8Array }[] = [];
      for (const idx of sets) {
        const out = await PDFDocument.create();
        (await out.copyPages(src, idx)).forEach((p) => out.addPage(p));
        outputs.push({ name: `${baseName(file.name)}-${sets.length === 1 && merged ? 'extract' : label(idx)}.pdf`, data: await out.save() });
      }
      if (outputs.length === 1) {
        downloadBlob(pdfBlob(outputs[0].data), outputs[0].name);
        setDone(`Downloaded ${outputs[0].name} (${formatBytes(outputs[0].data.length)})`);
      } else {
        const zip = await zipFiles(outputs);
        downloadBlob(zip, `${baseName(file.name)}-split.zip`);
        setDone(`Downloaded ${outputs.length} PDFs as a ZIP (${formatBytes(zip.size)})`);
      }
    } catch (e) { setError((e as Error).message); }
    setBusy(false);
  };

  return (
    <Stack>
      <Dropzone accept="application/pdf,.pdf" multiple={false} onFiles={load}>
        {file ? <><b>{file.name}</b> · {pages} pages · {formatBytes(file.size)} — drop another to replace</> : <>Drop a PDF here, or <u>browse</u></>}
      </Dropzone>
      {file && (
        <>
          <Segmented value={mode} onChange={setMode} options={[{ value: 'ranges', label: 'Custom ranges' }, { value: 'each', label: 'Every page' }, { value: 'chunks', label: 'Every N pages' }]} />
          {mode === 'ranges' && (
            <Stack className="u-gap-0_5rem">
              <div><label>Page ranges (e.g. 1-3, 5, 8-)</label><input type="text" value={ranges} onChange={(e) => setRanges(e.target.value)} /></div>
              <label className="check"><input type="checkbox" checked={merged} onChange={(e) => setMerged(e.target.checked)} /> Put all selected pages in one PDF (extract)</label>
            </Stack>
          )}
          {mode === 'chunks' && <div className="u-maxw-200"><label>Pages per file</label><input type="number" min={1} max={pages} value={chunk} onChange={(e) => setChunk(Number(e.target.value))} /></div>}
          <Row>
            <span className={previewErr ? 'error' : 'muted'}>{previewErr || `Result: ${preview}`}</span>
            <Button variant="primary" disabled={busy || !!previewErr} onClick={split}>{busy ? 'Splitting…' : 'Split PDF'}</Button>
          </Row>
        </>
      )}
      {error && <p className="error">{error}</p>}
      {done && <p className="ok">✓ {done}</p>}
    </Stack>
  );
}
