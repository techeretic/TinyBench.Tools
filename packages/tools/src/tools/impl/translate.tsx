// Translate (TOOL-114): text, or a .txt, .md, .srt or .vtt file, between English and Spanish,
// French, German, Hindi or Japanese, on the device. One small model per language pair, downloaded
// when first needed; other pairs go through English. Subtitles keep their timing exactly, and
// Markdown keeps its code and markup.
import { stripTags } from '../../lib/strip-tags';
import { useEffect, useMemo, useRef, useState } from 'react';
import ListenButton from '../../components/ListenButton';
import ModelPanel from '../../components/ModelPanel';
import { Button, CopyButton, Dropzone, SampleButton, ErrorText, Field, Grid2, Meter, Note, Panel, Row, Segmented, Stack, Warning, downloadBlob } from '../../components/ds';
import { useModel, type ModelState } from '../../lib/ai-runtime';
import { assetUrl, toolsConfig } from '../../config';
import { fixed } from '../../lib/bytes';
import { MARKS, tu } from '../../components/ui';
import { languageName, messages } from '../../i18n';
import { errorText } from '../../i18n/error-text';
import en from '../../i18n/en/translate';
import {
  LANGS, buildSubtitles, detect, markdownPieces, modelId, parseSubtitles, plainPieces, relines, route, sentences,
  type Lang, type Pair, type Piece,
} from '../../lib/translate';

const t = messages('translate', en);

type Kind = 'text' | 'md' | 'srt' | 'vtt';
interface Doc { name: string; kind: Kind; text: string }

/** The models for one route, downloaded on demand. Keyed by route, so its hooks start fresh. */
function RouteModels({ pairs, onReady }: { pairs: Pair[]; onReady: (ok: boolean) => void }) {
  const a = useModel(modelId(pairs[0]));
  const b = useModel(modelId(pairs[1] ?? pairs[0]));
  const models: ModelState[] = pairs.length > 1 ? [a, b] : [a];
  const ready = models.every((m) => m.status === 'ready');
  useEffect(() => onReady(ready), [ready, onReady]);
  return (
    <div className="stack">
      {pairs.length > 1 && <Note>{t('through')}</Note>}
      {models.map((m) => <ModelPanel key={m.spec.id} model={m} />)}
    </div>
  );
}

/** The translation models, in a worker. */
class Translator {
  private worker = new Worker(new URL('../../lib/mt.worker.ts', import.meta.url), { type: 'module' });
  key = '';
  open(ids: string[]): Promise<void> {
    this.key = ids.join('+');
    return new Promise((resolve, reject) => {
      this.worker.onmessage = (e) => { if (e.data.type === 'opened') resolve(); else if (e.data.type === 'error') reject(new Error(errorText(e.data.error))); };
      this.worker.onerror = (e) => reject(new Error(e.message || t('notStarted')));
      this.worker.postMessage({ type: 'open', ids, ortBase: new URL(assetUrl('vendor/ort/'), location.href).href });
    });
  }
  run(texts: string[], onPiece: (i: number, text: string) => void): Promise<{ seconds: number; cancelled: boolean }> {
    return new Promise((resolve, reject) => {
      this.worker.onmessage = (e) => {
        const d = e.data;
        if (d.type === 'piece') onPiece(d.index, d.text);
        else if (d.type === 'done') resolve(d);
        else if (d.type === 'error') reject(new Error(errorText(d.error)));
      };
      this.worker.postMessage({ type: 'run', texts });
    });
  }
  cancel() { this.worker.postMessage({ type: 'cancel' }); }
  close() { this.worker.terminate(); }
}

/** A document's pieces, with each piece to translate split into sentences. */
function prepare(doc: Doc): { parts: Piece[]; cueLines?: number[] } {
  if (doc.kind === 'srt' || doc.kind === 'vtt') {
    const { cues } = parseSubtitles(doc.text);
    // One piece per cue (its lines joined), so a sentence split over two lines reads as one.
    return { parts: cues.map((c) => ({ keep: !c.text.trim(), text: stripTags(c.text).replace(/\s*\n\s*/g, ' ').trim() })), cueLines: cues.map((c) => c.text.split('\n').length) };
  }
  const pieces = doc.kind === 'md' ? markdownPieces(doc.text) : plainPieces(doc.text);
  return { parts: pieces.flatMap((p) => (p.keep ? [p] : sentences(p.text).map((s) => ({ keep: false, text: s })))) };
}

const kindOf = (name: string): Kind | null => {
  const ext = name.toLowerCase().split('.').pop();
  return ext === 'srt' ? 'srt' : ext === 'vtt' ? 'vtt' : ext === 'md' || ext === 'markdown' ? 'md' : ext === 'txt' || ext === 'text' ? 'text' : null;
};

const SAMPLE = 'The north trail reopened in spring after repairs to the bridge. The path is dry, the signs are new, and the view from the ridge is worth the climb. Bring water: there is no shop on the way.';

/** The page's own language to start with, where there are models for it. An English page starts with Spanish. */
const firstTarget = (page: string): Lang => LANGS.find((l) => l === page && l !== 'en') ?? 'es';

export default function Translate() {
  const pageLanguage = toolsConfig().language;
  const [from, setFrom] = useState<Lang | 'auto'>('auto');
  const [to, setTo] = useState<Lang>(() => firstTarget(pageLanguage));
  const [mode, setMode] = useState<'text' | 'file'>('text');
  const [input, setInput] = useState('');
  const [doc, setDoc] = useState<Doc | null>(null);
  const [output, setOutput] = useState('');
  const [result, setResult] = useState<{ name: string; blob: Blob } | null>(null);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [info, setInfo] = useState('');
  const [error, setError] = useState('');
  const [ready, setReady] = useState(false);
  const tr = useRef<Translator | null>(null);
  useEffect(() => () => tr.current?.close(), []);

  const source = mode === 'text' ? input : doc?.text ?? '';
  const detected = useMemo(() => (from === 'auto' ? detect(source) : null), [from, source]);
  /** Portuguese is recognized, but there is no model for it. */
  const src = from === 'auto' ? detected : from;
  const known = LANGS.find((l) => l === src) ?? null;
  const pairs = known ? route(known, to) : null;
  const same = src === to;

  const swap = () => {
    if (!known) return;
    setFrom(to); setTo(known);
    if (mode === 'text' && output) { setInput(output); setOutput(''); }
  };

  const openFile = async (files: File[]) => {
    const f = files[0];
    if (!f) return;
    setError(''); setResult(null); setOutput('');
    const kind = kindOf(f.name);
    if (!kind) { setError(t('wrongType')); return; }
    setDoc({ name: f.name, kind, text: await f.text() });
  };

  const run = async () => {
    if (!pairs || !pairs.length || busy) return;
    const d: Doc = mode === 'text' ? { name: 'text', kind: 'text', text: input } : doc!;
    if (!d.text.trim()) return;
    setBusy(true); setError(''); setInfo(''); setOutput(''); setResult(null); setProgress(0);
    try {
      const ids = pairs.map(modelId);
      if (tr.current?.key !== ids.join('+')) {
        tr.current?.close();
        tr.current = new Translator();
        setInfo(t('starting'));
        await tr.current.open(ids);
        setInfo('');
      }
      const { parts, cueLines } = prepare(d);
      const todo = parts.map((p, i) => (p.keep || !p.text.trim() ? -1 : i)).filter((i) => i >= 0);
      const done = parts.map((p) => (p.keep ? p.text : ''));
      // Keep each piece's spacing: the model returns the words only.
      const spaced = (orig: string, words: string) => `${orig.match(/^\s*/)![0]}${words}${orig.match(/\s*$/)![0]}`;
      const assemble = () => {
        if (cueLines) {
          const { cues, tail, eol } = parseSubtitles(d.text);
          return buildSubtitles(cues.map((c, i) => ({ head: c.head, text: done[i] ? relines(done[i], cueLines[i]) : c.text })), tail, eol, d.text);
        }
        return done.join('');
      };
      const r = await tr.current.run(todo.map((i) => parts[i].text.trim()), (k, text) => {
        const i = todo[k];
        done[i] = cueLines ? text : spaced(parts[i].text, text);
        setProgress((k + 1) / todo.length);
        if (mode === 'text' || k % 5 === 4 || k === todo.length - 1) setOutput(assemble());
      });
      const out = assemble();
      setOutput(out);
      if (mode === 'file') {
        const base = d.name.replace(/\.[^.]+$/, ''), ext = d.name.split('.').pop();
        const type = d.kind === 'vtt' ? 'text/vtt' : d.kind === 'srt' ? 'application/x-subrip' : d.kind === 'md' ? 'text/markdown' : 'text/plain';
        setResult({ name: `${base}.${to}.${ext}`, blob: new Blob([out], { type: `${type};charset=utf-8` }) });
      }
      setInfo(r.cancelled ? t('stopped') : t('done', { n: todo.length, seconds: fixed(r.seconds, 1) }));
    } catch (e) {
      setError((e as Error).message); setInfo('');
      tr.current?.close(); tr.current = null;
    }
    setBusy(false);
  };

  const langOptions = LANGS.map((l) => <option key={l} value={l}>{languageName(l)}</option>);

  return (
    <Stack>
      <Panel className="stack">
        {pageLanguage !== 'en' && (LANGS.some((l) => l === pageLanguage)
          ? <Note data-testid="tr-languages">{t.rich('languages', MARKS)}</Note>
          : <Warning data-testid="tr-languages">{t.rich('languages', MARKS)}</Warning>)}
        <Row align="end">
          <Field label={t('from')} htmlFor="tr-from">
            <select id="tr-from" value={from} onChange={(e) => setFrom(e.target.value as Lang | 'auto')}>
              <option value="auto">{detected ? t('detected', { language: languageName(detected) }) : t('detect')}</option>
              {langOptions}
            </select>
          </Field>
          <Button compact onClick={swap} disabled={!known} aria-label={t('swap')}>⇄</Button>
          <Field label={t('to')} htmlFor="tr-to">
            <select id="tr-to" value={to} onChange={(e) => setTo(e.target.value as Lang)}>{langOptions}</select>
          </Field>
        </Row>
        {same && <Note>{t('same', { language: languageName(to) })}</Note>}
        {src && !same && !pairs && <Note>{t('unavailable', { from: languageName(src), to: languageName(to) })}</Note>}
        {pairs && pairs.length > 0 && <RouteModels key={pairs.join('+')} pairs={pairs} onReady={setReady} />}
      </Panel>

      <Segmented label={t('translate')} value={mode} onChange={(m) => { setMode(m); setOutput(''); setResult(null); setInfo(''); }} options={[{ value: 'text', label: t('text') }, { value: 'file', label: t('aFile') }]} />

      {mode === 'text' ? (
        <Grid2 top>
          <Field label={src ? t('textIn', { language: languageName(src) }) : t('text')} htmlFor="tr-in">
            <textarea id="tr-in" rows={10} value={input} onChange={(e) => setInput(e.target.value)} placeholder={t('typeHere')} />
            {!input && <SampleButton onClick={() => setInput(SAMPLE)} />}
          </Field>
          <Field label={t('translation', { language: languageName(to) })} htmlFor="tr-out">
            <textarea id="tr-out" rows={10} value={output} readOnly placeholder={t('appearsHere')} data-testid="tr-output" />
          </Field>
        </Grid2>
      ) : (
        <>
          <Dropzone accept=".txt,.md,.markdown,.srt,.vtt,text/plain,text/markdown,text/vtt" multiple={false} onFiles={openFile}>
            {doc ? t.rich('dropAnother', MARKS, { name: doc.name }) : t.rich('drop', MARKS)}
          </Dropzone>
          {doc && <Note className="muted small">{t(doc.kind === 'srt' || doc.kind === 'vtt' ? 'subtitlesKept' : doc.kind === 'md' ? 'markdownKept' : 'textKept')}</Note>}
        </>
      )}

      <Row>
        <Button variant="primary" icon="translate" onClick={run} disabled={busy || !ready || !pairs?.length || !source.trim()}>{t('translate')}</Button>
        {busy && <Button onClick={() => tr.current?.cancel()}>{tu('stop')}</Button>}
        {mode === 'text' && output && !busy && <><CopyButton text={output} /><ListenButton text={output} /></>}
      </Row>
      {busy && <Meter value={progress} label={t('translating')} />}
      {error && <ErrorText>{error}</ErrorText>}
      {info && <Note className="muted small" aria-live="polite" data-testid="tr-info">{info}</Note>}

      {mode === 'file' && output && (
        <Panel result className="stack" data-testid="tr-result">
          <pre className="tr-preview" tabIndex={0} aria-label={t('translatedFile')}>{output}</pre>
          {result && <Row><Button variant="primary" icon="download" className="wraps" onClick={() => downloadBlob(result.blob, result.name)}>{tu('downloadAs', { format: result.name })}</Button></Row>}
        </Panel>
      )}
      <Note className="muted small">{t('about')}</Note>
    </Stack>
  );
}
