import { useEffect, useMemo, useRef, useState } from 'react';
import ModelPanel from '../../components/ModelPanel';
import { Button, CopyButton, Dropzone, ErrorText, Field, Fixed, Meter, Note, Panel, Row, Stack, downloadBlob, formatBytes } from '../../components/ds';
import { MARKS, tu } from '../../components/ui';
import { messages } from '../../i18n';
import en from '../../i18n/en/image-to-text';
import imageEn from '../../i18n/en/image';
import ocrEn from '../../i18n/en/ocr';
import { useModel } from '../../lib/ai-runtime';
import { fitPixels } from '../../lib/cutout';
import { OCR_MAX_PIXELS, OcrEngine, defaultOcrLanguage, findTable, ocrLanguages, toCsv, toLines, toMarkdown, toText, type Line } from '../../lib/ocr';

const t = messages('image-to-text', en);
const ti = messages('image', imageEn);
const to = messages('ocr', ocrEn);

interface Item { id: number; file: File; url: string; lines?: Line[]; error?: string; confidence?: number }
let nextId = 1;
const baseName = (n: string) => n.replace(/\.[^.]+$/, '') || 'text';

/** An image file, scaled down if needed to the engine's pixel limit. */
async function bitmap(file: File): Promise<ImageBitmap> {
  const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
  const fit = fitPixels(bmp.width, bmp.height, OCR_MAX_PIXELS);
  if (!fit.scaled) return bmp;
  const small = await createImageBitmap(bmp, { resizeWidth: fit.w, resizeHeight: fit.h, resizeQuality: 'high' });
  bmp.close();
  return small;
}

export default function ImageToText() {
  const [lang, setLang] = useState(defaultOcrLanguage);
  const model = useModel(`ocr-${lang}-v1`);
  const [items, setItems] = useState<Item[]>([]);
  const [sel, setSel] = useState(0);
  const [busy, setBusy] = useState('');
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState('');
  const engine = useRef<OcrEngine | null>(null);
  useEffect(() => () => engine.current?.destroy(), []);
  useEffect(() => () => items.forEach((it) => URL.revokeObjectURL(it.url)), []); // eslint-disable-line react-hooks/exhaustive-deps

  const add = (files: File[]) => {
    const imgs = files.filter((f) => f.type.startsWith('image/') || /\.(avif|heic|bmp|gif|webp|tiff?)$/i.test(f.name));
    if (!imgs.length) { setError(t('notAnImage')); return; }
    setError('');
    if (!items.length) setSel(0);
    setItems((cur) => [...cur, ...imgs.map((file) => ({ id: nextId++, file, url: URL.createObjectURL(file) }))]);
  };

  // Paste a screenshot straight from the clipboard.
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const files = [...(e.clipboardData?.files ?? [])].filter((f) => f.type.startsWith('image/'));
      if (files.length) add(files.map((f, i) => new File([f], f.name && f.name !== 'image.png' ? f.name : t('pastedFile', { number: String(i + 1) }), { type: f.type })));
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  });

  const run = async () => {
    setError('');
    try {
      setBusy(to('starting'));
      if (engine.current?.language !== lang) { engine.current?.destroy(); engine.current = null; engine.current = await OcrEngine.open(lang); }
      const out: Item[] = [];
      for (const [i, it] of items.entries()) {
        setBusy(items.length > 1 ? t('readingMany', { image: i + 1, total: items.length }) : t('reading'));
        setProgress(0);
        try {
          const bmp = await bitmap(it.file);
          const words = await engine.current.read(bmp, setProgress);
          bmp.close();
          const conf = words.length ? words.reduce((s, w) => s + w.confidence, 0) / words.length : 0;
          out.push({ ...it, lines: toLines(words), confidence: conf, error: undefined });
        } catch (e) { out.push({ ...it, error: (e as Error).message }); }
      }
      setItems(out);
    } catch (e) { setError((e as Error).message); }
    setBusy('');
  };

  const current = items[Math.min(sel, items.length - 1)];
  const text = useMemo(() => (current?.lines ? toText(current.lines) : ''), [current]);
  const table = useMemo(() => (current?.lines ? findTable(current.lines) : null), [current]);
  const done = items.filter((it) => it.lines);
  const allText = done.map((it) => (done.length > 1 ? `--- ${it.file.name} ---\n` : '') + toText(it.lines!)).join('\n');

  return (
    <Stack>
      <Panel className="stack">
        <Row>
          <Fixed width={260}>
            <Field label={t('language')} htmlFor="ocr-lang">
              <select id="ocr-lang" value={lang} disabled={!!busy} onChange={(e) => setLang(e.target.value)}>
                {ocrLanguages().map((l) => <option key={l.code} value={l.code}>{l.name}</option>)}
              </select>
            </Field>
          </Fixed>
        </Row>
        <ModelPanel model={model} />
      </Panel>

      <Dropzone accept="image/*" onFiles={add} sample="text-photo">
        {items.length ? t.rich('dropMore', MARKS, { n: items.length }) : t.rich('drop', MARKS)}
      </Dropzone>
      {error && <ErrorText>{error}</ErrorText>}

      {items.length > 0 && (
        <Panel className="stack">
          <ul className="bgr-list" aria-label={t('images')}>
            {items.map((it, i) => (
              <li key={it.id}>
                <button type="button" className={'bgr-thumb' + (i === sel ? ' active' : '')} aria-pressed={i === sel} aria-label={ti('show', { name: it.file.name })} onClick={() => setSel(i)}>
                  <img src={it.url} alt="" />
                </button>
              </li>
            ))}
          </ul>
          <Row spaced>
            <Button variant="primary" icon="ai" disabled={!!busy || model.status !== 'ready'} onClick={run}>{items.length > 1 ? t('runMany', { n: items.length }) : t('run')}</Button>
            <Button variant="ghost" disabled={!!busy} onClick={() => { setItems([]); setSel(0); }}>{tu('clear')}</Button>
          </Row>
          {model.status !== 'ready' && <Note>{t('needsData')}</Note>}
          {busy && (
            <div className="stack">
              <Meter value={progress} label={t('progress')} />
              <Note aria-live="polite">{busy}</Note>
            </div>
          )}
        </Panel>
      )}

      {current?.error && <ErrorText>{current.file.name}: {current.error}</ErrorText>}
      {current?.lines && (
        <Panel result className="stack" data-testid="ocr-result">
          {text.trim()
            ? <textarea className="ocr-text" aria-label={t('textFrom', { name: current.file.name })} value={text} readOnly rows={Math.min(24, Math.max(6, text.split('\n').length + 1))} data-testid="ocr-text" />
            : <Note>{t('noText')}</Note>}
          {text.trim() && (
            <>
              <Note className="muted small">{current.file.name} · {formatBytes(current.file.size)} · {t('lines', { n: current.lines.length })} · {t('confidence', { percent: Math.round((current.confidence ?? 0) * 100) })}</Note>
              <Row>
                <CopyButton text={text} label={t('copyText')} className="btn wraps" />
                {table && <CopyButton text={toCsv(table.rows)} label={t('copyTable', { n: table.rows.length })} className="btn wraps" />}
                <Button icon="download" onClick={() => downloadBlob(new Blob([text], { type: 'text/plain' }), `${baseName(current.file.name)}.txt`)}>.txt</Button>
                <Button icon="download" onClick={() => downloadBlob(new Blob([toMarkdown(current.lines!)], { type: 'text/markdown' }), `${baseName(current.file.name)}.md`)}>.md</Button>
                {table && <Button icon="download" onClick={() => downloadBlob(new Blob([toCsv(table.rows)], { type: 'text/csv' }), `${baseName(current.file.name)}.csv`)}>.csv</Button>}
                {done.length > 1 && <Button icon="download" onClick={() => downloadBlob(new Blob([allText], { type: 'text/plain' }), t('allFile'))}>{t('allImages')}</Button>}
              </Row>
            </>
          )}
        </Panel>
      )}
    </Stack>
  );
}
