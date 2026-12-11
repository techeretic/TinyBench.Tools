import { stripTags } from '../../lib/strip-tags';
import { useMemo, useState } from 'react';
import { CopyButton } from '../../components/ui';
import { Button, Checkbox, Grid2, Row, Stack } from '../../components/ds';

const STEPS = [
  { id: 'trim', label: 'Trim each line' },
  { id: 'spaces', label: 'Collapse repeated spaces' },
  { id: 'empty', label: 'Remove empty lines' },
  { id: 'dedupe', label: 'Remove duplicate lines' },
  { id: 'dedupeCase', label: '…ignoring case' },
  { id: 'html', label: 'Strip HTML tags' },
  { id: 'quotes', label: 'Straighten smart quotes' },
  { id: 'sort', label: 'Sort lines A→Z' },
  { id: 'sortDesc', label: 'Sort Z→A' },
  { id: 'reverse', label: 'Reverse line order' },
  { id: 'number', label: 'Number lines' },
] as const;
type Step = (typeof STEPS)[number]['id'];

const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });

export default function TextCleaner() {
  const [text, setText] = useState('  banana  \napple\n\nBanana\ncherry   pie\napple\n<b>bold</b> “quoted”\n');
  const [on, setOn] = useState<Set<Step>>(new Set(['trim', 'spaces', 'empty', 'dedupe']));
  const [find, setFind] = useState('');
  const [repl, setRepl] = useState('');
  const [regex, setRegex] = useState(false);

  const toggle = (s: Step) => setOn((cur) => {
    const n = new Set(cur);
    if (n.has(s)) n.delete(s); else n.add(s);
    if (s === 'sort' && n.has('sort')) n.delete('sortDesc');
    if (s === 'sortDesc' && n.has('sortDesc')) n.delete('sort');
    if (s === 'dedupeCase' && n.has('dedupeCase')) n.add('dedupe');
    if (s === 'dedupe' && !n.has('dedupe')) n.delete('dedupeCase');
    return n;
  });

  const { out, error, replaced } = useMemo(() => {
    let t = text.replace(/\r\n?/g, '\n');
    let error = '';
    let replaced = 0;
    if (on.has('html')) t = stripTags(t);
    if (on.has('quotes')) t = t.replace(/[‘’‚‛]/g, "'").replace(/[“”„‟]/g, '"');
    let lines = t.split('\n');
    if (on.has('spaces')) lines = lines.map((l) => l.replace(/[ \t]{2,}/g, ' '));
    if (on.has('trim')) lines = lines.map((l) => l.trim());
    if (on.has('empty')) lines = lines.filter((l) => l.trim());
    if (on.has('dedupe')) {
      const seen = new Set<string>();
      lines = lines.filter((l) => { const k = on.has('dedupeCase') ? l.toLowerCase() : l; if (seen.has(k) && l.trim()) return false; seen.add(k); return true; });
    }
    if (on.has('sort')) lines.sort(collator.compare);
    if (on.has('sortDesc')) lines.sort((a, b) => collator.compare(b, a));
    if (on.has('reverse')) lines.reverse();
    if (find) {
      let joined = lines.join('\n');
      try {
        const re = regex ? new RegExp(find, 'g') : new RegExp(find.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g');
        joined = joined.replace(re, (...m) => { replaced++; return regex ? repl.replace(/\$(\d)/g, (_, n) => (m[Number(n)] as string) ?? '') : repl; });
      } catch (e) { error = (e as Error).message; }
      lines = joined.split('\n');
    }
    if (on.has('number')) { const w = String(lines.length).length; lines = lines.map((l, i) => `${String(i + 1).padStart(w)}. ${l}`); }
    return { out: lines.join('\n'), error, replaced };
  }, [text, on, find, repl, regex]);

  const count = (s: string) => (s ? s.split('\n').length : 0);

  return (
    <Stack>
      <div className="chips flush">
        {STEPS.map((s) => (
          <label key={s.id} className="chip check" style={{ padding: '4px 10px', cursor: 'pointer', background: on.has(s.id) ? 'var(--cat-soft)' : undefined }}>
            <input type="checkbox" checked={on.has(s.id)} onChange={() => toggle(s.id)} /> {s.label}
          </label>
        ))}
      </div>
      <Row>
        <div><label>Find</label><input type="text" value={find} onChange={(e) => setFind(e.target.value)} placeholder="Optional" spellCheck={false} /></div>
        <div><label>Replace with</label><input type="text" value={repl} onChange={(e) => setRepl(e.target.value)} placeholder={regex ? 'Use $1 for groups' : ''} spellCheck={false} /></div>
        <Checkbox atInput label="Regex" checked={regex} onChange={(e) => setRegex(e.target.checked)} />
      </Row>
      {error && <p className="error">{error}</p>}
      <Grid2>
        <div>
          <label>Input · {count(text)} lines</label>
          <textarea className="u-minh-340" value={text} onChange={(e) => setText(e.target.value)} spellCheck={false} />
        </div>
        <div>
          <Row className="u-items-center-mb-4">
            <label className="flush">Result · {count(out)} lines{find && !error ? ` · ${replaced} replaced` : ''}</label>
            <span className="shrink push"><CopyButton text={out} /></span>
          </Row>
          <textarea className="u-minh-340" readOnly aria-label="Result" value={out} spellCheck={false} />
        </div>
      </Grid2>
      <Button className="u-self-flex-start" onClick={() => setText(out)}>Use result as input</Button>
    </Stack>
  );
}
