import { useMemo, useState, type DragEvent } from 'react';
import { Chip, Chips, CopyButton, ErrorText, Output, Panel, Row, Segmented, Stack } from '../../components/ds';
import { readText } from '../../lib/decode-text';
import { jsonErrorAt } from '../../lib/json-error';
import { parseExact } from '../../lib/json-exact';
import { JsonPathError, normalizedPath, query, type Match } from '../../lib/jsonpath';

// The example document from RFC 9535, section 1.5.
const SAMPLE = `{
  "store": {
    "book": [
      { "category": "reference", "author": "Nigel Rees", "title": "Sayings of the Century", "price": 8.95 },
      { "category": "fiction", "author": "Evelyn Waugh", "title": "Sword of Honour", "price": 12.99 },
      { "category": "fiction", "author": "Herman Melville", "title": "Moby Dick", "isbn": "0-553-21311-3", "price": 8.99 },
      { "category": "fiction", "author": "J. R. R. Tolkien", "title": "The Lord of the Rings", "isbn": "0-395-19395-8", "price": 22.99 }
    ],
    "bicycle": { "color": "red", "price": 399 }
  }
}`;

const EXAMPLES: [string, string][] = [
  ['$.store.book[*].author', 'All authors'],
  ['$..price', 'Every price'],
  ['$.store.book[?@.price < 10].title', 'Cheap titles'],
  ['$..book[?@.isbn]', 'Books with an ISBN'],
  ['$..book[-1]', 'Last book'],
  ['$..book[:2]', 'First two'],
  ['$..book[?match(@.author, ".*R.*")].author', 'Regex filter'],
  ['$.store.*', 'Everything in store'],
];

const MAX_ROWS = 500;

function jsonError(text: string): string {
  const at = jsonErrorAt(text);
  return at ? `This isn’t valid JSON: ${at.reason.toLowerCase()} at line ${at.line}, column ${at.col}.` : 'This isn’t valid JSON.';
}

const preview = (v: unknown) => { const s = JSON.stringify(v); return s.length > 160 ? s.slice(0, 157) + '…' : s; };

export default function JsonQuery() {
  const [text, setText] = useState(SAMPLE);
  const [path, setPath] = useState('$.store.book[*].author');
  const [view, setView] = useState<'values' | 'paths'>('values');
  const [copied, setCopied] = useState('');

  const doc = useMemo(() => { try { return { ok: true as const, v: parseExact(text) }; } catch { return { ok: false as const, msg: jsonError(text) }; } }, [text]);
  const result = useMemo((): { matches: Match[] } | { error: string; pos: number } | null => {
    const q = path.trim();
    if (!q || !doc.ok) return null;
    try { return { matches: query(doc.v, q) }; }
    catch (e) { if (e instanceof JsonPathError) return { error: e.message, pos: e.pos }; throw e; }
  }, [doc, path]);

  const matches = result && 'matches' in result ? result.matches : [];
  const out = useMemo(() => JSON.stringify(view === 'values' ? matches.map((m) => m.value) : matches.map((m) => normalizedPath(m.path)), null, 2), [matches, view]);

  const copyPath = async (p: string) => {
    try { await navigator.clipboard.writeText(p); setCopied(p); setTimeout(() => setCopied((c) => (c === p ? '' : c)), 1500); } catch { /* clipboard blocked: the path is still visible */ }
  };

  const onDrop = async (e: DragEvent<HTMLTextAreaElement>) => {
    const f = e.dataTransfer.files[0];
    if (!f) return;
    e.preventDefault();
    setText(await readText(f));
  };

  return (
    <Stack>
      <div>
        <label htmlFor="jq-q">JSONPath query</label>
        <input id="jq-q" className="mono" type="text" value={path} onChange={(e) => setPath(e.target.value)} spellCheck={false} autoComplete="off" placeholder="$.store.book[*].author" aria-describedby="jq-status" />
        <div className="u-mt-6">
          <Chips>{EXAMPLES.map(([q, label]) => <Chip key={q} aria-pressed={q === path} title={q} onClick={() => setPath(q)}>{label}</Chip>)}</Chips>
        </div>
      </div>

      <div>
        <label htmlFor="jq-json">JSON</label>
        <textarea id="jq-json" className="mono jq-json" value={text} onChange={(e) => setText(e.target.value)} onDrop={onDrop} spellCheck={false} placeholder="Paste JSON here, or drop a .json file" />
        {!doc.ok && text.trim() && <ErrorText>{doc.msg}</ErrorText>}
      </div>

      {result && 'error' in result && (
        <Panel result>
          <ErrorText>{result.error}</ErrorText>
          <pre className="jq-caret" aria-hidden data-testid="jq-caret">{path.trim()}{'\n'}{' '.repeat(result.pos)}^</pre>
        </Panel>
      )}

      {result && 'matches' in result && (
        <Panel result>
          <Row align="center" bar>
            <span id="jq-status" className="shrink" role="status" data-testid="jq-count">{matches.length === 0 ? 'No matches' : `${matches.length} ${matches.length === 1 ? 'match' : 'matches'}`}</span>
            <span className="push" />
            <Segmented value={view} options={[{ value: 'values', label: 'Values' }, { value: 'paths', label: 'Paths' }]} onChange={setView} />
            <CopyButton text={out} label="Copy JSON" />
          </Row>
          {matches.length > 0 && (
            <ol className="jq-list" data-testid="jq-list">
              {matches.slice(0, MAX_ROWS).map((m, i) => {
                const p = normalizedPath(m.path);
                return (
                  <li key={i}>
                    <button type="button" className="jq-row" onClick={() => copyPath(p)} title="Copy this path">
                      <code className="jq-path">{p}</code>
                      <code className="jq-val">{preview(m.value)}</code>
                      <span className="jq-copied" aria-live="polite">{copied === p ? 'Path copied' : ''}</span>
                    </button>
                  </li>
                );
              })}
            </ol>
          )}
          {matches.length > MAX_ROWS && <p className="note">Showing the first {MAX_ROWS} matches in the list; the JSON below has all {matches.length}.</p>}
          <Output data-testid="jq-out" className="jq-out">{out}</Output>
        </Panel>
      )}
    </Stack>
  );
}
