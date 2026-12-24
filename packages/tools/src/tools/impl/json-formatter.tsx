import { useMemo, useState } from 'react';
import { CopyButton, Segmented } from '../../components/ui';
import { Button, Checkbox, Grid2, Row, Stack } from '../../components/ds';
import { openInTool } from '../../lib/handoff';
import { toolsConfig } from '../../config';
import { isRaw, parseExact } from '../../lib/json-exact';
import { jsonErrorAt, jsonErrorText } from '../../lib/json-error';
import { messages } from '../../i18n';
import en from '../../i18n/en/json-formatter';

const t = messages('json-formatter', en);

type Mode = '2' | '4' | 'tab' | 'min';

function sortKeys(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(sortKeys);
  if (v && typeof v === 'object' && !isRaw(v)) {
    return Object.fromEntries(Object.keys(v as object).sort().map((k) => [k, sortKeys((v as Record<string, unknown>)[k])]));
  }
  return v;
}

function locate(text: string, msg: string) {
  // Browsers explain in English, and don't always say where the problem is, so find it ourselves.
  if (toolsConfig().language === 'en' && /line \d+/.test(msg)) return msg;
  const at = jsonErrorAt(text);
  return at ? jsonErrorText(at) : msg;
}

export default function JsonFormatter() {
  const [input, setInput] = useState('{"hello":"world","items":[1,2,3],"nested":{"ok":true}}');
  const [mode, setMode] = useState<Mode>('2');
  const [sort, setSort] = useState(false);

  const { output, error } = useMemo(() => {
    if (!input.trim()) return { output: '', error: '' };
    try {
      let v = parseExact(input);
      if (sort) v = sortKeys(v);
      const indent = mode === 'min' ? undefined : mode === 'tab' ? '\t' : Number(mode);
      return { output: JSON.stringify(v, null, indent), error: '' };
    } catch (e) {
      return { output: '', error: locate(input, (e as Error).message) };
    }
  }, [input, mode, sort]);

  return (
    <Stack>
      <Row>
        <Segmented<Mode> value={mode} onChange={setMode} options={[{ value: '2', label: t('spaces', { n: 2 }) }, { value: '4', label: t('spaces', { n: 4 }) }, { value: 'tab', label: t('tab') }, { value: 'min', label: t('minify') }]} />
        <Checkbox label={t('sortKeys')} checked={sort} onChange={(e) => setSort(e.target.checked)} />
        <span className="shrink push"><Row><Button compact disabled={!!error || !input.trim()} onClick={() => openInTool('json-schema-validator', toolsConfig().href({ tool: 'json-schema-validator' }), [new File([input], 'data.json', { type: 'application/json' })])}>{t('validate')}</Button><CopyButton text={output} /></Row></span>
      </Row>
      <Grid2>
        <div>
          <label>{t('input')}</label>
          <textarea className="u-minh-360" value={input} onChange={(e) => setInput(e.target.value)} spellCheck={false} />
        </div>
        <div>
          <label>{output && !error ? t.rich('outputValid', { ok: (c) => <span className="ok">{c}</span> }) : t('output')}</label>
          {error ? <p className="error output">{error}</p> : <textarea className="u-minh-360" readOnly value={output} spellCheck={false} />}
        </div>
      </Grid2>
    </Stack>
  );
}
