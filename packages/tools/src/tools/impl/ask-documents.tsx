import { fixed } from '../../lib/bytes';
import { toolsConfig } from '../../config';
import { MARKS, tu } from '../../components/ui';
import { messages } from '../../i18n';
import { withMessages } from '../../i18n/load';
import en from '../../i18n/en/ask-documents';
import { lazy, Suspense, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import ModelPanel from '../../components/ModelPanel';
import { dropNote, LlmSettings, useLlm } from '../../components/LlmEngine';
import ChatMarkdown from '../../components/ChatMarkdown';
import { Button, Dropzone, ErrorText, Field, Meter, Note, Panel, Row, Segmented, Stack, Warning } from '../../components/ds';
import { ModelSession, useModel } from '../../lib/ai-runtime';
import { modelFile } from '../../lib/ai-models';
import { SYSTEM, chunk, embed, highlight, lineStarts, rank, userPrompt, type Hit, type Passage } from '../../lib/ask-docs';
import { WordPiece } from '../../lib/tokenizers';
import { openPdf } from '../../lib/pdf';
import { itemsToText, type TextItem } from '../../lib/pdf-text';

const OcrFallback = lazy(() => withMessages('ocr', () => import('../../components/OcrFallback')));

const t = messages('ask-documents', en);

/** The sample document is in English, and so is the search model: the question is too, in every language. */
const SAMPLE_QUESTION = 'Which month had the most visitors?'; // text-ok: the comment above

const EMBED = 'embed-minilm-v1';
type Mode = 'search' | 'local' | 'provider';

/**
 * An address for opening a source in a new tab. It belongs to this site, so the type is never the
 * file's own: an HTML file opened as HTML would run its scripts with access to everything this
 * site keeps in the browser. Text files open as plain text.
 */
const sourceUrl = (f: File, pdf: boolean) => URL.createObjectURL(new Blob([f], { type: pdf ? 'application/pdf' : 'text/plain;charset=utf-8' }));

interface Doc { name: string; url: string; pdf?: ArrayBuffer; pages: number; scanned: number[] }

export default function AskDocuments() {
  const embedModel = useModel(EMBED);
  const [mode, setModeS] = useState<Mode>('search');
  const llm = useLlm();
  const setMode = (m: Mode) => { setModeS(m); if (m !== 'search') llm.setEngine(m); };

  const [docs, setDocs] = useState<Doc[]>([]);
  const [passages, setPassages] = useState<Passage[]>([]);
  const [vecs, setVecs] = useState<Float32Array[]>([]);
  const [pendingText, setPendingText] = useState<{ doc: number; texts: { where: Omit<Passage, 'text'>; text: string; lines?: number[] }[] }[]>([]);
  const [busy, setBusy] = useState('');
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState('');
  const [indexInfo, setIndexInfo] = useState('');

  const [question, setQuestion] = useState('');
  const [asked, setAsked] = useState('');
  const [hits, setHits] = useState<Hit[]>([]);
  const [answer, setAnswer] = useState('');
  const [answering, setAnswering] = useState(false);
  const [answerInfo, setAnswerInfo] = useState('');

  const session = useRef<ModelSession | null>(null);
  const tok = useRef<WordPiece | null>(null);
  useEffect(() => () => { session.current?.close(); docs.forEach((d) => URL.revokeObjectURL(d.url)); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const openEmbedder = async () => {
    session.current ??= await ModelSession.open(embedModel.spec, embedModel.backend!);
    tok.current ??= new WordPiece(JSON.parse(await (await modelFile(embedModel.spec, 'tokenizer.json')).text()));
    return { s: session.current, words: tok.current };
  };

  /** Embeds new passages and adds them to the index. */
  const index = async (items: { doc: number; texts: { where: Omit<Passage, 'text'>; text: string; lines?: number[] }[] }[]) => {
    const fresh = items.flatMap((d) => d.texts.flatMap((x) => chunk(x.text, x.where, x.lines)));
    if (!fresh.length) return;
    const t0 = performance.now();
    const { s, words } = await openEmbedder();
    setBusy(t('indexing', { n: fresh.length }));
    const v = await embed(s, words, fresh.map((p) => p.text), (n) => setProgress(n / fresh.length));
    setPassages((cur) => [...cur, ...fresh]);
    setVecs((cur) => [...cur, ...v]);
    setIndexInfo(t('indexed', { n: fresh.length, seconds: fixed((performance.now() - t0) / 1000, 1) }));
  };

  const add = async (files: File[]) => {
    setError('');
    const ok = files.filter((f) => /\.(pdf|txt|md|markdown|text|csv|json|html?)$/i.test(f.name) || f.type === 'application/pdf' || f.type.startsWith('text/'));
    if (!ok.length) { setError(t('wrongType')); return; }
    try {
      const base = docs.length;
      const newDocs: Doc[] = [];
      const items: typeof pendingText = [];
      for (const [k, f] of ok.entries()) {
        const docId = base + k;
        setBusy(t('reading', { name: f.name })); setProgress(0);
        if (f.type === 'application/pdf' || /\.pdf$/i.test(f.name)) {
          const data = await f.arrayBuffer();
          const pdf = await openPdf(data);
          const texts: (typeof items)[number]['texts'] = [];
          const scanned: number[] = [];
          for (let n = 1; n <= pdf.numPages; n++) {
            const page = await pdf.getPage(n);
            const text = itemsToText((await page.getTextContent()).items.filter((x) => 'str' in x) as TextItem[]);
            page.cleanup();
            if (text.replace(/\s/g, '').length > 8) texts.push({ where: { doc: docId, page: n }, text }); else scanned.push(n);
            setProgress(n / pdf.numPages);
          }
          await pdf.close();
          newDocs.push({ name: f.name, url: sourceUrl(f, true), pdf: data, pages: pdf.numPages, scanned });
          items.push({ doc: docId, texts });
        } else {
          const text = await f.text();
          newDocs.push({ name: f.name, url: sourceUrl(f, false), pages: 0, scanned: [] });
          items.push({ doc: docId, texts: [{ where: { doc: docId }, text, lines: lineStarts(text) }] });
        }
      }
      setDocs((cur) => [...cur, ...newDocs]);
      if (embedModel.status === 'ready') await index(items);
      else setPendingText((cur) => [...cur, ...items]);
    } catch (e) { setError((e as Error).message); }
    setBusy(''); setProgress(0);
  };

  // Index files added before the search model was downloaded, once it is.
  useEffect(() => {
    if (embedModel.status !== 'ready' || !pendingText.length || busy) return;
    const items = pendingText;
    setPendingText([]);
    (async () => {
      try { await index(items); } catch (e) { setError((e as Error).message); }
      setBusy(''); setProgress(0);
    })();
  }, [embedModel.status, pendingText, busy]); // eslint-disable-line react-hooks/exhaustive-deps

  const ocrText = async (doc: number, page: number, text: string) => {
    setDocs((cur) => cur.map((d, i) => (i === doc ? { ...d, scanned: d.scanned.filter((p) => p !== page) } : d)));
    if (!text.trim()) return;
    try { await index([{ doc, texts: [{ where: { doc, page }, text }] }]); } catch (e) { setError((e as Error).message); }
    setBusy(''); setProgress(0);
  };

  const names = useMemo(() => docs.map((d) => d.name), [docs]);
  const ready = passages.length > 0 && embedModel.status === 'ready';
  const canAnswer = mode === 'search' || llm.ready;

  const ask = async (e: FormEvent) => {
    e.preventDefault();
    const q = question.trim();
    if (!q || !ready) return;
    setError(''); setAnswer(''); setAnswerInfo(''); setAsked(q);
    try {
      const { s, words } = await openEmbedder();
      const [qv] = await embed(s, words, [q]);
      const found = rank(qv, q, passages, vecs, mode === 'search' ? 8 : 5);
      setHits(found);
      if (mode === 'search') return;
      setAnswering(true);
      const prompt = userPrompt(q, found, names);
      if (mode === 'local' && llm.model.spec.id) setAnswerInfo(t('starting'));
      const r = await llm.generate({ system: SYSTEM, user: prompt, maxTokens: mode === 'local' ? 400 : 800, temperature: 0.2, onText: (s) => { setAnswerInfo(''); setAnswer(s); } });
      setAnswerInfo(r.by ? t('answeredBy', { provider: r.by }) : r.info);
    } catch (err) {
      if ((err as Error).name !== 'AbortError') setError((err as Error).message);
    }
    setAnswering(false);
  };

  const stop = () => llm.stop();
  /** Where a passage is, for the person. The model gets the English of placeOf (lib/ask-docs). */
  const place = ({ doc, page, line }: Passage) => (page ? t('onPage', { name: names[doc], page }) : line ? t('onLine', { name: names[doc], line }) : names[doc]);
  const sourceHref = (p: Passage) => {
    const d = docs[p.doc];
    return d.pdf && p.page ? `${d.url}#page=${p.page}` : d.url;
  };

  return (
    <Stack>
      <Panel className="stack">
        {toolsConfig().language !== 'en' && <Warning data-testid="ask-english">{t.rich('english', MARKS)}</Warning>}
        <ModelPanel model={embedModel} filesStay={mode !== 'provider'} />
      </Panel>

      <Dropzone accept="application/pdf,.pdf,.txt,.md,.markdown,text/plain,text/markdown" onFiles={add} note={dropNote(mode === 'provider')} sample="pdf" onSample={() => setQuestion(SAMPLE_QUESTION)}>
        {docs.length ? t.rich('dropMore', MARKS, { n: docs.length }) : t.rich('drop', MARKS)}
      </Dropzone>
      {error && <ErrorText>{error}</ErrorText>}
      {busy && (
        <div className="stack">
          <Meter value={progress} label={t('progress')} />
          <Note aria-live="polite">{busy}</Note>
        </div>
      )}

      {docs.length > 0 && (
        <Panel className="stack">
          <ul className="ask-docs" aria-label={t('documents')}>
            {docs.map((d) => <li key={d.url}>{d.pages ? t('withPages', { name: d.name, n: d.pages }) : d.name}</li>)}
          </ul>
          {indexInfo && <Note className="muted small" data-testid="ask-indexed">{indexInfo}</Note>}
          {embedModel.status !== 'ready' && <Note>{t('needModel')}</Note>}
          {docs.map((d, i) => d.pdf && d.scanned.length > 0 && embedModel.status === 'ready' && (
            <Suspense key={d.url} fallback={null}>
              <Note>{t('scanned', { name: d.name })}</Note>
              <OcrFallback data={d.pdf} pages={d.scanned} onText={(page, text) => { void ocrText(i, page, text); }} />
            </Suspense>
          ))}
        </Panel>
      )}

      <Panel className="stack">
        <Segmented<Mode> label={t('answerWith')} value={mode} onChange={setMode} options={[{ value: 'search', label: t('searchOnly') }, { value: 'local', label: t('local') }, { value: 'provider', label: t('provider') }]} />
        {mode === 'search' && <Note>{t('searchNote')}</Note>}
        {mode !== 'search' && <LlmSettings llm={llm} id="ask" sends={t('sends')} />}
      </Panel>

      <form className="stack" onSubmit={ask}>
        <Field label={t('question')} htmlFor="ask-q">
          <input id="ask-q" type="text" value={question} onChange={(e) => setQuestion(e.target.value)} placeholder={t('placeholder')} disabled={!ready} autoComplete="off" />
        </Field>
        <Row>
          <Button type="submit" variant="primary" icon="search" disabled={!ready || !question.trim() || answering || !canAnswer}>{t(mode === 'search' ? 'search' : 'ask')}</Button>
          {answering && <Button onClick={stop}>{tu('stop')}</Button>}
        </Row>
        {!ready && <Note>{t('addFirst')}</Note>}
      </form>

      {asked && (hits.length > 0 || answer) && (
        <Panel result className="stack" data-testid="ask-result">
          {mode !== 'search' && (
            <div className="stack" aria-live="polite" data-testid="ask-answer">
              {answer ? <ChatMarkdown text={answer} /> : answering && <Note>{t('thinking')}</Note>}
              {answerInfo && <Note className="muted small">{answerInfo}</Note>}
            </div>
          )}
          <h3 className="ask-h">{t(mode === 'search' ? 'bestMatches' : 'sources')}</h3>
          <ol className="ask-sources" data-testid="ask-sources">
            {hits.map((h, i) => (
              <li key={i}>
                <a href={sourceHref(h.passage)} target="_blank" rel="noopener">{place(h.passage)}</a>
                <p className="ask-snippet">{highlight(h.passage.text, asked).map((part, j) => (part.hit ? <mark key={j}>{part.text}</mark> : <span key={j}>{part.text}</span>))}</p>
              </li>
            ))}
          </ol>
        </Panel>
      )}
    </Stack>
  );
}
