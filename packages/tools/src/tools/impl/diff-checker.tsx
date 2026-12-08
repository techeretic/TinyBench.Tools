import { useMemo, useState } from 'react';
import { Checkbox, Grid2, Row, Stack } from '../../components/ds';

type Op = { t: ' ' | '+' | '-'; line: string; a?: number; b?: number };

// Line diff via LCS (Myers would be faster; this is fine for a few thousand lines).
function diffLines(a: string[], b: string[]): Op[] {
  const n = a.length, m = b.length;
  if (n * m > 25_000_000) return [{ t: '-', line: '(Inputs too large to diff in the browser.)' }];
  const dp = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
  const ops: Op[] = [];
  let i = 0, j = 0;
  while (i < n && j < m) {
    if (a[i] === b[j]) { ops.push({ t: ' ', line: a[i], a: i + 1, b: j + 1 }); i++; j++; }
    else if (dp[i + 1][j] >= dp[i][j + 1]) { ops.push({ t: '-', line: a[i], a: i + 1 }); i++; }
    else { ops.push({ t: '+', line: b[j], b: j + 1 }); j++; }
  }
  while (i < n) { ops.push({ t: '-', line: a[i], a: i + 1 }); i++; }
  while (j < m) { ops.push({ t: '+', line: b[j], b: j + 1 }); j++; }
  return ops;
}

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
    return raw.map((o) => ({ ...o, line: o.t === '+' ? b[o.b! - 1] : o.a ? a[o.a - 1] : o.line }));
  }, [left, right, ignoreWs, ignoreCase]);

  const added = ops.filter((o) => o.t === '+').length;
  const removed = ops.filter((o) => o.t === '-').length;

  return (
    <Stack>
      <Grid2>
        <div><label>Original</label><textarea value={left} onChange={(e) => setLeft(e.target.value)} spellCheck={false} /></div>
        <div><label>Changed</label><textarea value={right} onChange={(e) => setRight(e.target.value)} spellCheck={false} /></div>
      </Grid2>
      <Row>
        <Checkbox label="Ignore whitespace" checked={ignoreWs} onChange={(e) => setIgnoreWs(e.target.checked)} />
        <Checkbox label="Ignore case" checked={ignoreCase} onChange={(e) => setIgnoreCase(e.target.checked)} />
        <span className="shrink push"><span className="ok">+{added}</span> &nbsp; <span className="error">−{removed}</span></span>
      </Row>
      <div className="panel mono u-p-0-ox-auto-fs-0_85rem">
        {ops.map((o, i) => (
          <div key={i} style={{ display: 'grid', gridTemplateColumns: '3.5em 3.5em 1.5em 1fr', background: o.t === '+' ? 'var(--color-diff-add)' : o.t === '-' ? 'var(--color-diff-del)' : undefined, padding: '0 0.5rem' }}>
            <span className="muted">{o.a ?? ''}</span><span className="muted">{o.b ?? ''}</span><span>{o.t}</span>
            <span className="u-ws-pre-wrap">{o.line || ' '}</span>
          </div>
        ))}
      </div>
    </Stack>
  );
}
