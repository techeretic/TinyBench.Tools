import { lazy, Suspense, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import ModelPanel from '../../components/ModelPanel';
import ChatMarkdown from '../../components/ChatMarkdown';
import { Button, Dropzone, ErrorText, Field, Fixed, Meter, Note, Panel, Row, Segmented, Stack } from '../../components/ds';
import { ModelSession, useModel, type ModelState } from '../../lib/ai-runtime';
import { modelFile } from '../../lib/ai-models';
import { assetUrl, toolsConfig } from '../../config';
import { getKey, loadProfiles, streamChat, uid, type Profile } from '../../lib/ai-chat';
import { SYSTEM, chunk, embed, highlight, lineStarts, placeOf, rank, userPrompt, type Hit, type Passage } from '../../lib/ask-docs';
import { WordPiece } from '../../lib/tokenizers';
import { openPdf } from '../../lib/pdf';
import { itemsToText, type TextItem } from '../../lib/pdf-text';
import { chatPrompt } from '../../lib/llm';

const OcrFallback = lazy(() => import('../../components/OcrFallback'));

const EMBED = 'embed-minilm-v1';
const LOCAL = { small: 'ask-small-v1', better: 'ask-better-v1' } as const;
type Local = keyof typeof LOCAL;
type Mode = 'search' | 'local' | 'provider';

interface Doc { name: string; url: string; pdf?: ArrayBuffer; pages: number; scanned: number[] }

/** The local language model, in its own worker. */
class LocalModel {
  private worker = new Worker(new URL('../../lib/llm.worker.ts', import.meta.url), { type: 'module' });
  private constructor(readonly id: string, readonly backend: string) {}
  static open(m: ModelState): Promise<LocalModel> {
    return new Promise((resolve, reject) => {
      const lm = new LocalModel(m.spec.id, m.backend!);
      lm.worker.onmessage = async (e) => {
        if (e.data.type === 'opened') resolve(Object.assign(lm, { backend: e.data.backend }));
        else if (e.data.type === 'error') { lm.worker.terminate(); reject(new Error(e.data.error)); }
      };
      lm.worker.onerror = (e) => { lm.worker.terminate(); reject(new Error(e.message || 'The model could not start.')); };
      (async () => {
        const gen = JSON.parse(await (await modelFile(m.spec, 'generation_config.json')).text());
        const eos = ([] as number[]).concat(gen.eos_token_id ?? []);
        lm.worker.postMessage({ type: 'open', id: m.spec.id, backend: m.backend, ortBase: new URL(assetUrl('vendor/ort/'), location.href).href, model: m.spec.files[0].path, tokenizer: 'tokenizer.json', config: 'config.json', kvType: 'float32', eos });
      })().catch(reject);
    });
  }
  run(prompt: string, onText: (t: string) => void): Promise<{ text: string; tokens: number; seconds: number }> {
    return new Promise((resolve, reject) => {
      this.worker.onmessage = (e) => {
        const d = e.data;
        if (d.type === 'text') onText(d.text);
        else if (d.type === 'done') { onText(d.text); resolve(d); }
        else if (d.type === 'error') reject(new Error(d.error));
      };
      this.worker.postMessage({ type: 'run', prompt, maxNew: 400 });
    });
  }
  cancel() { this.worker.postMessage({ type: 'cancel' }); }
  close() { this.worker.terminate(); }
}

export default function AskDocuments() {
  const embedModel = useModel(EMBED);
  const [mode, setMode] = useState<Mode>('search');
  const [local, setLocal] = useState<Local>('small');
  const llm = useModel(LOCAL[local]);
  const [profiles] = useState<Profile[]>(() => loadProfiles());
  const [profileId, setProfileId] = useState(() => profiles[0]?.id ?? '');
  const profile = profiles.find((p) => p.id === profileId);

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
  const lm = useRef<LocalModel | null>(null);
  const abort = useRef<AbortController | null>(null);
  useEffect(() => () => { session.current?.close(); lm.current?.close(); docs.forEach((d) => URL.revokeObjectURL(d.url)); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const openEmbedder = async () => {
    session.current ??= await ModelSession.open(embedModel.spec, embedModel.backend!);
    tok.current ??= new WordPiece(JSON.parse(await (await modelFile(embedModel.spec, 'tokenizer.json')).text()));
    return { s: session.current, t: tok.current };
  };

  /** Embeds new passages and adds them to the index. */
  const index = async (items: { doc: number; texts: { where: Omit<Passage, 'text'>; text: string; lines?: number[] }[] }[]) => {
    const fresh = items.flatMap((d) => d.texts.flatMap((t) => chunk(t.text, t.where, t.lines)));
    if (!fresh.length) return;
    const t0 = performance.now();
    const { s, t } = await openEmbedder();
    setBusy(`Indexing ${fresh.length} passages…`);
    const v = await embed(s, t, fresh.map((p) => p.text), (n) => setProgress(n / fresh.length));
    setPassages((cur) => [...cur, ...fresh]);
    setVecs((cur) => [...cur, ...v]);
    setIndexInfo(`Indexed ${fresh.length} passages in ${((performance.now() - t0) / 1000).toFixed(1)} s.`);
  };

  const add = async (files: File[]) => {
    setError('');
    const ok = files.filter((f) => /\.(pdf|txt|md|markdown|text|csv|json|html?)$/i.test(f.name) || f.type === 'application/pdf' || f.type.startsWith('text/'));
    if (!ok.length) { setError('Choose PDF, text or Markdown files.'); return; }
    try {
      const base = docs.length;
      const newDocs: Doc[] = [];
      const items: typeof pendingText = [];
      for (const [k, f] of ok.entries()) {
        const docId = base + k;
        setBusy(`Reading ${f.name}…`); setProgress(0);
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
          newDocs.push({ name: f.name, url: URL.createObjectURL(f), pdf: data, pages: pdf.numPages, scanned });
          items.push({ doc: docId, texts });
        } else {
          const text = await f.text();
          newDocs.push({ name: f.name, url: URL.createObjectURL(f), pages: 0, scanned: [] });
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
  const providerKey = profile ? getKey(profile.id) : '';
  const canAnswer = mode === 'search' || (mode === 'local' ? llm.status === 'ready' : !!profile && (profile.keyless || !!providerKey));

  const ask = async (e: FormEvent) => {
    e.preventDefault();
    const q = question.trim();
    if (!q || !ready) return;
    setError(''); setAnswer(''); setAnswerInfo(''); setAsked(q);
    try {
      const { s, t } = await openEmbedder();
      const [qv] = await embed(s, t, [q]);
      const found = rank(qv, q, passages, vecs, mode === 'search' ? 8 : 5);
      setHits(found);
      if (mode === 'search') return;
      setAnswering(true);
      const prompt = userPrompt(q, found, names);
      if (mode === 'local') {
        if (lm.current?.id !== llm.spec.id) {
          lm.current?.close(); lm.current = null;
          setAnswerInfo('Starting the answer model…');
          lm.current = await LocalModel.open(llm);
        }
        setAnswerInfo('');
        const r = await lm.current.run(chatPrompt(SYSTEM, prompt), setAnswer);
        setAnswerInfo(`${r.tokens} words and pieces in ${r.seconds.toFixed(1)} s, on this device`);
      } else if (profile) {
        abort.current = new AbortController();
        let text = '';
        await streamChat({
          profile, key: providerKey, model: profile.model, system: SYSTEM, params: { maxTokens: 800, temperature: 0.2 },
          messages: [{ id: uid(), parent: null, role: 'user', text: prompt, at: Date.now() }],
          signal: abort.current.signal, onText: (d) => { text += d; setAnswer(text); },
        });
        setAnswerInfo(`Answered by ${profile.name}${profile.model ? ` (${profile.model})` : ''}`);
      }
    } catch (err) {
      if ((err as Error).name !== 'AbortError') setError((err as Error).message);
    }
    setAnswering(false);
  };

  const stop = () => { lm.current?.cancel(); abort.current?.abort(); };
  const host = (() => { try { return profile ? new URL(profile.baseUrl).host : ''; } catch { return profile?.baseUrl ?? ''; } })();
  const sourceHref = (p: Passage) => {
    const d = docs[p.doc];
    return d.pdf && p.page ? `${d.url}#page=${p.page}` : d.url;
  };

  return (
    <Stack>
      <Panel className="stack">
        <ModelPanel model={embedModel} />
      </Panel>

      <Dropzone accept="application/pdf,.pdf,.txt,.md,.markdown,text/plain,text/markdown" onFiles={add}>
        {docs.length ? <>{docs.length} document{docs.length > 1 ? 's' : ''} added: drop more, or <u>browse</u></> : <>Drop PDFs, text or Markdown files, or <u>browse</u></>}
      </Dropzone>
      {error && <ErrorText>{error}</ErrorText>}
      {busy && (
        <div className="stack">
          <Meter value={progress} label="Progress" />
          <Note aria-live="polite">{busy}</Note>
        </div>
      )}

      {docs.length > 0 && (
        <Panel className="stack">
          <ul className="ask-docs" aria-label="Documents">
            {docs.map((d) => <li key={d.url}>{d.name}{d.pages ? ` · ${d.pages} page${d.pages === 1 ? '' : 's'}` : ''}</li>)}
          </ul>
          {indexInfo && <Note className="muted small" data-testid="ask-indexed">{indexInfo}</Note>}
          {embedModel.status !== 'ready' && <Note>Download the search model above to index your documents.</Note>}
          {docs.map((d, i) => d.pdf && d.scanned.length > 0 && embedModel.status === 'ready' && (
            <Suspense key={d.url} fallback={null}>
              <Note>{d.name}:</Note>
              <OcrFallback data={d.pdf} pages={d.scanned} onText={(page, text) => { void ocrText(i, page, text); }} />
            </Suspense>
          ))}
        </Panel>
      )}

      <Panel className="stack">
        <Segmented<Mode> label="Answer with" value={mode} onChange={setMode} options={[{ value: 'search', label: 'Search only' }, { value: 'local', label: 'AI on this device' }, { value: 'provider', label: 'Your AI provider' }]} />
        {mode === 'search' && <Note>Shows the passages that best match your question, with the page each is on. Nothing else to download.</Note>}
        {mode === 'local' && (
          <>
            <Segmented<Local> label="Answer model" value={local} onChange={setLocal} options={[{ value: 'small', label: 'Small (faster)' }, { value: 'better', label: 'Better (needs a good GPU)' }]} />
            <Note>{local === 'small'
              ? 'A small language model that writes a short answer from the matching passages. Fast with WebGPU; on the processor alone it is slow.'
              : 'A larger model that gives better answers. Needs WebGPU with 16-bit support, as recent Macs and desktop GPUs have.'}</Note>
            <ModelPanel model={llm} />
          </>
        )}
        {mode === 'provider' && (
          profiles.length ? (
            <>
              <Row>
                <Fixed width={300}>
                  <Field label="Provider (set up in AI Chat)" htmlFor="ask-profile">
                    <select id="ask-profile" value={profileId} onChange={(e) => setProfileId(e.target.value)}>
                      {profiles.map((p) => <option key={p.id} value={p.id}>{p.name}{p.model ? ` · ${p.model}` : ''}</option>)}
                    </select>
                  </Field>
                </Fixed>
              </Row>
              <p className="net-note" data-testid="network-note">
                Sends your question and the few matching passages (not your files) to <b>{host}</b>, straight from your browser. Nothing else is sent.
              </p>
              {profile && !profile.keyless && !providerKey && <Note>Add this provider’s key in <a href={toolsConfig().href({ tool: 'ai-chat' })}>AI Chat</a> first.</Note>}
            </>
          ) : (
            <Note>Set up a provider (your own key, or a local server) in <a href={toolsConfig().href({ tool: 'ai-chat' })}>AI Chat</a>, then come back.</Note>
          )
        )}
      </Panel>

      <form className="stack" onSubmit={ask}>
        <Field label="Your question" htmlFor="ask-q">
          <input id="ask-q" type="text" value={question} onChange={(e) => setQuestion(e.target.value)} placeholder="What does it say about…" disabled={!ready} autoComplete="off" />
        </Field>
        <Row>
          <Button type="submit" variant="primary" icon="search" disabled={!ready || !question.trim() || answering || !canAnswer}>{mode === 'search' ? 'Search' : 'Ask'}</Button>
          {answering && <Button onClick={stop}>Stop</Button>}
        </Row>
        {!ready && <Note>Add documents (and the search model) to ask about them.</Note>}
      </form>

      {asked && (hits.length > 0 || answer) && (
        <Panel result className="stack" data-testid="ask-result">
          {mode !== 'search' && (
            <div className="stack" aria-live="polite" data-testid="ask-answer">
              {answer ? <ChatMarkdown text={answer} /> : answering && <Note>Thinking…</Note>}
              {answerInfo && <Note className="muted small">{answerInfo}</Note>}
            </div>
          )}
          <h3 className="ask-h">{mode === 'search' ? 'Best matches' : 'Sources'}</h3>
          <ol className="ask-sources" data-testid="ask-sources">
            {hits.map((h, i) => (
              <li key={i}>
                <a href={sourceHref(h.passage)} target="_blank" rel="noopener">{placeOf(h.passage, names[h.passage.doc])}</a>
                <p className="ask-snippet">{highlight(h.passage.text, asked).map((part, j) => (part.hit ? <mark key={j}>{part.text}</mark> : <span key={j}>{part.text}</span>))}</p>
              </li>
            ))}
          </ol>
        </Panel>
      )}
    </Stack>
  );
}
