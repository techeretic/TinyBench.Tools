import { Fragment, useMemo, useState } from 'react';
import { CopyButton, Segmented } from '../../components/ui';
import { Checkbox, Grid2, Panel, Row, Stack } from '../../components/ds';
import { messages } from '../../i18n';
import en from '../../i18n/en/url-encoder';

const t = messages('url-encoder', en);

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
      return { out: '', err: t('malformed') };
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
        <Segmented value={mode} onChange={setMode} options={[{ value: 'enc', label: t('encode') }, { value: 'dec', label: t('decode') }]} />
        {mode === 'enc' && <Checkbox label={t('whole', { signs: ':/?&=#' })} checked={whole} onChange={(e) => setWhole(e.target.checked)} />}
        {mode === 'dec' && <Checkbox label={t('plus')} checked={plus} onChange={(e) => setPlus(e.target.checked)} />}
        <span className="shrink push"><CopyButton text={out} /></span>
      </Row>
      <Grid2>
        <div><label>{t('input')}</label><textarea className="u-minh-140" value={input} onChange={(e) => setInput(e.target.value)} spellCheck={false} /></div>
        <div><label>{t('output')}</label>{err ? <p className="error output">{err}</p> : <textarea className="u-minh-140" readOnly value={out} />}</div>
      </Grid2>
      {parsed && (
        <Panel>
          <h3>{t('parts')}</h3>
          <dl className="kv">
            <dt>{t('protocol')}</dt><dd>{parsed.protocol}</dd>
            <dt>{t('host')}</dt><dd>{parsed.host}</dd>
            <dt>{t('path')}</dt><dd>{displayPath(parsed.pathname)}</dd>
            {parsed.hash && (<><dt>{t('hash')}</dt><dd>{parsed.hash}</dd></>)}
            {[...parsed.searchParams].map(([k, v], i) => (<Fragment key={i}><dt>?{k}</dt><dd>{v}</dd></Fragment>))}
          </dl>
        </Panel>
      )}
    </Stack>
  );
}
