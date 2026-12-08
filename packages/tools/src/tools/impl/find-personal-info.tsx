// Find Personal Info (TOOL-120): finds personal data in text or a PDF (names, emails, phone
// numbers, addresses, card and bank numbers, ID numbers, IP addresses, keys and passwords) and
// redacts it. Patterns (with checksums) work right away; a small name recognition model, once
// downloaded, adds names, places and organizations. For a PDF, "Send to Redact PDF" opens it with
// boxes over every finding, and Redact PDF removes the content for real when it saves.
import { useEffect, useMemo, useRef, useState } from 'react';
import ModelPanel from '../../components/ModelPanel';
import { Button, Checkbox, CopyButton, Dropzone, ErrorText, Field, Note, Panel, Row, Segmented, Stack, downloadBlob } from '../../components/ds';
import { toolsConfig } from '../../config';
import { ModelSession, useModel } from '../../lib/ai-runtime';
import { modelFile } from '../../lib/ai-models';
import { openInTool } from '../../lib/handoff';
import { baseName, openPdf, type PdfHandle } from '../../lib/pdf';
import {
  KINDS, LABEL, capitalized, entities, findPatterns, lowercaseNames, merge, redactText, windows, type Finding, type Kind, type Style,
} from '../../lib/pii';
import { findMatches, pageText, type Box } from '../../lib/redact';
import { WordPiece } from '../../lib/tokenizers';

const MODEL = 'ner-v1';
const TEXT_TYPES = /\.(txt|md|markdown|csv|tsv|json|log|xml|html?|ya?ml|ini|env|conf|cfg)$/i;

interface Part { page: number; text: string; findings: Finding[] }
interface Source { name: string; pdf?: { file: File; doc: PdfHandle } }

const key = (p: number, f: Finding) => `${p}:${f.start}:${f.end}`;

export default function FindPersonalInfo() {
  const model = useModel(MODEL);
  const [text, setText] = useState('');
  const [source, setSource] = useState<Source | null>(null);
  const [parts, setParts] = useState<Part[] | null>(null);
  const [kinds, setKinds] = useState<Set<Kind>>(() => new Set(KINDS.filter((k) => k.on).map((k) => k.kind)));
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
      for (const [a, b] of windows(v, 800)) {
        const { ids, offsets } = tk.encodeWithOffsets(v.slice(a, b), 512);
        const n = ids.length;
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
      for (const [i, p] of pages.entries()) {
        setBusy(pages.length > 1 ? `Scanning page ${i + 1} of ${pages.length}…` : 'Scanning…');
        out.push({ ...p, findings: merge([...findPatterns(p.text), ...await modelFind(p.text)]) });
      }
      setParts(out);
    } catch (e) {
      setError(`Couldn’t scan: ${(e as Error).message}`);
      session.current?.close(); session.current = null;
    }
    setBusy('');
  };

  const open = async (files: File[]) => {
    const f = files[0];
    if (!f) return;
    setError(''); setParts(null);
    try {
      if (f.type === 'application/pdf' || /\.pdf$/i.test(f.name)) {
        const doc = await openPdf(await f.arrayBuffer());
        const pages: { page: number; text: string }[] = [];
        for (let p = 1; p <= doc.numPages; p++) pages.push({ page: p, text: await pageText(doc, p, true) });
        setSource({ name: f.name, pdf: { file: f, doc } });
        setText('');
        if (!pages.some((p) => p.text.trim())) { setError('This PDF has no text layer (it may be scanned). Make it searchable with Image to Text first, or draw boxes in Redact PDF.'); return; }
        await scan(pages);
      } else if (f.type.startsWith('text/') || TEXT_TYPES.test(f.name)) {
        const t = await f.text();
        setSource({ name: f.name }); setText(t);
        await scan([{ page: 0, text: t }]);
      } else setError(`Choose a PDF or a text file (${f.name} is neither).`);
    } catch (e) {
      setError(/password/i.test(String(e)) ? 'This PDF is password-protected. Remove the password first with Unlock PDF.' : `Couldn’t read ${f.name}.`);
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
    setBusy('Placing boxes…');
    try {
      const pages: Record<number, Omit<Box, 'id'>[]> = {};
      let missing = 0;
      for (const p of parts) {
        const seen = new Set<string>();
        for (const f of p.findings) {
          if (!active(p.page, f)) continue;
          const s = p.text.slice(f.start, f.end);
          if (seen.has(s)) continue;
          seen.add(s);
          let boxes = await findMatches(pdf.doc, p.page, s);
          // Text split across lines or runs: box its distinctive words one by one.
          if (!boxes.length) {
            for (const w of s.split(/\s+/).filter((w) => w.length > 1 && /[\dA-Z@]/.test(w))) boxes = boxes.concat(await findMatches(pdf.doc, p.page, w));
          }
          if (!boxes.length) missing++;
          (pages[p.page] ??= []).push(...boxes.map(({ x, y, w, h }) => ({ x, y, w, h })));
        }
      }
      const list = new File([JSON.stringify({ pages })], `${baseName(pdf.file.name)}.redact.json`, { type: 'application/json' });
      await openInTool('redact-pdf', toolsConfig().href({ tool: 'redact-pdf' }), [pdf.file, list]);
      if (missing) setError(`${missing} ${missing === 1 ? 'finding' : 'findings'} couldn’t be located on the page; box ${missing === 1 ? 'it' : 'them'} by hand in Redact PDF.`);
    } catch (e) { setError(`Couldn’t place the boxes: ${(e as Error).message}`); }
    setBusy('');
  };

  return (
    <Stack>
      <Panel className="stack">
        <ModelPanel model={model} />
        {model.status !== 'ready' && <Note className="muted small">Without the model, emails, numbers, addresses, keys and labeled names are still found. The model adds names, places and organizations anywhere in the text.</Note>}
      </Panel>
      <Dropzone accept=".pdf,application/pdf,text/*,.md,.csv,.json,.log" multiple={false} onFiles={open}>
        {source ? <>{source.name}: drop another, or <u>browse</u></> : <>Drop a PDF or text file, or <u>browse</u></>}
      </Dropzone>
      {!source?.pdf && (
        <Field label="Or paste text" htmlFor="pi-text">
          <textarea id="pi-text" rows={8} value={text} onChange={(e) => { setText(e.target.value); setSource(null); setParts(null); }} placeholder="Paste an email, a form, a chat log, a config file…" />
        </Field>
      )}
      <Row>
        <Button variant="primary" icon="search" onClick={() => (source?.pdf ? scan(parts?.map(({ page, text: t }) => ({ page, text: t })) ?? []) : scan([{ page: 0, text }]))} disabled={!!busy || (!text.trim() && !source?.pdf)}>Find personal info</Button>
      </Row>
      {busy && <Note className="muted small" aria-live="polite">{busy}</Note>}
      {error && <ErrorText>{error}</ErrorText>}

      {parts && (
        <>
          <fieldset className="pi-kinds">
            <legend>What to redact</legend>
            {KINDS.map((k) => (
              <Checkbox key={k.kind} label={`${k.label} (${byKind.get(k.kind) ?? 0})`} checked={kinds.has(k.kind)}
                onChange={() => setKinds((s) => { const n = new Set(s); if (n.has(k.kind)) n.delete(k.kind); else n.add(k.kind); return n; })} />
            ))}
          </fieldset>
          <Note aria-live="polite" data-testid="pi-count">{count ? `${count} ${count === 1 ? 'item' : 'items'} to redact. Untick any you want to keep.` : 'No personal information found in the chosen categories.'}</Note>
          <ul className="pi-list" aria-label="Findings">
            {shown.flatMap((p) => p.findings.map((f) => (
              <li key={key(p.page, f)}>
                <Checkbox checked={!off.has(key(p.page, f))} onChange={() => toggle(key(p.page, f))}
                  label={<><span className={`pi-tag pi-${f.kind}`}>{LABEL[f.kind]}</span> <mark className={`pi-${f.kind}`}>{p.text.slice(f.start, f.end)}</mark> <span className="muted small">{f.note}{p.page ? `, page ${p.page}` : ''}</span></>} />
              </li>
            )))}
          </ul>
          {source?.pdf ? (
            <>
              <Row>
                <Button variant="primary" icon="pdf" onClick={sendToRedact} disabled={!!busy || !count}>Send to Redact PDF</Button>
                <Button onClick={() => downloadBlob(new Blob([redacted], { type: 'text/plain' }), `${baseName(source.name)}-redacted.txt`)} disabled={!count}>Download redacted text</Button>
              </Row>
              <Note className="muted small">Redact PDF opens with a box over each item. Check them, then save: pages with boxes are rebuilt so the text underneath is really gone, not just covered.</Note>
            </>
          ) : (
            <>
              <Row align="end">
                <Segmented<Style> label="Replace with" value={style} onChange={setStyle} options={[{ value: 'label', label: '[LABEL]' }, { value: 'block', label: '█████' }]} />
                <CopyButton text={redacted} label="Copy redacted text" />
                <Button icon="download" onClick={() => downloadBlob(new Blob([redacted], { type: 'text/plain' }), `${source ? baseName(source.name) : 'text'}-redacted.txt`)}>Download</Button>
              </Row>
              <Field label="Redacted text" htmlFor="pi-out">
                <textarea id="pi-out" rows={8} readOnly value={redacted} data-testid="pi-out" />
              </Field>
            </>
          )}
        </>
      )}
      <Note className="muted small">Everything runs on this device: your text and files are never uploaded. Automatic detection can miss things, so read the result before sharing it.</Note>
    </Stack>
  );
}
