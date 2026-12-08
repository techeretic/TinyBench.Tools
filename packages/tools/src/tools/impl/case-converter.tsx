import { useState } from 'react';
import { CopyButton } from '../../components/ui';
import { Button, Panel, Row, Stack } from '../../components/ds';

const words = (s: string) =>
  s.replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2').split(/[^\p{L}\p{N}]+/u).filter(Boolean);
const cap = (w: string) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase();
const SMALL = new Set(['a', 'an', 'and', 'as', 'at', 'but', 'by', 'for', 'in', 'of', 'on', 'or', 'the', 'to', 'via', 'vs']);

const CASES: { id: string; label: string; fn: (s: string) => string }[] = [
  { id: 'upper', label: 'UPPER CASE', fn: (s) => s.toUpperCase() },
  { id: 'lower', label: 'lower case', fn: (s) => s.toLowerCase() },
  { id: 'title', label: 'Title Case', fn: (s) => s.toLowerCase().replace(/[\p{L}\p{N}']+/gu, (w, i) => (i > 0 && SMALL.has(w) ? w : cap(w))) },
  { id: 'sentence', label: 'Sentence case', fn: (s) => s.toLowerCase().replace(/(^\s*|[.!?]\s+)(\p{L})/gu, (_m, p, c) => p + c.toUpperCase()) },
  { id: 'camel', label: 'camelCase', fn: (s) => words(s).map((w, i) => (i ? cap(w) : w.toLowerCase())).join('') },
  { id: 'pascal', label: 'PascalCase', fn: (s) => words(s).map(cap).join('') },
  { id: 'snake', label: 'snake_case', fn: (s) => words(s).map((w) => w.toLowerCase()).join('_') },
  { id: 'kebab', label: 'kebab-case', fn: (s) => words(s).map((w) => w.toLowerCase()).join('-') },
  { id: 'constant', label: 'CONSTANT_CASE', fn: (s) => words(s).map((w) => w.toUpperCase()).join('_') },
  { id: 'dot', label: 'dot.case', fn: (s) => words(s).map((w) => w.toLowerCase()).join('.') },
  { id: 'alt', label: 'aLtErNaTiNg', fn: (s) => [...s].map((c, i) => (i % 2 ? c.toUpperCase() : c.toLowerCase())).join('') },
];

export default function CaseConverter() {
  const [text, setText] = useState('the quick brown fox jumps over the lazy dog');
  return (
    <Stack>
      <textarea className="u-minh-140-ff-font-sans-fs-1rem" aria-label="Text to convert" value={text} onChange={(e) => setText(e.target.value)} />
      <Row>
        {CASES.map((c) => <Button key={c.id} onClick={() => setText(c.fn(text))}>{c.label}</Button>)}
      </Row>
      <Row><span className="muted small">Buttons transform the text above in place.</span><span className="shrink"><CopyButton text={text} /></span></Row>
      <Panel>
        <table className="list">
          <tbody>
            {CASES.map((c) => {
              const v = c.fn(text);
              return (
                <tr key={c.id}><td className="muted u-w-160">{c.label}</td><td className="mono break">{v}</td><td className="u-w-90"><CopyButton text={v} className="btn ghost" /></td></tr>
              );
            })}
          </tbody>
        </table>
      </Panel>
    </Stack>
  );
}
