// Find Personal Info (TOOL-120): finds personal data in text or a PDF (names, emails, phone
// numbers, addresses, card and bank numbers, ID numbers, IP addresses, keys and passwords) and
// redacts it. Patterns (with checksums) work right away; a small name recognition model, once
// downloaded, adds names, places and organizations. For a PDF, "Send to Redact PDF" opens it with
// boxes over every finding, and Redact PDF removes the content for real when it saves.
import { useEffect, useMemo, useRef, useState } from 'react';
import ModelPanel from '../../components/ModelPanel';
import { Button, Checkbox, CopyButton, Dropzone, SampleButton, ErrorText, Field, Note, Panel, Row, Segmented, Stack, Warning, downloadBlob } from '../../components/ds';
import { toolsConfig } from '../../config';
import { ModelSession, useModel } from '../../lib/ai-runtime';
import { modelFile } from '../../lib/ai-models';
import { openInTool } from '../../lib/handoff';
import { baseName, openPdf, type PdfHandle } from '../../lib/pdf';
import {
  KINDS, capitalized, entities, findPatternsIn, lowercaseNames, merge, redactText, tag, windows, type Finding, type Kind, type Style,
} from '../../lib/pii';
import { boxText, findMatches, pageText, type Box } from '../../lib/redact';
import { WordPiece } from '../../lib/tokenizers';
import { MARKS, tu } from '../../components/ui';
import { list, messages } from '../../i18n';
import en from '../../i18n/en/find-personal-info';

const t = messages('find-personal-info', en);

const MODEL = 'ner-v1';
const TEXT_TYPES = /\.(txt|md|markdown|csv|tsv|json|log|xml|html?|ya?ml|ini|env|conf|cfg)$/i;

interface Part { page: number; text: string; findings: Finding[] }
interface Source { name: string; pdf?: { file: File; doc: PdfHandle } }

const key = (p: number, f: Finding) => `${p}:${f.start}:${f.end}`;


/**
 * Made up: example.com, a 555-01xx phone number and a test card number. In English on every page,
 * because the tool looks for English words ("Name:", "Dear").
 */
const SAMPLE = `Hi team,

A new customer signed up today. Their details are below.

Name: Maria Lopez
Email: maria.lopez@example.com
Phone: (555) 010-0142
Address: 42 Example Street, Springfield, IL 62704
Card: 4111 1111 1111 1111

Dear Maria, thanks for joining. Maria asked us to call her after 5 pm.

Best,
Dr. Sam Patel`;

export default function FindPersonalInfo() {
  /** What the tool finds is in English, so every other page has to say so, before and next to the result. */
  const english = toolsConfig().language === 'en';
  const model = useModel(MODEL);
  const [text, setText] = useState('');
  const [source, setSource] = useState<Source | null>(null);
  const [parts, setParts] = useState<Part[] | null>(null);
  const [kinds, setKinds] = useState<Set<Kind>>(() => new Set(KINDS.filter((k) => k.on).map((k) => k.kind)));
  /** The results on screen came from a scan without the model, so names may be missing. */
  const [noModel, setNoModel] = useState(false);
  /** Pages of the PDF with no text in them: nothing on them was scanned. */
  const [unread, setUnread] = useState<number[]>([]);
  const [off, setOff] = useState<Set<string>>(new Set());
  const [style, setStyle] = useState<Style>('label');
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const session = useRef<ModelSession | null>(null);
  const tok = useRef<WordPiece | null>(null);
  useEffect(() => () => session.current?.close(), []);
  useEffect(() => () => { void source?.pdf?.doc.close(); }, [source]);

  /** The model's findings in `t` (names, places, organizations), or none if it isn't downloaded. */
  const modelFind = async (t: string): Promise<Finding[]> => {
    if (model.status !== 'ready') return [];
    session.current ??= await ModelSession.open(model.spec, model.backend!);
    tok.current ??= new WordPiece(JSON.parse(await (await modelFile(model.spec, 'tokenizer.json')).text()));
    const s = session.current, tk = tok.current;
    const pass = async (v: string) => {
      const out: Finding[] = [];
      const todo = windows(v, 800);
      for (let w = todo.shift(); w; w = todo.shift()) {
        const [a, b] = w;
        const { ids, offsets } = tk.encodeWithOffsets(v.slice(a, b), 512);
        const n = ids.length;
        // Full: the end of this piece (long numbers, symbols) may be cut off, so read it in halves.
        if (n >= 512 && b - a > 1) {
          const space = v.lastIndexOf(' ', (a + b) >> 1), cut = space > a ? space : (a + b) >> 1;
          todo.unshift([a, cut], [cut, b]);
          continue;
        }
        const r = await s.run({
          input_ids: { type: 'int64', dims: [1, n], data: BigInt64Array.from(ids, (x) => BigInt(x)) },
          attention_mask: { type: 'int64', dims: [1, n], data: new BigInt64Array(n).fill(1n) },
        }, [s.outputs[0]]);
        out.push(...entities(r[s.outputs[0]].data as Float32Array, offsets, v.slice(a, b), undefined, a));
      }
      return out;
    };
    const cap = capitalized(t);
    return [...await pass(t), ...(cap !== t ? lowercaseNames(await pass(cap), t) : [])];
  };

  const scan = async (pages: { page: number; text: string }[]) => {
    setError(''); setOff(new Set());
    try {
      const out: Part[] = [];
      const patterns = findPatternsIn(pages.map((p) => p.text));
      for (const [i, p] of pages.entries()) {
        setBusy(pages.length > 1 ? t('scanningPage', { page: i + 1, total: pages.length }) : t('scanning'));
        out.push({ ...p, findings: merge([...patterns[i], ...await modelFind(p.text)]) });
      }
      setParts(out);
      setNoModel(model.status !== 'ready');
    } catch (e) {
      setError(t('cantScan', { reason: (e as Error).message }));
      session.current?.close(); session.current = null;
    }
    setBusy('');
  };

  const open = async (files: File[]) => {
    const f = files[0];
    if (!f) return;
    setError(''); setParts(null); setUnread([]);
    try {
      if (f.type === 'application/pdf' || /\.pdf$/i.test(f.name)) {
        const doc = await openPdf(await f.arrayBuffer());
        const pages: { page: number; text: string }[] = [];
        for (let p = 1; p <= doc.numPages; p++) pages.push({ page: p, text: await pageText(doc, p, true) });
        setSource({ name: f.name, pdf: { file: f, doc } });
        setText('');
        if (!pages.some((p) => p.text.trim())) { setError(t('noText')); return; }
        setUnread(pages.filter((p) => !p.text.trim()).map((p) => p.page));
        await scan(pages);
      } else if (f.type.startsWith('text/') || TEXT_TYPES.test(f.name)) {
        const own = await f.text();
        setSource({ name: f.name }); setText(own);
        await scan([{ page: 0, text: own }]);
      } else setError(t('wrongType', { name: f.name }));
    } catch (e) {
      setError(/password/i.test(String(e)) ? t('locked') : t('cantRead', { name: f.name }));
    }
  };

  const active = (p: number, f: Finding) => kinds.has(f.kind) && !off.has(key(p, f));
  const shown = useMemo(() => (parts ?? []).map((p) => ({ ...p, findings: p.findings.filter((f) => kinds.has(f.kind)) })), [parts, kinds]);
  const count = shown.reduce((n, p) => n + p.findings.filter((f) => !off.has(key(p.page, f))).length, 0);
  const byKind = useMemo(() => {
    const m = new Map<Kind, number>();
    for (const p of parts ?? []) for (const f of p.findings) m.set(f.kind, (m.get(f.kind) ?? 0) + 1);
    return m;
  }, [parts]);
  const redacted = useMemo(() => (parts ?? []).map((p) => redactText(p.text, p.findings.filter((f) => active(p.page, f)), style)).join('\n\n'), [parts, kinds, off, style]); // eslint-disable-line react-hooks/exhaustive-deps

  const toggle = (k: string) => setOff((s) => { const n = new Set(s); if (n.has(k)) n.delete(k); else n.add(k); return n; });

  const sendToRedact = async () => {
    const pdf = source?.pdf;
    if (!pdf || !parts) return;
    setBusy(t('placing')); setError('');
    try {
      const pages: Record<number, Omit<Box, 'id'>[]> = {};
      let missing = 0;
      for (const p of parts) {
        const chosen = p.findings.filter((f) => active(p.page, f));
        if (!chosen.length) continue;
        const here = pages[p.page] = [] as Omit<Box, 'id'>[];
        const add = (boxes: Box[]) => { for (const { x, y, w, h } of boxes) if (!here.some((o) => Math.abs(o.x - x) + Math.abs(o.y - y) + Math.abs(o.w - w) + Math.abs(o.h - h) < 0.002)) here.push({ x, y, w, h }); };
        // Every part of each finding, on every line it is on.
        for (const boxes of await boxText(pdf.doc, p.page, chosen.map((f) => [f.start, f.end]))) { if (!boxes.length) missing++; add(boxes); }
        // And the same text wherever else it is on the page.
        for (const s of new Set(chosen.map((f) => p.text.slice(f.start, f.end)))) add(await findMatches(pdf.doc, p.page, s));
      }
      const boxList = new File([JSON.stringify({ pages })], `${baseName(pdf.file.name)}.redact.json`, { type: 'application/json' });
      await openInTool('redact-pdf', toolsConfig().href({ tool: 'redact-pdf' }), [pdf.file, boxList]);
      if (missing) setError(t('notLocated', { n: missing }));
    } catch (e) { setError(t('cantPlace', { reason: (e as Error).message })); }
    setBusy('');
  };

  const rescan = () => (source?.pdf ? scan(parts?.map(({ page, text }) => ({ page, text })) ?? []) : scan([{ page: 0, text }]));

  return (
    <Stack>
      <Panel className="stack">
        <ModelPanel model={model} />
        {model.status !== 'ready' && (
          <Warning data-testid="pi-no-model">
            {t.rich('noModel', MARKS)}
          </Warning>
        )}
        {!english && <Warning data-testid="pi-languages">{t.rich('languages', MARKS)}</Warning>}
      </Panel>
      <Dropzone accept=".pdf,application/pdf,text/*,.md,.csv,.json,.log" multiple={false} onFiles={open}>
        {source ? t.rich('dropAnother', MARKS, { name: source.name }) : t.rich('drop', MARKS)}
      </Dropzone>
      {!source?.pdf && (
        <Field label={t('paste')} htmlFor="pi-text">
          <textarea id="pi-text" rows={8} value={text} onChange={(e) => { setText(e.target.value); setSource(null); setParts(null); setUnread([]); }} placeholder={t('pasteHint')} />
          {!text && <SampleButton onClick={() => { setText(SAMPLE); setSource(null); setParts(null); }} />}
        </Field>
      )}
      <Row>
        <Button variant="primary" icon="search" onClick={rescan} disabled={!!busy || (!text.trim() && !source?.pdf)}>{t('find')}</Button>
      </Row>
      {busy && <Note className="muted small" aria-live="polite">{busy}</Note>}
      {error && <ErrorText>{error}</ErrorText>}

      {parts && unread.length > 0 && (
        <Warning data-testid="pi-unread">
          {t.rich('unread', MARKS, { n: unread.length, pages: list(unread.map(String)) })}
        </Warning>
      )}
      {parts && (
        <>
          <fieldset className="pi-kinds">
            <legend>{t('what')}</legend>
            {KINDS.map((k) => (
              <Checkbox key={k.kind} label={t('kindCount', { kind: t(`kind-${k.kind}`), count: byKind.get(k.kind) ?? 0 })} checked={kinds.has(k.kind)}
                onChange={() => setKinds((s) => { const n = new Set(s); if (n.has(k.kind)) n.delete(k.kind); else n.add(k.kind); return n; })} />
            ))}
          </fieldset>
          <Note aria-live="polite" data-testid="pi-count">{count ? t('toRedact', { n: count }) : t('nothing')}</Note>
          <ul className="pi-list" aria-label={t('findings')}>
            {shown.flatMap((p) => p.findings.map((f) => (
              <li key={key(p.page, f)}>
                <Checkbox checked={!off.has(key(p.page, f))} onChange={() => toggle(key(p.page, f))}
                  label={<><span className={`pi-tag pi-${f.kind}`}>{tag(f.kind)}</span> <mark className={`pi-${f.kind}`}>{p.text.slice(f.start, f.end)}</mark> <span className="muted small">{p.page ? t('onPage', { rule: t(`rule-${f.rule}`), page: p.page }) : t(`rule-${f.rule}`)}</span></>} />
              </li>
            )))}
          </ul>
          {!english && <Warning data-testid="pi-check-language">{t.rich('languagesCheck', MARKS)}</Warning>}
          {noModel && (['name', 'place', 'organization'] as const).some((k) => kinds.has(k)) && (
            <Warning data-testid="pi-check-names">
              {t.rich('checkNames', MARKS)}
              {model.status === 'ready' && <div><Button onClick={rescan} disabled={!!busy}>{t('scanAgain')}</Button></div>}
            </Warning>
          )}
          {source?.pdf ? (
            <>
              <Row>
                <Button variant="primary" icon="pdf" onClick={sendToRedact} disabled={!!busy || !count}>{t('send')}</Button>
                <Button onClick={() => downloadBlob(new Blob([redacted], { type: 'text/plain' }), t('fileName', { name: baseName(source.name) }))} disabled={!count}>{t('downloadText')}</Button>
              </Row>
              <Note className="muted small">{t('redactPdf')}</Note>
            </>
          ) : (
            <>
              <Row align="end">
                <Segmented<Style> label={t('replaceWith')} value={style} onChange={setStyle} options={[{ value: 'label', label: t('styleLabel') }, { value: 'block', label: '█████' }]} />
                <CopyButton text={redacted} label={t('copyText')} className="btn wraps" />
                <Button icon="download" onClick={() => downloadBlob(new Blob([redacted], { type: 'text/plain' }), t('fileName', { name: source ? baseName(source.name) : t('pasted') }))}>{tu('download')}</Button>
              </Row>
              <Field label={t('redacted')} htmlFor="pi-out">
                <textarea id="pi-out" rows={8} readOnly value={redacted} data-testid="pi-out" />
              </Field>
            </>
          )}
        </>
      )}
      <Note className="muted small">{t('about')}</Note>
    </Stack>
  );
}
