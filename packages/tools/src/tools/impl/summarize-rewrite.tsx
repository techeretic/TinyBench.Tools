// Summarize & Rewrite (TOOL-113): one-click summaries, rewrites, grammar fixes, emails, posts and
// action items, from a language model on this device or the user's own provider. Long texts are
// handled part by part. Rewrites can be shown as a word diff of the change.
import { useEffect, useMemo, useRef, useState } from 'react';
import ChatMarkdown from '../../components/ChatMarkdown';
import ListenButton from '../../components/ListenButton';
import { dropNote, LlmSettings, useLlm } from '../../components/LlmEngine';
import { Button, Checkbox, CopyButton, Dropzone, ErrorText, Field, Meter, Note, Panel, Row, Segmented, Stack } from '../../components/ds';
import { ACTIONS, SYSTEM, action, maxTokens, promptFor, split, tidy, words, type ActionId } from '../../lib/rewrite';
import { diffWords } from '../../lib/diff';
import { openPdf } from '../../lib/pdf';
import { itemsToText, type TextItem } from '../../lib/pdf-text';
import { fixed } from '../../lib/bytes';
import { toolsConfig } from '../../config';
import { MARKS, tu } from '../../components/ui';
import { messages } from '../../i18n';
import en from '../../i18n/en/summarize-rewrite';

const t = messages('summarize-rewrite', en);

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
        const all = pages.join('\n\n').trim();
        if (!all) { setError(t('noText')); return; }
        setText(all);
      } else if (/\.(txt|md|markdown|text|csv|html?)$/i.test(f.name) || f.type.startsWith('text/')) {
        let all = await f.text();
        if (/\.html?$/i.test(f.name) || f.type === 'text/html') all = new DOMParser().parseFromString(all, 'text/html').body.innerText;
        setText(all.trim());
      } else { setError(t('wrongType')); return; }
      setFileNote(t('read', { name: f.name }));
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
      const gen = (user: string, budget: number, onText: (s: string) => void) => llm.generate({ system: SYSTEM, user, maxTokens: budget, onText });
      let last: { info: string; by?: string } = { info: '' };
      if (parts.length === 1) {
        const r = await gen(promptFor(a, input), maxTokens(a, input), (s) => setOut(tidy(s)));
        last = r;
        setOut(tidy(r.text));
      } else if (a.edit) {
        // A change to the text itself: change it part by part, in order.
        const done: string[] = [];
        for (const [i, p] of parts.entries()) {
          setStep({ n: i + 1, of: parts.length });
          const r = await gen(promptFor(a, p), maxTokens(a, p), (s) => setOut([...done, tidy(s)].join('\n\n')));
          done.push(tidy(r.text)); last = r;
          setOut(done.join('\n\n'));
          if (stopped.current) break;
        }
      } else {
        // Anything else: note the key points of each part, then work from the notes.
        const notes: string[] = [];
        const note = action('bullets');
        for (const [i, p] of parts.entries()) {
          setStep({ n: i + 1, of: parts.length + 1 });
          const r = await gen(promptFor(note, p), maxTokens(note, p), (s) => setOut(`${t('readingPart', { n: i + 1, total: parts.length })}\n\n${tidy(s)}`));
          notes.push(tidy(r.text));
          if (stopped.current) break;
        }
        if (!stopped.current) {
          setStep({ n: parts.length + 1, of: parts.length + 1 });
          const joined = notes.join('\n');
          const r = await gen(`${promptFor(a, joined)}\n\n(The text above is the key points of a longer document, ${n} words in ${parts.length} parts.)`, maxTokens(a, joined), (s) => setOut(tidy(s)));
          last = r;
          setOut(tidy(r.text));
        }
      }
      const secs = (performance.now() - t0) / 1000;
      const all = { n: parts.length, seconds: fixed(secs, 1) };
      setInfo(stopped.current ? t('stopped') : parts.length === 1 ? last.info : last.by ? t('partsBy', { ...all, provider: last.by }) : t('parts', all));
    } catch (e) {
      setError((e as Error).message);
    }
    setStep(null); setBusy(false);
  };
  const stop = () => { stopped.current = true; llm.stop(); };

  const a = act ? action(act) : null;
  const diff = useMemo(() => (a?.edit && !busy && out ? diffWords(source, out) : null), [a, busy, out, source]);
  const changed = diff?.filter((p) => p.t !== ' ').length ?? 0;
  const groups = ['summarize', 'rewrite', 'turnInto'] as const;

  return (
    <Stack>
      <Panel className="stack">
        <Segmented label={t('use')} value={llm.engine} onChange={llm.setEngine} options={[{ value: 'local', label: t('local') }, { value: 'provider', label: t('provider') }]} />
        <LlmSettings llm={llm} id="sr" sends={t('sends')} />
        {toolsConfig().language !== 'en' && <Note data-testid="sr-english">{t('english')}</Note>}
      </Panel>

      <Field label={t('yourText')} htmlFor="sr-text" hint={n ? t('words', { n }) : undefined}>
        <textarea id="sr-text" rows={10} value={text} onChange={(e) => { setText(e.target.value); setFileNote(''); }} placeholder={t('placeholder')} />
      </Field>
      <Row align="center">
        <Dropzone accept="application/pdf,.pdf,.txt,.md,.markdown,.html,.htm,text/plain,text/markdown,text/html" onFiles={open} multiple={false} note={dropNote(llm.engine === 'provider')}>
          {t.rich('drop', MARKS)}
        </Dropzone>
        {!text && <Button compact onClick={() => setText(t('sample'))}>{t('trySample')}</Button>}
      </Row>
      {fileNote && <Note className="muted small">{fileNote}</Note>}

      <div className="sr-actions" data-testid="sr-actions">
        {groups.map((g) => (
          <fieldset key={g} className="sr-group">
            <legend>{t(g)}</legend>
            <Row>
              {ACTIONS.filter((x) => x.group === g).map((x) => (
                <Button key={x.id} compact active={act === x.id} disabled={busy || !text.trim() || !llm.ready} onClick={() => run(x.id)}>{t(x.id)}</Button>
              ))}
            </Row>
          </fieldset>
        ))}
      </div>
      {!llm.ready && <Note>{llm.engine === 'local' ? t('needModel') : t('needProvider')}</Note>}
      {error && <ErrorText>{error}</ErrorText>}

      {act && (out || busy) && (
        <Panel result className="stack" data-testid="sr-result">
          <Row align="center" spaced>
            <h3 className="sr-h">{t(act)}</h3>
            <Row align="center">
              {busy ? <Button onClick={stop}>{tu('stop')}</Button> : out && <><CopyButton text={out} /><ListenButton text={out} /></>}
            </Row>
          </Row>
          {step && <Meter value={(step.n - 1) / step.of} label={t('part', { n: step.n, total: step.of })} />}
          <div aria-live="polite" data-testid="sr-output">
            {out ? (diff && showDiff
              ? <p className="sr-diff" data-testid="sr-diff">{diff.map((p, i) => (p.t === '+' ? <ins key={i}>{p.text}</ins> : p.t === '-' ? <del key={i}>{p.text}</del> : <span key={i}>{p.text}</span>))}</p>
              : <ChatMarkdown text={out} />)
              : <Note>{llm.engine === 'local' ? t('startingModel') : t('waiting')}</Note>}
          </div>
          {diff && <Checkbox label={t('changes', { n: changed })} checked={showDiff} onChange={(e) => setShowDiff(e.target.checked)} />}
          {info && <Note className="muted small" data-testid="sr-info">{info}</Note>}
          {!busy && out && <Row><Button compact onClick={() => { setText(out); setAct(null); setOut(''); }}>{t('useAsText')}</Button></Row>}
        </Panel>
      )}
      <Note className="muted small">{t('mistakes')}</Note>
    </Stack>
  );
}
