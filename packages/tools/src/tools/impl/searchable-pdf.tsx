import { useEffect, useRef, useState } from 'react';
import ModelPanel from '../../components/ModelPanel';
import { Button, Checkbox, Dropzone, ErrorText, Field, Fixed, Meter, Note, OkText, Panel, Row, Stack, downloadBlob, formatBytes } from '../../components/ds';
import { useModel } from '../../lib/ai-runtime';
import { OcrEngine, defaultOcrLanguage, ocrLanguages } from '../../lib/ocr';
import { baseName, loadPdfLib, openPdf, pdfBlob } from '../../lib/pdf';
import { ocrPage, pageHasText } from '../../lib/searchable-pdf';
import { fixed } from '../../lib/bytes';
import { MARKS, tu } from '../../components/ui';
import { messages } from '../../i18n';
import en from '../../i18n/en/searchable-pdf';
import ocrEn from '../../i18n/en/ocr';

const t = messages('searchable-pdf', en);
const ocrText = messages('ocr', ocrEn);

interface Result { blob: Blob; read: number; skipped: number; words: number; seconds: number }

export default function SearchablePdf() {
  const [lang, setLang] = useState(defaultOcrLanguage);
  const model = useModel(`ocr-${lang}-v1`);
  const [file, setFile] = useState<File | null>(null);
  const [pages, setPages] = useState(0);
  const [skipText, setSkipText] = useState(true);
  const [busy, setBusy] = useState('');
  const [saving, setSaving] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState('');
  const [result, setResult] = useState<Result | null>(null);
  const stop = useRef(false);
  const engine = useRef<OcrEngine | null>(null);
  useEffect(() => () => engine.current?.destroy(), []);

  const load = async (files: File[]) => {
    const f = files.find((x) => x.type === 'application/pdf' || /\.pdf$/i.test(x.name));
    if (!f) { setError(tu('choosePdf')); return; }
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
      setBusy(ocrText('starting'));
      if (engine.current?.language !== lang) { engine.current?.destroy(); engine.current = null; engine.current = await OcrEngine.open(lang); }
      const data = await file.arrayBuffer();
      const out = await loadPdfLib(data);
      const src = await openPdf(data);
      let read = 0, skipped = 0, words = 0;
      try {
        for (let n = 1; n <= src.numPages; n++) {
          if (stop.current) throw new Error(t('stopped'));
          if (skipText && await pageHasText(src, n)) { skipped++; continue; }
          setBusy(t('reading', { page: n, total: src.numPages }));
          words += await ocrPage(src, n, out, engine.current, (p) => setProgress((n - 1 + p) / src.numPages));
          read++;
          setProgress(n / src.numPages);
        }
      } finally { await src.close(); }
      setBusy(tu('saving')); setSaving(true);
      const blob = pdfBlob(await out.save());
      setResult({ blob, read, skipped, words, seconds: (performance.now() - t0) / 1000 });
    } catch (e) { setError((e as Error).message); }
    setBusy(''); setSaving(false); setProgress(0);
  };

  const outName = file ? t('fileName', { name: baseName(file.name) }) : '';

  return (
    <Stack>
      <Panel className="stack">
        <Row>
          <Fixed width={260}>
            <Field label={ocrText('language')} htmlFor="sp-lang">
              <select id="sp-lang" value={lang} disabled={!!busy} onChange={(e) => setLang(e.target.value)}>
                {ocrLanguages().map((l) => <option key={l.code} value={l.code}>{l.name}</option>)}
              </select>
            </Field>
          </Fixed>
        </Row>
        <ModelPanel model={model} />
      </Panel>

      <Dropzone accept="application/pdf" multiple={false} onFiles={load} sample="scan">
        {file ? t.rich('dropReplace', { u: MARKS.u }, { n: pages, name: file.name, size: formatBytes(file.size) }) : t.rich('drop', { u: MARKS.u })}
      </Dropzone>
      {error && <ErrorText>{error}</ErrorText>}

      {file && (
        <Panel className="stack">
          <Checkbox label={t('skipText')} checked={skipText} disabled={!!busy} onChange={(e) => setSkipText(e.target.checked)} />
          <Row spaced>
            <Button variant="primary" icon="ai" disabled={!!busy || model.status !== 'ready'} onClick={run}>{t('run')}</Button>
            {busy && !saving && <Button onClick={() => { stop.current = true; }}>{t('stop')}</Button>}
          </Row>
          {model.status !== 'ready' && <Note>{t('needsData')}</Note>}
          {busy && (
            <div className="stack" data-testid="sp-progress">
              <Meter value={progress} label={t('progress')} />
              <Note aria-live="polite">{busy}</Note>
            </div>
          )}
        </Panel>
      )}

      {result && (
        <Panel result className="stack" data-testid="sp-result">
          <OkText>
            {t('read', { n: result.read, words: t('words', { n: result.words }), seconds: fixed(result.seconds, 0) })}
            {result.skipped > 0 && ` ${t('skipped', { n: result.skipped })}`}
          </OkText>
          <Note>{t('looksSame')}</Note>
          <Row>
            <Button variant="primary" icon="download" onClick={() => downloadBlob(result.blob, outName)}>{t('download', { size: formatBytes(result.blob.size) })}</Button>
          </Row>
        </Panel>
      )}
    </Stack>
  );
}
