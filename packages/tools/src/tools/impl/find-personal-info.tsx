// Find Personal Info (TOOL-120): finds personal data in text or a PDF (names, emails, phone
// numbers, addresses, card and bank numbers, ID numbers, IP addresses, keys and passwords) and
// redacts it. Patterns (with checksums) work right away; a small name recognition model, once
// downloaded, adds names, places and organizations. For a PDF, "Send to Redact PDF" opens it with
// boxes over every finding, and Redact PDF removes the content for real when it saves.
import { useEffect, useMemo, useRef, useState } from 'react';
import ModelPanel from '../../components/ModelPanel';
import { Button, Checkbox, CopyButton, Dropzone, SampleButton, ErrorText, Field, Note, Panel, Row, Segmented, Stack, Warning, downloadBlob } from '../../components/ds';
import { toolsConfig } from '../../config';
import { list } from '../../i18n';
import { ModelSession, useModel } from '../../lib/ai-runtime';
import { modelFile } from '../../lib/ai-models';
import { openInTool } from '../../lib/handoff';
import { baseName, openPdf, type PdfHandle } from '../../lib/pdf';
import {
  KINDS, LABEL, capitalized, entities, findPatternsIn, lowercaseNames, merge, redactText, windows, type Finding, type Kind, type Style,
} from '../../lib/pii';
import { boxText, findMatches, pageText, type Box } from '../../lib/redact';
import { WordPiece } from '../../lib/tokenizers';

const MODEL = 'ner-v1';
const TEXT_TYPES = /\.(txt|md|markdown|csv|tsv|json|log|xml|html?|ya?ml|ini|env|conf|cfg)$/i;

interface Part { page: number; text: string; findings: Finding[] }
interface Source { name: string; pdf?: { file: File; doc: PdfHandle } }

const key = (p: number, f: Finding) => `${p}:${f.start}:${f.end}`;


/** Made up: example.com, a 555-01xx phone number and a test card number. */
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
        setBusy(pages.length > 1 ? `Scanning page ${i + 1} of ${pages.length}…` : 'Scanning…');
        out.push({ ...p, findings: merge([...patterns[i], ...await modelFind(p.text)]) });
      }
      setParts(out);
      setNoModel(model.status !== 'ready');
    } catch (e) {
      setError(`Couldn’t scan: ${(e as Error).message}`);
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
        if (!pages.some((p) => p.text.trim())) { setError('This PDF has no text layer (it may be scanned). Make it searchable with Make PDF Searchable first, or draw boxes in Redact PDF.'); return; }
        setUnread(pages.filter((p) => !p.text.trim()).map((p) => p.page));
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
    setBusy('Placing boxes…'); setError('');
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
      if (missing) setError(`${missing} ${missing === 1 ? 'finding' : 'findings'} couldn’t be located on the page; box ${missing === 1 ? 'it' : 'them'} by hand in Redact PDF.`);
    } catch (e) { setError(`Couldn’t place the boxes: ${(e as Error).message}`); }
    setBusy('');
  };

  const rescan = () => (source?.pdf ? scan(parts?.map(({ page, text: t }) => ({ page, text: t })) ?? []) : scan([{ page: 0, text }]));

  return (
    <Stack>
      <Panel className="stack">
        <ModelPanel model={model} />
        {model.status !== 'ready' && (
          <Warning data-testid="pi-no-model">
            <b>Without the model, names can be missed.</b> Only names after a label, greeting or title (“Name:”, “Dear”, “Dr.”) are found, and the same names elsewhere in the text. To look for names, places and organizations everywhere, download the model first. Emails, phone, card and ID numbers, addresses and keys don’t need it.
          </Warning>
        )}
      </Panel>
      <Dropzone accept=".pdf,application/pdf,text/*,.md,.csv,.json,.log" multiple={false} onFiles={open}>
        {source ? <>{source.name}: drop another, or <u>browse</u></> : <>Drop a PDF or text file, or <u>browse</u></>}
      </Dropzone>
      {!source?.pdf && (
        <Field label="Or paste text" htmlFor="pi-text">
          <textarea id="pi-text" rows={8} value={text} onChange={(e) => { setText(e.target.value); setSource(null); setParts(null); setUnread([]); }} placeholder="Paste an email, a form, a chat log, a config file…" />
          {!text && <SampleButton onClick={() => { setText(SAMPLE); setSource(null); setParts(null); }} />}
        </Field>
      )}
      <Row>
        <Button variant="primary" icon="search" onClick={rescan} disabled={!!busy || (!text.trim() && !source?.pdf)}>Find personal info</Button>
      </Row>
      {busy && <Note className="muted small" aria-live="polite">{busy}</Note>}
      {error && <ErrorText>{error}</ErrorText>}

      {parts && unread.length > 0 && (
        <Warning data-testid="pi-unread">
          <b>{unread.length === 1 ? `Page ${unread[0]} has no text, so it wasn’t checked.` : `Pages ${list(unread.map(String))} have no text, so they weren’t checked.`}</b> A scanned page is a picture: personal information on it is not found and gets no box. Run the file through Make PDF Searchable first, or draw boxes by hand in Redact PDF.
        </Warning>
      )}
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
          {noModel && (['name', 'place', 'organization'] as const).some((k) => kinds.has(k)) && (
            <Warning data-testid="pi-check-names">
              <b>Check for names before you share this.</b> This scan ran without the name recognition model, so names, places and organizations may still be in the text.
              {model.status === 'ready' && <div><Button onClick={rescan} disabled={!!busy}>Scan again with the model</Button></div>}
            </Warning>
          )}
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
