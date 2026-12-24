import { Fragment, useMemo, useState } from 'react';
import { CopyButton, Segmented } from '../../components/ui';
import { Checkbox, Grid2, Panel, Row, Stack } from '../../components/ds';

function displayPath(pathname: string) {
  try {
    return decodeURIComponent(pathname);
  } catch {
    return pathname;
  }
}

export default function UrlEncoder() {
  const [mode, setMode] = useState<'enc' | 'dec'>('enc');
  const [whole, setWhole] = useState(false);
  const [plus, setPlus] = useState(true);
  const [input, setInput] = useState('https://example.com/search?q=hello world&lang=en#top');

  const { out, err } = useMemo(() => {
    try {
      if (mode === 'enc') return { out: whole ? encodeURI(input) : encodeURIComponent(input), err: '' };
      return { out: decodeURIComponent(plus ? input.replace(/\+/g, ' ') : input), err: '' };
    } catch {
      return { out: '', err: 'Malformed percent-encoding.' };
    }
  }, [input, mode, whole, plus]);

  const parsed = useMemo(() => {
    for (const candidate of [input, out]) {
      try { return new URL(candidate.trim()); } catch { /* not a URL */ }
    }
    return null;
  }, [input, out]);

  return (
    <Stack>
      <Row>
        <Segmented value={mode} onChange={setMode} options={[{ value: 'enc', label: 'Encode' }, { value: 'dec', label: 'Decode' }]} />
        {mode === 'enc' && <Checkbox label="Whole URL (keep :/?&=#)" checked={whole} onChange={(e) => setWhole(e.target.checked)} />}
        {mode === 'dec' && <Checkbox label="Read + as a space" checked={plus} onChange={(e) => setPlus(e.target.checked)} />}
        <span className="shrink push"><CopyButton text={out} /></span>
      </Row>
      <Grid2>
        <div><label>Input</label><textarea className="u-minh-140" value={input} onChange={(e) => setInput(e.target.value)} spellCheck={false} /></div>
        <div><label>Output</label>{err ? <p className="error output">{err}</p> : <textarea className="u-minh-140" readOnly value={out} />}</div>
      </Grid2>
      {parsed && (
        <Panel>
          <h3>URL parts</h3>
          <dl className="kv">
            <dt>Protocol</dt><dd>{parsed.protocol}</dd>
            <dt>Host</dt><dd>{parsed.host}</dd>
            <dt>Path</dt><dd>{displayPath(parsed.pathname)}</dd>
            {parsed.hash && (<><dt>Hash</dt><dd>{parsed.hash}</dd></>)}
            {[...parsed.searchParams].map(([k, v], i) => (<Fragment key={i}><dt>?{k}</dt><dd>{v}</dd></Fragment>))}
          </dl>
        </Panel>
      )}
    </Stack>
  );
}
