import { useMemo, useState } from 'react';
import { CopyButton, Segmented } from '../../components/ui';
import { Button, Checkbox, Grid2, Row, Stack } from '../../components/ds';
import { openInTool } from '../../lib/handoff';
import { toolsConfig } from '../../config';
import { jsonErrorAt } from '../../lib/json-error';

type Mode = '2' | '4' | 'tab' | 'min';

function sortKeys(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(sortKeys);
  if (v && typeof v === 'object') {
    return Object.fromEntries(Object.keys(v as object).sort().map((k) => [k, sortKeys((v as Record<string, unknown>)[k])]));
  }
  return v;
}

function locate(text: string, msg: string) {
  if (/line \d+/.test(msg)) return msg;
  // Browsers don't always say where the problem is, so find it ourselves.
  const at = jsonErrorAt(text);
  return at ? `${at.reason} (line ${at.line}, column ${at.col})` : msg;
}

export default function JsonFormatter() {
  const [input, setInput] = useState('{"hello":"world","items":[1,2,3],"nested":{"ok":true}}');
  const [mode, setMode] = useState<Mode>('2');
  const [sort, setSort] = useState(false);

  const { output, error } = useMemo(() => {
    if (!input.trim()) return { output: '', error: '' };
    try {
      let v = JSON.parse(input);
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
        <Segmented<Mode> value={mode} onChange={setMode} options={[{ value: '2', label: '2 spaces' }, { value: '4', label: '4 spaces' }, { value: 'tab', label: 'Tab' }, { value: 'min', label: 'Minify' }]} />
        <Checkbox label="Sort keys" checked={sort} onChange={(e) => setSort(e.target.checked)} />
        <span className="shrink push"><Row><Button compact disabled={!!error || !input.trim()} onClick={() => openInTool('json-schema-validator', toolsConfig().href({ tool: 'json-schema-validator' }), [new File([input], 'data.json', { type: 'application/json' })])}>Validate against a schema</Button><CopyButton text={output} /></Row></span>
      </Row>
      <Grid2>
        <div>
          <label>Input</label>
          <textarea className="u-minh-360" value={input} onChange={(e) => setInput(e.target.value)} spellCheck={false} />
        </div>
        <div>
          <label>Output {error ? '' : output && <span className="ok">· valid JSON</span>}</label>
          {error ? <p className="error output">{error}</p> : <textarea className="u-minh-360" readOnly value={output} spellCheck={false} />}
        </div>
      </Grid2>
    </Stack>
  );
}
