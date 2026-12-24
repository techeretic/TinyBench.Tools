import { useMemo, useState } from 'react';
import { Checkbox, ErrorText, Grid2, Row, Stack } from '../../components/ds';
import { messages, number } from '../../i18n';
import en from '../../i18n/en/diff-checker';
import { diffLines } from '../../lib/diff';

const t = messages('diff-checker', en);

export default function DiffChecker() {
  const [left, setLeft] = useState(() => t('sampleBefore'));
  const [right, setRight] = useState(() => t('sampleAfter'));
  const [ignoreWs, setIgnoreWs] = useState(false);
  const [ignoreCase, setIgnoreCase] = useState(false);

  const ops = useMemo(() => {
    const norm = (s: string) => {
      const spaced = ignoreWs ? s.replace(/\s+/g, ' ').trim() : s;
      return ignoreCase ? spaced.toLowerCase() : spaced;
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
        <div><label>{t('original')}</label><textarea value={left} onChange={(e) => setLeft(e.target.value)} spellCheck={false} /></div>
        <div><label>{t('changed')}</label><textarea value={right} onChange={(e) => setRight(e.target.value)} spellCheck={false} /></div>
      </Grid2>
      <Row>
        <Checkbox label={t('whitespace')} checked={ignoreWs} onChange={(e) => setIgnoreWs(e.target.checked)} />
        <Checkbox label={t('case')} checked={ignoreCase} onChange={(e) => setIgnoreCase(e.target.checked)} />
        {ops && <span className="shrink push"><span className="ok">+{number(added ?? 0)}</span> &nbsp; <span className="error">−{number(removed ?? 0)}</span></span>}
      </Row>
      {!ops && <ErrorText>{t('tooLong')}</ErrorText>}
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
