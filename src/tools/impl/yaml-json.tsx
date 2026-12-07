import { useMemo, useState } from 'react';
import { parseAllDocuments, stringify } from 'yaml';
import { CopyButton, Segmented } from '../../components/ui';
import { Grid2, Row, Stack } from '../../components/ds';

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
      if (dir === 'y2j') {
        const docs = parseAllDocuments(input, { prettyErrors: true });
        if (!Array.isArray(docs)) throw new Error('Could not parse YAML.');
        const err = docs.flatMap((d) => d.errors)[0];
        if (err) throw new Error(err.message);
        const values = docs.map((d) => d.toJS({ maxAliasCount: 1000 }));
        return { output: JSON.stringify(values.length === 1 ? values[0] : values, null, n), error: '' };
      }
      return { output: stringify(JSON.parse(input), { indent: n, lineWidth: 0 }), error: '' };
    } catch (e) {
      return { output: '', error: (e as Error).message };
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
        <Segmented value={indent} onChange={setIndent} options={[{ value: '2', label: '2 spaces' }, { value: '4', label: '4 spaces' }]} />
        <span className="shrink push"><CopyButton text={output} /></span>
      </Row>
      <Grid2>
        <div>
          <label>{dir === 'y2j' ? 'YAML' : 'JSON'}</label>
          <textarea className="u-minh-360" value={input} onChange={(e) => setInput(e.target.value)} spellCheck={false} />
        </div>
        <div>
          <label>{dir === 'y2j' ? 'JSON' : 'YAML'} {output && !error && <span className="ok">· valid</span>}</label>
          {error ? <pre className="error output">{error}</pre> : <textarea className="u-minh-360" readOnly value={output} spellCheck={false} />}
        </div>
      </Grid2>
      <p className="muted small">Switching direction carries the current output over as the new input. Multi-document YAML (separated by <code>---</code>) becomes a JSON array.</p>
    </Stack>
  );
}
