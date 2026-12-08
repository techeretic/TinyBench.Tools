import { useEffect, useRef, useState } from 'react';
import ModelPanel from '../../components/ModelPanel';
import { Button, Checkbox, Dropzone, ErrorText, Field, Fixed, Meter, Note, OkText, Panel, Row, Stack, downloadBlob, formatBytes } from '../../components/ds';
import { useModel } from '../../lib/ai-runtime';
import { OCR_LANGUAGES, OcrEngine, defaultOcrLanguage } from '../../lib/ocr';
import { baseName, loadPdfLib, openPdf, pdfBlob } from '../../lib/pdf';
import { ocrPage, pageHasText } from '../../lib/searchable-pdf';

interface Result { blob: Blob; read: number; skipped: number; words: number; seconds: number }

export default function SearchablePdf() {
  const [lang, setLang] = useState(defaultOcrLanguage);
  const model = useModel(`ocr-${lang}-v1`);
  const [file, setFile] = useState<File | null>(null);
  const [pages, setPages] = useState(0);
  const [skipText, setSkipText] = useState(true);
  const [busy, setBusy] = useState('');
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState('');
  const [result, setResult] = useState<Result | null>(null);
  const stop = useRef(false);
  const engine = useRef<OcrEngine | null>(null);
  useEffect(() => () => engine.current?.destroy(), []);

  const load = async (files: File[]) => {
    const f = files.find((x) => x.type === 'application/pdf' || /\.pdf$/i.test(x.name));
    if (!f) { setError('Choose a PDF file.'); return; }
    setError(''); setResult(null);
    try {
      const data = await f.arrayBuffer();
      await loadPdfLib(data); // friendly message for password-protected files
      const doc = await openPdf(data);
      setPages(doc.numPages);
      await doc.close();
      setFile(f);
    } catch (e) { setError((e as Error).message); setFile(null); }
  };

  const run = async () => {
    if (!file) return;
    setError(''); setResult(null); stop.current = false;
    const t0 = performance.now();
    try {
      setBusy('Starting the text reader…');
      if (engine.current?.language !== lang) { engine.current?.destroy(); engine.current = null; engine.current = await OcrEngine.open(lang); }
      const data = await file.arrayBuffer();
      const out = await loadPdfLib(data);
      const src = await openPdf(data);
      let read = 0, skipped = 0, words = 0;
      try {
        for (let n = 1; n <= src.numPages; n++) {
          if (stop.current) throw new Error('Stopped. Nothing was saved.');
          if (skipText && await pageHasText(src, n)) { skipped++; continue; }
          setBusy(`Reading page ${n} of ${src.numPages}…`);
          words += await ocrPage(src, n, out, engine.current, (p) => setProgress((n - 1 + p) / src.numPages));
          read++;
          setProgress(n / src.numPages);
        }
      } finally { await src.close(); }
      setBusy('Saving…');
      const blob = pdfBlob(await out.save());
      setResult({ blob, read, skipped, words, seconds: (performance.now() - t0) / 1000 });
    } catch (e) { setError((e as Error).message); }
    setBusy(''); setProgress(0);
  };

  const outName = file ? `${baseName(file.name)}-searchable.pdf` : 'searchable.pdf';

  return (
    <Stack>
      <Panel className="stack">
        <Row>
          <Fixed width={260}>
            <Field label="Language of the document" htmlFor="sp-lang">
              <select id="sp-lang" value={lang} disabled={!!busy} onChange={(e) => setLang(e.target.value)}>
                {OCR_LANGUAGES.map((l) => <option key={l.code} value={l.code}>{l.name}</option>)}
              </select>
            </Field>
          </Fixed>
        </Row>
        <ModelPanel model={model} />
      </Panel>

      <Dropzone accept="application/pdf" multiple={false} onFiles={load}>
        {file ? <>{file.name} ({pages} page{pages === 1 ? '' : 's'}, {formatBytes(file.size)}): drop another, or <u>browse</u></> : <>Drop a scanned PDF, or <u>browse</u></>}
      </Dropzone>
      {error && <ErrorText>{error}</ErrorText>}

      {file && (
        <Panel className="stack">
          <Checkbox label="Skip pages that already have text" checked={skipText} disabled={!!busy} onChange={(e) => setSkipText(e.target.checked)} />
          <Row spaced>
            <Button variant="primary" icon="ai" disabled={!!busy || model.status !== 'ready'} onClick={run}>Make searchable</Button>
            {busy && busy !== 'Saving…' && <Button onClick={() => { stop.current = true; }}>Stop</Button>}
          </Row>
          {model.status !== 'ready' && <Note>Download the recognition data above first.</Note>}
          {busy && (
            <div className="stack" data-testid="sp-progress">
              <Meter value={progress} label="Progress" />
              <Note aria-live="polite">{busy}</Note>
            </div>
          )}
        </Panel>
      )}

      {result && (
        <Panel result className="stack" data-testid="sp-result">
          <OkText>
            Read {result.read} page{result.read === 1 ? '' : 's'} ({result.words.toLocaleString()} words) in {result.seconds.toFixed(0)} s
            {result.skipped ? `; ${result.skipped} page${result.skipped === 1 ? '' : 's'} already had text and ${result.skipped === 1 ? 'was' : 'were'} left as ${result.skipped === 1 ? 'it was' : 'they were'}` : ''}.
          </OkText>
          <Note>The pages look exactly the same; the text is added invisibly behind them, so you can search, select and copy it.</Note>
          <Row>
            <Button variant="primary" icon="download" onClick={() => downloadBlob(result.blob, outName)}>Download PDF ({formatBytes(result.blob.size)})</Button>
          </Row>
        </Panel>
      )}
    </Stack>
  );
}
