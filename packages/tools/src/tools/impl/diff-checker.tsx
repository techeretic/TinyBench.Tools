import { useMemo, useState } from 'react';
import { Checkbox, ErrorText, Grid2, Row, Stack } from '../../components/ds';
import { diffLines } from '../../lib/diff';

export default function DiffChecker() {
  const [left, setLeft] = useState('The quick brown fox\njumps over\nthe lazy dog.\nThe end.');
  const [right, setRight] = useState('The quick brown fox\nleaps over\nthe lazy dog.\nThe end.\nP.S. hello');
  const [ignoreWs, setIgnoreWs] = useState(false);
  const [ignoreCase, setIgnoreCase] = useState(false);

  const ops = useMemo(() => {
    const norm = (s: string) => {
      let t = s;
      if (ignoreWs) t = t.replace(/\s+/g, ' ').trim();
      if (ignoreCase) t = t.toLowerCase();
      return t;
    };
    const a = left.split('\n'), b = right.split('\n');
    const raw = diffLines(a.map(norm), b.map(norm));
    return raw?.map((o) => ({ ...o, line: o.t === '+' ? b[o.b! - 1] : a[o.a! - 1] })) ?? null;
  }, [left, right, ignoreWs, ignoreCase]);

  const added = ops?.filter((o) => o.t === '+').length;
  const removed = ops?.filter((o) => o.t === '-').length;

  return (
    <Stack>
      <Grid2>
        <div><label>Original</label><textarea value={left} onChange={(e) => setLeft(e.target.value)} spellCheck={false} /></div>
        <div><label>Changed</label><textarea value={right} onChange={(e) => setRight(e.target.value)} spellCheck={false} /></div>
      </Grid2>
      <Row>
        <Checkbox label="Ignore whitespace" checked={ignoreWs} onChange={(e) => setIgnoreWs(e.target.checked)} />
        <Checkbox label="Ignore case" checked={ignoreCase} onChange={(e) => setIgnoreCase(e.target.checked)} />
        {ops && <span className="shrink push"><span className="ok">+{added}</span> &nbsp; <span className="error">−{removed}</span></span>}
      </Row>
      {!ops && <ErrorText>These texts are too long to compare in the browser. Try them in parts of a few thousand lines.</ErrorText>}
      {ops && <div className="panel mono u-p-0-ox-auto-fs-0_85rem">
        {ops.map((o, i) => (
          <div key={i} style={{ display: 'grid', gridTemplateColumns: '3.5em 3.5em 1.5em 1fr', background: o.t === '+' ? 'var(--color-diff-add)' : o.t === '-' ? 'var(--color-diff-del)' : undefined, padding: '0 0.5rem' }}>
            <span className="muted">{o.a ?? ''}</span><span className="muted">{o.b ?? ''}</span><span>{o.t}</span>
            <span className="u-ws-pre-wrap">{o.line || ' '}</span>
          </div>
        ))}
      </div>}
    </Stack>
  );
}
