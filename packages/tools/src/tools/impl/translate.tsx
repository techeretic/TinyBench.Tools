// Translate (TOOL-114): text, or a .txt, .md, .srt or .vtt file, between English and Spanish,
// French, German, Hindi or Japanese, on the device. One small model per language pair, downloaded
// when first needed; other pairs go through English. Subtitles keep their timing exactly, and
// Markdown keeps its code and markup.
import { stripTags } from '../../lib/strip-tags';
import { useEffect, useMemo, useRef, useState } from 'react';
import ListenButton from '../../components/ListenButton';
import ModelPanel from '../../components/ModelPanel';
import { Button, CopyButton, Dropzone, ErrorText, Field, Grid2, Meter, Note, Panel, Row, Segmented, Stack, downloadBlob } from '../../components/ds';
import { useModel, type ModelState } from '../../lib/ai-runtime';
import { assetUrl } from '../../config';
import {
  LANGS, buildSubtitles, detect, langName, markdownPieces, modelId, parseSubtitles, plainPieces, relines, route, sentences,
  type Lang, type Pair, type Piece,
} from '../../lib/translate';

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
      {pairs.length > 1 && <Note>There’s no direct model for this pair, so the text goes through English: two models, each downloaded once.</Note>}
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
      this.worker.onmessage = (e) => { if (e.data.type === 'opened') resolve(); else if (e.data.type === 'error') reject(new Error(e.data.error)); };
      this.worker.onerror = (e) => reject(new Error(e.message || 'The translation model could not start.'));
      this.worker.postMessage({ type: 'open', ids, ortBase: new URL(assetUrl('vendor/ort/'), location.href).href });
    });
  }
  run(texts: string[], onPiece: (i: number, text: string) => void): Promise<{ seconds: number; cancelled: boolean }> {
    return new Promise((resolve, reject) => {
      this.worker.onmessage = (e) => {
        const d = e.data;
        if (d.type === 'piece') onPiece(d.index, d.text);
        else if (d.type === 'done') resolve(d);
        else if (d.type === 'error') reject(new Error(d.error));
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

export default function Translate() {
  const [from, setFrom] = useState<Lang | 'auto'>('auto');
  const [to, setTo] = useState<Lang>('es');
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
  const src: Lang | null = from === 'auto' ? detected : from;
  const pairs = src ? route(src, to) : null;
  const same = src === to;

  const swap = () => {
    if (!src) return;
    setFrom(to); setTo(src);
    if (mode === 'text' && output) { setInput(output); setOutput(''); }
  };

  const openFile = async (files: File[]) => {
    const f = files[0];
    if (!f) return;
    setError(''); setResult(null); setOutput('');
    const kind = kindOf(f.name);
    if (!kind) { setError('Choose a .txt, .md, .srt or .vtt file.'); return; }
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
        setInfo('Starting the translation model…');
        await tr.current.open(ids);
        setInfo('');
      }
      const { parts, cueLines } = prepare(d);
      const todo = parts.map((p, i) => (p.keep || !p.text.trim() ? -1 : i)).filter((i) => i >= 0);
      const done = parts.map((p) => (p.keep ? p.text : ''));
      // Keep each piece's spacing: the model returns the words only.
      const spaced = (orig: string, t: string) => `${orig.match(/^\s*/)![0]}${t}${orig.match(/\s*$/)![0]}`;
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
      setInfo(r.cancelled ? 'Stopped.' : `${todo.length} ${todo.length === 1 ? 'piece' : 'pieces'} in ${r.seconds.toFixed(1)} s, on this device.`);
    } catch (e) {
      setError((e as Error).message); setInfo('');
      tr.current?.close(); tr.current = null;
    }
    setBusy(false);
  };

  const langOptions = LANGS.map((l) => <option key={l.id} value={l.id}>{l.name}</option>);

  return (
    <Stack>
      <Panel className="stack">
        <Row align="end">
          <Field label="From" htmlFor="tr-from">
            <select id="tr-from" value={from} onChange={(e) => setFrom(e.target.value as Lang | 'auto')}>
              <option value="auto">{detected ? `Detect (${langName(detected)})` : 'Detect the language'}</option>
              {langOptions}
            </select>
          </Field>
          <Button compact onClick={swap} disabled={!src} aria-label="Swap the languages">⇄</Button>
          <Field label="To" htmlFor="tr-to">
            <select id="tr-to" value={to} onChange={(e) => setTo(e.target.value as Lang)}>{langOptions}</select>
          </Field>
        </Row>
        {same && <Note>The text is already in {langName(to)}. Choose another language to translate to.</Note>}
        {src && !same && !pairs && <Note>{langName(src)} to {langName(to)} isn’t available yet.</Note>}
        {pairs && pairs.length > 0 && <RouteModels key={pairs.join('+')} pairs={pairs} onReady={setReady} />}
      </Panel>

      <Segmented label="Translate" value={mode} onChange={(m) => { setMode(m); setOutput(''); setResult(null); setInfo(''); }} options={[{ value: 'text', label: 'Text' }, { value: 'file', label: 'A file' }]} />

      {mode === 'text' ? (
        <Grid2 top>
          <Field label={src ? `Text (${langName(src)})` : 'Text'} htmlFor="tr-in">
            <textarea id="tr-in" rows={10} value={input} onChange={(e) => setInput(e.target.value)} placeholder="Type or paste text to translate" />
          </Field>
          <Field label={`Translation (${langName(to)})`} htmlFor="tr-out">
            <textarea id="tr-out" rows={10} value={output} readOnly placeholder="The translation appears here" data-testid="tr-output" />
          </Field>
        </Grid2>
      ) : (
        <>
          <Dropzone accept=".txt,.md,.markdown,.srt,.vtt,text/plain,text/markdown,text/vtt" multiple={false} onFiles={openFile}>
            {doc ? <>{doc.name}: drop another, or <u>browse</u></> : <>Drop a .txt, .md, .srt or .vtt file, or <u>browse</u></>}
          </Dropzone>
          {doc && <Note className="muted small">{doc.kind === 'srt' || doc.kind === 'vtt' ? 'Subtitles: cue numbers and timings stay exactly as they are; only the words are translated.' : doc.kind === 'md' ? 'Markdown: code, links and formatting stay as they are; only the words are translated.' : 'Text: line breaks stay as they are.'}</Note>}
        </>
      )}

      <Row>
        <Button variant="primary" icon="translate" onClick={run} disabled={busy || !ready || !pairs?.length || !source.trim()}>Translate</Button>
        {busy && <Button onClick={() => tr.current?.cancel()}>Stop</Button>}
        {mode === 'text' && output && !busy && <><CopyButton text={output} /><ListenButton text={output} /></>}
      </Row>
      {busy && <Meter value={progress} label="Translating" />}
      {error && <ErrorText>{error}</ErrorText>}
      {info && <Note className="muted small" aria-live="polite" data-testid="tr-info">{info}</Note>}

      {mode === 'file' && output && (
        <Panel result className="stack" data-testid="tr-result">
          <pre className="tr-preview" tabIndex={0} aria-label="Translated file">{output}</pre>
          {result && <Row><Button variant="primary" icon="download" onClick={() => downloadBlob(result.blob, result.name)}>Download {result.name}</Button></Row>}
        </Panel>
      )}
      <Note className="muted small">Translation models: OPUS-MT, University of Helsinki (Apache-2.0; English to German CC-BY-4.0). Machine translation can be wrong: check anything important.</Note>
    </Stack>
  );
}
