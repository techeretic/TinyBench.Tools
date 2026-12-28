import { useState } from 'react';
import { CopyButton } from '../../components/ui';
import { Button, Panel, Row, Stack } from '../../components/ds';
import { messages } from '../../i18n';
import en from '../../i18n/en/case-converter';

const t = messages('case-converter', en);

const words = (s: string) =>
  s.replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2').split(/[^\p{L}\p{M}\p{N}\u200c\u200d]+/u).filter(Boolean);
const cap = (w: string) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase();
function titleCase(s: string) {
  const small = new Set(t('smallWords').split(' '));
  return s.toLowerCase().replace(/[\p{L}\p{M}\p{N}\u200c\u200d']+/gu, (w, i) => (i > 0 && small.has(w) ? w : cap(w)));
}

/** Without a `code` name, the style's name is the message with its id. */
const CASES: { id: 'upper' | 'lower' | 'title' | 'sentence' | 'alt' | 'code'; code?: string; fn: (s: string) => string }[] = [
  { id: 'upper', fn: (s) => s.toUpperCase() },
  { id: 'lower', fn: (s) => s.toLowerCase() },
  { id: 'title', fn: titleCase },
  { id: 'sentence', fn: (s) => s.toLowerCase().replace(/(^\s*|[.!?]\s+)(\p{L})/gu, (_m, p, c) => p + c.toUpperCase()) },
  { id: 'code', code: 'camelCase', fn: (s) => words(s).map((w, i) => (i ? cap(w) : w.toLowerCase())).join('') },
  { id: 'code', code: 'PascalCase', fn: (s) => words(s).map(cap).join('') },
  { id: 'code', code: 'snake_case', fn: (s) => words(s).map((w) => w.toLowerCase()).join('_') },
  { id: 'code', code: 'kebab-case', fn: (s) => words(s).map((w) => w.toLowerCase()).join('-') },
  { id: 'code', code: 'CONSTANT_CASE', fn: (s) => words(s).map((w) => w.toUpperCase()).join('_') },
  { id: 'code', code: 'dot.case', fn: (s) => words(s).map((w) => w.toLowerCase()).join('.') },
  { id: 'alt', fn: (s) => [...s].map((c, i) => (i % 2 ? c.toUpperCase() : c.toLowerCase())).join('') },
];
const nameOf = (c: (typeof CASES)[number]) => (c.id === 'code' ? c.code! : t(c.id));

export default function CaseConverter() {
  const [text, setText] = useState(() => t('sample'));
  return (
    <Stack>
      <textarea className="u-minh-140-ff-font-sans-fs-1rem" aria-label={t('text')} value={text} onChange={(e) => setText(e.target.value)} />
      <Row>
        {CASES.map((c) => <Button key={nameOf(c)} onClick={() => setText(c.fn(text))}>{nameOf(c)}</Button>)}
      </Row>
      <Row><span className="muted small">{t('note')}</span><span className="shrink"><CopyButton text={text} /></span></Row>
      <Panel>
        <table className="list named">
          <tbody>
            {CASES.map((c) => {
              const v = c.fn(text);
              return (
                <tr key={nameOf(c)}><td className="muted u-w-160">{nameOf(c)}</td><td className="mono break">{v}</td><td className="u-w-90"><CopyButton text={v} className="btn ghost" /></td></tr>
              );
            })}
          </tbody>
        </table>
      </Panel>
    </Stack>
  );
}
