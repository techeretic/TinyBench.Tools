import { useDeferredValue, useMemo, useState, type ReactNode } from 'react';
import { Button, Checkbox, CopyButton, ErrorText, IconButton, Note, Output, Panel, Row, Stack, downloadBlob } from '../../components/ds';
import { applyRules, matchRanges, newRule, type Rule } from '../../lib/find-replace';

const SAMPLE = `Dear Customer,

Your order #1042 shipped on 2026-12-01 and should arrive by 2026-12-05.
Order #1043 shipped on 2026-12-02.

Contact support@example.com with questions.`;

export default function FindReplace() {
  const [text, setText] = useState(SAMPLE);
  const [rules, setRules] = useState<Rule[]>([{ ...newRule(), find: '(\\d{4})-(\\d{2})-(\\d{2})', replace: '$3/$2/$1', regex: true }]);
  const [active, setActive] = useState(0);
  const [escapes, setEscapes] = useState(false);
  const deferred = useDeferredValue(text);

  const { output, steps } = useMemo(() => applyRules(deferred, rules, escapes), [deferred, rules, escapes]);
  const total = steps.reduce((n, s) => n + s.count, 0);
  const cur = Math.min(active, rules.length - 1);

  const highlighted = useMemo(() => {
    const step = steps[cur];
    if (!step) return deferred;
    const src = step.input;
    const ranges = matchRanges(src, rules[cur], escapes);
    if (!ranges.length) return src;
    const parts: ReactNode[] = [];
    let at = 0;
    ranges.forEach(([a, b], i) => {
      if (a > at) parts.push(src.slice(at, a));
      parts.push(<mark className="u-bg-color-mark-c-inherit-r-3" key={i}>{src.slice(a, b) || '∅'}</mark>);
      at = b;
    });
    parts.push(src.slice(at));
    return parts;
  }, [steps, cur, rules, escapes, deferred]);

  const update = (i: number, patch: Partial<Rule>) => setRules(rules.map((r, j) => (j === i ? { ...r, ...patch } : r)));

  return (
    <Stack>
      <div>
        <label htmlFor="fr-text">Text</label>
        <textarea id="fr-text" className="u-minh-180" value={text} onChange={(e) => setText(e.target.value)} spellCheck={false} />
      </div>

      <Panel>
        <Stack>
          {rules.map((r, i) => (
            <div key={i} onFocusCapture={() => setActive(i)}>
              <Row className="u-mt-0_6rem-items-end">
                <div className="u-flex-1">
                  <label htmlFor={`fr-find-${i}`}>{rules.length > 1 ? `${i + 1}. Find` : 'Find'}</label>
                  <input id={`fr-find-${i}`} type="text" className="mono" value={r.find} onChange={(e) => update(i, { find: e.target.value })} spellCheck={false} autoComplete="off" />
                </div>
                <div className="u-flex-1">
                  <label htmlFor={`fr-repl-${i}`}>Replace with</label>
                  <input id={`fr-repl-${i}`} type="text" className="mono" value={r.replace} onChange={(e) => update(i, { replace: e.target.value })}
                    placeholder={r.regex ? '$1, $<name>, $& for matches' : ''} spellCheck={false} autoComplete="off" />
                </div>
                {rules.length > 1 && <IconButton icon="trash" label={`Remove rule ${i + 1}`} onClick={() => { setRules(rules.filter((_, j) => j !== i)); setActive(0); }} />}
              </Row>
              <Row spaced className="u-mt-0_6rem-items-center">
                <Checkbox label="Regular expression" checked={r.regex} onChange={(e) => update(i, { regex: e.target.checked })} />
                <Checkbox label="Match case" checked={r.matchCase} onChange={(e) => update(i, { matchCase: e.target.checked })} />
                <Checkbox label="Whole word" checked={r.wholeWord} onChange={(e) => update(i, { wholeWord: e.target.checked })} />
                <span className="muted u-ml-auto" aria-live="polite" data-testid={`fr-count-${i}`}>
                  {r.find ? (steps[i]?.error ? 'Invalid' : `${steps[i]?.count ?? 0} ${steps[i]?.count === 1 ? 'match' : 'matches'}`) : ''}
                </span>
              </Row>
              {steps[i]?.error && <ErrorText>{steps[i].error}</ErrorText>}
            </div>
          ))}
          <Row spaced className="u-mt-0_6rem-items-center">
            <Button icon="plus" onClick={() => { setRules([...rules, newRule()]); setActive(rules.length); }}>Add rule</Button>
            <Checkbox label={<>Read <code>\n</code> and <code>\t</code> as new line and tab</>} checked={escapes} onChange={(e) => setEscapes(e.target.checked)} />
          </Row>
          {rules.length > 1 && <Note>Rules run top to bottom, each on the result of the one before.</Note>}
        </Stack>
      </Panel>

      <div>
        <label>{rules.length > 1 ? `Matches for rule ${cur + 1}` : 'Matches'}</label>
        <Output className="u-maxh-320-of-auto" data-testid="fr-matches">{highlighted}</Output>
      </div>

      <Panel result>
        <Row align="center" bar>
          <b className="shrink">Result</b>
          <span className="muted shrink">{total} {total === 1 ? 'replacement' : 'replacements'}</span>
          <CopyButton text={output} className="btn push" />
          <Button icon="download" onClick={() => downloadBlob(new Blob([output], { type: 'text/plain' }), 'replaced.txt')}>Download</Button>
          <Button onClick={() => setText(output)} disabled={output === text}>Use as input</Button>
        </Row>
        <Output className="u-maxh-320-of-auto" data-testid="fr-output">{output}</Output>
      </Panel>
    </Stack>
  );
}
