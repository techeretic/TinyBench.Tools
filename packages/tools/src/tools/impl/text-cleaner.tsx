import { stripTags } from '../../lib/strip-tags';
import { useMemo, useState } from 'react';
import { CopyButton } from '../../components/ui';
import { Button, Checkbox, Grid2, Row, Stack } from '../../components/ds';
import { messages } from '../../i18n';
import en from '../../i18n/en/text-cleaner';

const t = messages('text-cleaner', en);

const STEPS = ['trim', 'spaces', 'empty', 'dedupe', 'dedupeCase', 'html', 'quotes', 'sort', 'sortDesc', 'reverse', 'number'] as const;
type Step = (typeof STEPS)[number];

/** The sample with its HTML tags, which t() would take for a tag of the message. */
const sample = () => t.parts('sample').map((p) => (p.tag ? `<${p.tag}>${p.text}</${p.tag}>` : p.text)).join('');

const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });

export default function TextCleaner() {
  const [text, setText] = useState(sample);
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
    let whole = text.replace(/\r\n?/g, '\n');
    let error = '';
    let replaced = 0;
    if (on.has('html')) whole = stripTags(whole);
    if (on.has('quotes')) whole = whole.replace(/[‘’‚‛]/g, "'").replace(/[“”„‟]/g, '"');
    let lines = whole.split('\n');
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
          <label key={s} className="chip check" style={{ padding: '4px 10px', cursor: 'pointer', background: on.has(s) ? 'var(--cat-soft)' : undefined }}>
            <input type="checkbox" checked={on.has(s)} onChange={() => toggle(s)} /> {t(s)}
          </label>
        ))}
      </div>
      <Row>
        <div><label>{t('find')}</label><input type="text" value={find} onChange={(e) => setFind(e.target.value)} placeholder={t('optional')} spellCheck={false} /></div>
        <div><label>{t('replaceWith')}</label><input type="text" value={repl} onChange={(e) => setRepl(e.target.value)} placeholder={regex ? t('groups') : ''} spellCheck={false} /></div>
        <Checkbox atInput label={t('regex')} checked={regex} onChange={(e) => setRegex(e.target.checked)} />
      </Row>
      {error && <p className="error">{error}</p>}
      <Grid2>
        <div>
          <label>{t('input', { n: count(text) })}</label>
          <textarea className="u-minh-340" value={text} onChange={(e) => setText(e.target.value)} spellCheck={false} />
        </div>
        <div>
          <Row className="u-items-center-mb-4">
            <label className="flush">{t('result', { n: count(out) })}{find && !error ? ` · ${t('replaced', { n: replaced })}` : ''}</label>
            <span className="shrink push"><CopyButton text={out} /></span>
          </Row>
          <textarea className="u-minh-340" readOnly aria-label={t('resultLabel')} value={out} spellCheck={false} />
        </div>
      </Grid2>
      <Button className="u-self-flex-start" onClick={() => setText(out)}>{t('useResult')}</Button>
    </Stack>
  );
}
