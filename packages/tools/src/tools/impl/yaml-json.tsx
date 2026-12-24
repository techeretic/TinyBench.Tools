import { useMemo, useState } from 'react';
import { CopyButton, Segmented, tu } from '../../components/ui';
import { toolsConfig } from '../../config';
import { messages } from '../../i18n';
import en from '../../i18n/en/yaml-json';
import { jsonProblem } from '../../lib/json-error';
import { Grid2, Row, Stack } from '../../components/ds';
import { jsonToYaml, yamlToJson } from '../../lib/yaml-convert';

const t = messages('yaml-json', en);

type Dir = 'y2j' | 'j2y';

const SAMPLE_YAML = `# A sample config
name: my-app
version: 1.4.2
replicas: 3
env:
  - name: NODE_ENV
    value: production
  - name: PORT
    value: "8080"
features:
  search: true
  beta: false
`;

export default function YamlJson() {
  const [dir, setDir] = useState<Dir>('y2j');
  const [input, setInput] = useState(SAMPLE_YAML);
  const [indent, setIndent] = useState<'2' | '4'>('2');

  const { output, error } = useMemo(() => {
    if (!input.trim()) return { output: '', error: '' };
    const n = Number(indent);
    try {
      return { output: (dir === 'y2j' ? yamlToJson : jsonToYaml)(input, n), error: '' };
    } catch (e) {
      return { output: '', error: dir === 'j2y' ? jsonProblem(input, (e as Error).message) : (e as Error).message };
    }
  }, [input, dir, indent]);

  const swap = (d: Dir) => {
    if (d === dir) return;
    if (output && !error) setInput(output);
    setDir(d);
  };

  return (
    <Stack>
      <Row>
        <Segmented<Dir> value={dir} onChange={swap} options={[{ value: 'y2j', label: 'YAML → JSON' }, { value: 'j2y', label: 'JSON → YAML' }]} />
        <Segmented value={indent} onChange={setIndent} options={[{ value: '2', label: tu('spaces', { n: 2 }) }, { value: '4', label: tu('spaces', { n: 4 }) }]} />
        <span className="shrink push"><CopyButton text={output} /></span>
      </Row>
      <Grid2>
        <div>
          <label>{dir === 'y2j' ? 'YAML' : 'JSON'}</label>
          <textarea className="u-minh-360" value={input} onChange={(e) => setInput(e.target.value)} spellCheck={false} />
        </div>
        <div>
          <label>{output && !error ? t.rich('valid', { ok: (c) => <span className="ok">{c}</span> }, { format: dir === 'y2j' ? 'JSON' : 'YAML' }) : dir === 'y2j' ? 'JSON' : 'YAML'}</label>
          {error && dir === 'y2j' && toolsConfig().language !== 'en' && <p className="error">{t('badYaml')}</p>}
          {error ? <pre className="error output">{error}</pre> : <textarea className="u-minh-360" readOnly value={output} spellCheck={false} />}
        </div>
      </Grid2>
      <p className="muted small">{t.rich('note', { code: (c) => <code>{c}</code> })}</p>
    </Stack>
  );
}
