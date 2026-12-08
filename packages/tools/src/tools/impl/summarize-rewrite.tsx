// Summarize & Rewrite (TOOL-113): one-click summaries, rewrites, grammar fixes, emails, posts and
// action items, from a language model on this device or the user's own provider. Long texts are
// handled part by part. Rewrites can be shown as a word diff of the change.
import { useEffect, useMemo, useRef, useState } from 'react';
import ChatMarkdown from '../../components/ChatMarkdown';
import ListenButton from '../../components/ListenButton';
import { LlmSettings, useLlm } from '../../components/LlmEngine';
import { Button, Checkbox, CopyButton, Dropzone, ErrorText, Field, Meter, Note, Panel, Row, Segmented, Stack } from '../../components/ds';
import { ACTIONS, SYSTEM, action, maxTokens, promptFor, split, tidy, words, type ActionId } from '../../lib/rewrite';
import { diffWords } from '../../lib/diff';
import { openPdf } from '../../lib/pdf';
import { itemsToText, type TextItem } from '../../lib/pdf-text';

const SAMPLE = `Hi team, quick update on the office move. The movers are booked for Friday the 14th, starting at 8 am, so please have your desks packed by Thursday evening. Maria will hand out boxes and labels on Monday. IT needs a list of everyone's monitors and docks by Wednesday so they can set up the new desks over the weekend. The new office has fewer meeting rooms, so we're trialling a booking system from the 17th; Sam will send the link. Parking is not included in the new lease, but there's a public garage two blocks away and we're looking into a discount. Let me know if you have questions.`;

/** Most words per part: what a small model handles well in one go; providers take much more. */
const PART = { local: 1500, provider: 12000 } as const;

export default function SummarizeRewrite() {
  const llm = useLlm();
  const [text, setText] = useState('');
  const [fileNote, setFileNote] = useState('');
  const [act, setAct] = useState<ActionId | null>(null);
  const [out, setOut] = useState('');
  const [source, setSource] = useState('');
  const [busy, setBusy] = useState(false);
  const [step, setStep] = useState<{ n: number; of: number } | null>(null);
  const [info, setInfo] = useState('');
  const [error, setError] = useState('');
  const [showDiff, setShowDiff] = useState(true);
  const stopped = useRef(false);
  useEffect(() => () => llm.stop(), []); // eslint-disable-line react-hooks/exhaustive-deps

  const n = words(text);

  const open = async (files: File[]) => {
    const f = files[0];
    if (!f) return;
    setError(''); setFileNote('');
    try {
      if (f.type === 'application/pdf' || /\.pdf$/i.test(f.name)) {
        const pdf = await openPdf(await f.arrayBuffer());
        const pages: string[] = [];
        for (let i = 1; i <= pdf.numPages; i++) {
          const page = await pdf.getPage(i);
          pages.push(itemsToText((await page.getTextContent()).items.filter((x) => 'str' in x) as TextItem[]));
          page.cleanup();
        }
        await pdf.close();
        const t = pages.join('\n\n').trim();
        if (!t) { setError('This PDF has no text layer (it may be a scan). Run it through OCR first, then paste the text here.'); return; }
        setText(t);
      } else if (/\.(txt|md|markdown|text|csv|html?)$/i.test(f.name) || f.type.startsWith('text/')) {
        let t = await f.text();
        if (/\.html?$/i.test(f.name) || f.type === 'text/html') t = new DOMParser().parseFromString(t, 'text/html').body.innerText;
        setText(t.trim());
      } else { setError('Choose a PDF, text, Markdown or HTML file.'); return; }
      setFileNote(`Read ${f.name}.`);
    } catch (e) { setError((e as Error).message); }
  };

  const run = async (id: ActionId) => {
    const a = action(id);
    const input = text.trim();
    if (!input || busy) return;
    setAct(id); setOut(''); setInfo(''); setError(''); setSource(input); setBusy(true);
    stopped.current = false;
    const t0 = performance.now();
    try {
      const parts = split(input, PART[llm.engine]);
      const gen = (user: string, budget: number, onText: (t: string) => void) => llm.generate({ system: SYSTEM, user, maxTokens: budget, onText });
      let last = '';
      if (parts.length === 1) {
        const r = await gen(promptFor(a, input), maxTokens(a, input), (t) => setOut(tidy(t)));
        last = r.info;
        setOut(tidy(r.text));
      } else if (a.edit) {
        // A change to the text itself: change it part by part, in order.
        const done: string[] = [];
        for (const [i, p] of parts.entries()) {
          setStep({ n: i + 1, of: parts.length });
          const r = await gen(promptFor(a, p), maxTokens(a, p), (t) => setOut([...done, tidy(t)].join('\n\n')));
          done.push(tidy(r.text)); last = r.info;
          setOut(done.join('\n\n'));
          if (stopped.current) break;
        }
      } else {
        // Anything else: note the key points of each part, then work from the notes.
        const notes: string[] = [];
        const note = action('bullets');
        for (const [i, p] of parts.entries()) {
          setStep({ n: i + 1, of: parts.length + 1 });
          const r = await gen(promptFor(note, p), maxTokens(note, p), (t) => setOut(`Reading part ${i + 1} of ${parts.length}…\n\n${tidy(t)}`));
          notes.push(tidy(r.text));
          if (stopped.current) break;
        }
        if (!stopped.current) {
          setStep({ n: parts.length + 1, of: parts.length + 1 });
          const joined = notes.join('\n');
          const r = await gen(`${promptFor(a, joined)}\n\n(The text above is the key points of a longer document, ${n} words in ${parts.length} parts.)`, maxTokens(a, joined), (t) => setOut(tidy(t)));
          last = r.info;
          setOut(tidy(r.text));
        }
      }
      const secs = (performance.now() - t0) / 1000;
      setInfo(stopped.current ? 'Stopped.' : parts.length > 1 ? `${parts.length} parts, ${secs.toFixed(1)} s in all. ${last.replace(/^\d+ words and pieces in [\d.]+ s, /, '')}` : last);
    } catch (e) {
      setError((e as Error).message);
    }
    setStep(null); setBusy(false);
  };
  const stop = () => { stopped.current = true; llm.stop(); };

  const a = act ? action(act) : null;
  const diff = useMemo(() => (a?.edit && !busy && out ? diffWords(source, out) : null), [a, busy, out, source]);
  const changed = diff?.filter((p) => p.t !== ' ').length ?? 0;
  const groups = ['Summarize', 'Rewrite', 'Turn into'] as const;

  return (
    <Stack>
      <Panel className="stack">
        <Segmented label="Use" value={llm.engine} onChange={llm.setEngine} options={[{ value: 'local', label: 'AI on this device' }, { value: 'provider', label: 'Your AI provider' }]} />
        <LlmSettings llm={llm} id="sr" sends="the text you work on" />
      </Panel>

      <Field label="Your text" htmlFor="sr-text" hint={n ? `${n.toLocaleString()} words` : undefined}>
        <textarea id="sr-text" rows={10} value={text} onChange={(e) => { setText(e.target.value); setFileNote(''); }} placeholder="Paste an article, notes, an email, a report…" />
      </Field>
      <Row align="center">
        <Dropzone accept="application/pdf,.pdf,.txt,.md,.markdown,.html,.htm,text/plain,text/markdown,text/html" onFiles={open} multiple={false}>
          Or drop a PDF, text or Markdown file, or <u>browse</u>
        </Dropzone>
        {!text && <Button compact onClick={() => setText(SAMPLE)}>Try a sample</Button>}
      </Row>
      {fileNote && <Note className="muted small">{fileNote}</Note>}

      <div className="sr-actions" data-testid="sr-actions">
        {groups.map((g) => (
          <fieldset key={g} className="sr-group">
            <legend>{g}</legend>
            <Row>
              {ACTIONS.filter((x) => x.group === g).map((x) => (
                <Button key={x.id} compact active={act === x.id} disabled={busy || !text.trim() || !llm.ready} onClick={() => run(x.id)}>{x.label}</Button>
              ))}
            </Row>
          </fieldset>
        ))}
      </div>
      {!llm.ready && <Note>{llm.engine === 'local' ? 'Download the model above to start.' : 'Choose a provider above to start.'}</Note>}
      {error && <ErrorText>{error}</ErrorText>}

      {act && (out || busy) && (
        <Panel result className="stack" data-testid="sr-result">
          <Row align="center" spaced>
            <h3 className="sr-h">{a!.label}</h3>
            <Row align="center">
              {busy ? <Button onClick={stop}>Stop</Button> : out && <><CopyButton text={out} /><ListenButton text={out} /></>}
            </Row>
          </Row>
          {step && <Meter value={(step.n - 1) / step.of} label={`Part ${step.n} of ${step.of}`} />}
          <div aria-live="polite" data-testid="sr-output">
            {out ? (diff && showDiff
              ? <p className="sr-diff" data-testid="sr-diff">{diff.map((p, i) => (p.t === '+' ? <ins key={i}>{p.text}</ins> : p.t === '-' ? <del key={i}>{p.text}</del> : <span key={i}>{p.text}</span>))}</p>
              : <ChatMarkdown text={out} />)
              : <Note>{llm.engine === 'local' ? 'Starting the model…' : 'Waiting for the provider…'}</Note>}
          </div>
          {diff && <Checkbox label={`Show changes (${changed} ${changed === 1 ? 'change' : 'changes'})`} checked={showDiff} onChange={(e) => setShowDiff(e.target.checked)} />}
          {info && <Note className="muted small" data-testid="sr-info">{info}</Note>}
          {!busy && out && <Row><Button compact onClick={() => { setText(out); setAct(null); setOut(''); }}>Use as the new text</Button></Row>}
        </Panel>
      )}
      <Note className="muted small">AI can make mistakes: check names, numbers and dates before you send anything.</Note>
    </Stack>
  );
}
