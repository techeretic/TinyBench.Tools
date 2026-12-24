// JSON Schema Validator & Generator (TOOL-131). See lib/json-schema.ts.
import { useEffect, useRef, useState } from 'react';
import { CopyButton, MARKS, Segmented } from '../../components/ui';
import { messages } from '../../i18n';
import en from '../../i18n/en/json-schema-validator';
import { Button, Checkbox, ErrorText, Field, Grid2, Note, OkText, Panel, Row, Stack } from '../../components/ds';
import { readText } from '../../lib/decode-text';
import { takeHandOff } from '../../lib/handoff';
import { parseExact } from '../../lib/json-exact';
import { useToolSlug } from '../../lib/tool-context';
import { declaredDraft, DRAFTS, GEN_DEFAULTS, generate, parseJson, validate, type Draft, type GenOptions, type Problem, type Reason } from '../../lib/json-schema';

const t = messages('json-schema-validator', en);

type Mode = 'validate' | 'generate';
/** For a choice, and inside a sentence. */
const draftLabel = (d: Draft) => (d === '07' ? t('draft7') : d);
const draftNumber = (d: Draft) => (d === '07' ? '7' : d);
type DraftChoice = 'auto' | Draft;

const SAMPLE_SCHEMA = `{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "type": "object",
  "properties": {
    "name": { "type": "string", "minLength": 1 },
    "email": { "type": "string", "format": "email" },
    "age": { "type": "integer", "minimum": 0 },
    "tags": { "type": "array", "items": { "type": "string" } }
  },
  "required": ["name", "email"],
  "additionalProperties": false
}`;
const SAMPLE_DATA = `{
  "name": "Ada",
  "email": "ada at example.com",
  "age": -1,
  "tags": ["math", 42]
}`;
const SAMPLE_GEN = `[
  { "id": 1, "name": "Ada", "email": "ada@example.com", "role": "admin", "joined": "2024-05-01T09:30:00Z" },
  { "id": 2, "name": "Grace", "email": "grace@example.com", "role": "user", "joined": "2024-06-12T14:00:00Z", "team": null },
  { "id": 3, "name": "Linus", "email": "linus@example.com", "role": "user", "joined": "2025-01-20T08:15:00Z" }
]`;

type Result = { state: 'idle' } | { state: 'busy' } | { state: 'error'; error: string; where: 'schema' | 'data' } | { state: 'done'; valid: boolean; problems: Problem[]; draft: Draft };

/** What "one of the following" is about, below it. A group with several parts needs all of them. */
function Options({ of }: { of: Reason }) {
  return (
    <ul>
      {of.options!.map((group, i) => (
        <li key={i}>
          {group.map((r, j) => (
            <div key={j}>{r.path !== of.path && <><code>{r.path || '/'}</code> </>}{r.message}{r.options && <Options of={r} />}</div>
          ))}
        </li>
      ))}
    </ul>
  );
}

export default function JsonSchemaTool() {
  const [mode, setMode] = useState<Mode>('validate');
  const [schema, setSchema] = useState(SAMPLE_SCHEMA);
  const [data, setData] = useState(SAMPLE_DATA);
  const [draft, setDraft] = useState<DraftChoice>('auto');
  const [formats, setFormats] = useState(true);
  const [result, setResult] = useState<Result>({ state: 'idle' });
  const [samples, setSamples] = useState(SAMPLE_GEN);
  const [each, setEach] = useState(true);
  const [gen, setGen] = useState<GenOptions>(GEN_DEFAULTS);
  const [title, setTitle] = useState('');
  const dataBox = useRef<HTMLTextAreaElement>(null);
  const slug = useToolSlug();

  // Files sent here by other tools: a schema, data to check, or samples to make a schema from.
  useEffect(() => {
    if (!slug) return;
    let live = true;
    takeHandOff(slug).then(async (files) => {
      const f = files?.find((x) => x.size < 5 * 1024 * 1024);
      if (!live || !f) return;
      const text = await readText(f);
      if (/^samples\b/i.test(f.name)) { setSamples(text); setMode('generate'); return; }
      let isSchema = /schema/i.test(f.name);
      try { const v = JSON.parse(text); isSchema ||= !!(v && typeof v === 'object' && '$schema' in v); } catch { /* shown as an error */ }
      if (isSchema) setSchema(text); else setData(text);
      setMode('validate');
    });
    return () => { live = false; };
  }, [slug]);

  const parsedSchema = parseJson(schema, 'schema');
  const detected = parsedSchema.ok ? declaredDraft(parsedSchema.value) : null;
  const useDraft: Draft = draft === 'auto' ? detected ?? '2020-12' : draft;

  // Validate as you type (after a short pause).
  useEffect(() => {
    if (mode !== 'validate') return;
    let live = true;
    const timer = setTimeout(async () => {
      const s = parseJson(schema, 'schema');
      if (!s.ok) return setResult({ state: 'error', error: s.error, where: 'schema' });
      const d = parseJson(data, 'data');
      if (!d.ok) return setResult({ state: 'error', error: d.error, where: 'data' });
      setResult({ state: 'busy' });
      try {
        const r = await validate(s.value, d.value, useDraft, { formats, asDraft: draft !== 'auto' }, data, d.tree);
        if (live) setResult({ state: 'done', ...r });
      } catch (e) { if (live) setResult({ state: 'error', error: (e as Error).message, where: 'schema' }); }
    }, 250);
    return () => { live = false; clearTimeout(timer); };
  }, [mode, schema, data, draft, useDraft, formats]);

  const jump = (p: Problem) => {
    const box = dataBox.current;
    if (!box || p.offset == null) return;
    box.focus();
    box.setSelectionRange(p.offset, p.offset + (p.length ?? 0));
    // Scroll the selection into view: put the caret's line near the top.
    const line = (p.line ?? 1) - 1;
    box.scrollTop = Math.max(0, line * parseFloat(getComputedStyle(box).lineHeight || '20') - 40);
  };

  // Generate.
  const parsedSamples = mode === 'generate' ? parseJson(samples, 'samples') : null;
  let generated = '', genError = '';
  if (parsedSamples) {
    if (!parsedSamples.ok) genError = parsedSamples.error;
    else {
      const v = parsedSamples.value;
      const list = each && Array.isArray(v) ? v : [v];
      generated = list.length ? JSON.stringify(generate(list, gen, title.trim()), null, 2) : '';
      if (!list.length) genError = t('noSamples');
    }
  }
  const isArray = parsedSamples?.ok && Array.isArray(parsedSamples.value);

  return (
    <Stack>
      <Segmented<Mode> label={t('mode')} value={mode} onChange={setMode} options={[{ value: 'validate', label: t('validate') }, { value: 'generate', label: t('generate') }]} />
      {mode === 'validate' ? (
        <>
          <Row>
            <Field label={t('draft')}>
              <Segmented<DraftChoice> label={t('draft')} value={draft} onChange={setDraft} options={[{ value: 'auto', label: t('auto', { draft: draftLabel(detected ?? '2020-12') }) }, ...DRAFTS.map((d) => ({ value: d.id, label: draftLabel(d.id) }))]} />
            </Field>
            <Checkbox label={t('formats')} checked={formats} onChange={(e) => setFormats(e.target.checked)} />
          </Row>
          <Grid2>
            <Field label={t('schema')} htmlFor="js-schema">
              <textarea id="js-schema" className="mono js-box" spellCheck={false} value={schema} onChange={(e) => setSchema(e.target.value)} aria-invalid={result.state === 'error' && result.where === 'schema'} />
            </Field>
            <Field label={t('data')} htmlFor="js-data">
              <textarea id="js-data" ref={dataBox} className="mono js-box" spellCheck={false} value={data} onChange={(e) => setData(e.target.value)} aria-invalid={result.state === 'error' && result.where === 'data'} />
            </Field>
          </Grid2>
          <div role="status" aria-live="polite" data-testid="js-result">
            {result.state === 'error' && <ErrorText>{result.error}</ErrorText>}
            {result.state === 'done' && result.valid && <OkText>{t('valid', { version: draftNumber(result.draft) })}</OkText>}
            {result.state === 'done' && !result.valid && (
              <Panel className="stack">
                <p className="js-bad">{t.rich('invalid', MARKS, { n: result.problems.length, version: draftNumber(result.draft) })}</p>
                <ol className="js-problems">
                  {result.problems.map((p, i) => (
                    <li key={i}>
                      <button type="button" className="js-at" onClick={() => jump(p)} disabled={p.offset == null} title={t('show')}>
                        {p.line != null ? t('at', { line: String(p.line), column: String(p.col) }) : t('document')}
                      </button>
                      <span><code>{p.path || '/'}</code> {p.message}{p.schemaPaths[0] ? <span className="muted small"> {t('inSchema', { path: p.schemaPaths[0] })}</span> : null}
                        {p.options && <Options of={p} />}
                      </span>
                    </li>
                  ))}
                </ol>
              </Panel>
            )}
          </div>
          <Note>{t('note')}</Note>
        </>
      ) : (
        <>
          <Field label={t('samples')} htmlFor="js-samples" hint={t('samplesHint')}>
            <textarea id="js-samples" className="mono js-box" spellCheck={false} value={samples} onChange={(e) => setSamples(e.target.value)} />
          </Field>
          <Row>
            <Checkbox label={t('each')} checked={each} disabled={!isArray} onChange={(e) => setEach(e.target.checked)} />
            <Checkbox label={t('required')} checked={gen.required} onChange={(e) => setGen({ ...gen, required: e.target.checked })} />
            <Checkbox label={t('detectFormats')} checked={gen.formats} onChange={(e) => setGen({ ...gen, formats: e.target.checked })} />
            <Checkbox label={t('enums')} checked={gen.enums} onChange={(e) => setGen({ ...gen, enums: e.target.checked })} />
            <Checkbox label={t('closed')} checked={gen.closed} onChange={(e) => setGen({ ...gen, closed: e.target.checked })} />
          </Row>
          <Field label={t('title')} htmlFor="js-title"><input id="js-title" value={title} onChange={(e) => setTitle(e.target.value)} /></Field>
          {genError && <ErrorText>{genError}</ErrorText>}
          {generated && (
            <Field label={t('output')} htmlFor="js-out">
              <textarea id="js-out" className="mono js-box" readOnly value={generated} data-testid="js-generated" />
            </Field>
          )}
          {generated && (
            <Row>
              <CopyButton text={generated} />
              <Button onClick={() => { setSchema(generated); const v = parseExact(samples); setData(JSON.stringify(each && Array.isArray(v) ? v[0] : v, null, 2)); setDraft('auto'); setMode('validate'); }}>{t('tryIt')}</Button>
            </Row>
          )}
        </>
      )}
    </Stack>
  );
}
