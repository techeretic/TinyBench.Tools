import { Fragment, useMemo, useState, type ReactNode } from 'react';
import { Fixed, Grid2, Note, Output, Panel, Row, Stack } from '../../components/ds';
import { number } from '../../i18n';

const FLAGS = ['g', 'i', 'm', 's', 'u', 'y'] as const;
/** Matches that are counted and marked, and rows in the table. */
const MAX = 1000, MAX_ROWS = 100;
const FLAG_HELP: Record<string, string> = { g: 'global', i: 'ignore case', m: 'multiline', s: 'dotAll', u: 'unicode', y: 'sticky' };

export default function RegexTester() {
  const [pattern, setPattern] = useState('(\\w+)@(\\w+)\\.com');
  const [flags, setFlags] = useState('g');
  const [text, setText] = useState('Contact alice@example.com or bob@test.com for details.');
  const [replace, setReplace] = useState('');

  const { re, error } = useMemo(() => {
    try { return { re: new RegExp(pattern, flags), error: '' }; } catch (e) { return { re: null, error: (e as Error).message }; }
  }, [pattern, flags]);

  const found = useMemo(() => {
    if (!re || !pattern) return [];
    const r = new RegExp(re.source, re.flags.includes('g') ? re.flags : re.flags + 'g');
    const out: RegExpExecArray[] = [];
    let m: RegExpExecArray | null;
    while ((m = r.exec(text)) && out.length <= MAX) {
      out.push(m);
      if (m[0] === '') r.lastIndex++;
      if (!re.flags.includes('g')) break;
    }
    return out;
  }, [re, text, pattern]);

  const more = found.length > MAX;
  const matches = useMemo(() => found.slice(0, MAX), [found]);

  const highlighted = useMemo(() => {
    const parts: ReactNode[] = [];
    let last = 0;
    matches.forEach((m, i) => {
      if (m.index > last) parts.push(text.slice(last, m.index));
      parts.push(<mark className="u-bg-color-mark-c-inherit-r-3" key={i}>{m[0] || '∅'}</mark>);
      last = m.index + m[0].length;
    });
    parts.push(text.slice(last));
    return parts;
  }, [matches, text]);

  const toggle = (f: string) => setFlags((cur) => (cur.includes(f) ? cur.replace(f, '') : cur + f));
  let replaced = '';
  try { replaced = re && replace ? text.replace(re, replace) : ''; } catch { /* ignore */ }

  return (
    <Stack>
      <Row>
        <div className="u-flex-3-1-300px">
          <label>Pattern</label>
          <input type="text" className="mono" value={pattern} onChange={(e) => setPattern(e.target.value)} spellCheck={false} />
        </div>
        <Fixed>
          <label>Flags</label>
          <div className="segmented">
            {FLAGS.map((f) => (
              <button key={f} type="button" title={FLAG_HELP[f]} className={flags.includes(f) ? 'on' : ''} onClick={() => toggle(f)}>{f}</button>
            ))}
          </div>
        </Fixed>
      </Row>
      {error && <p className="error">{error}</p>}
      <Grid2>
        <div><label>Test text</label><textarea value={text} onChange={(e) => setText(e.target.value)} spellCheck={false} /></div>
        <div>
          <label>{more ? `More than ${number(MAX)} matches` : `${matches.length} match${matches.length === 1 ? '' : 'es'}`}</label>
          <Output className="u-minh-180">{highlighted}</Output>
        </div>
      </Grid2>
      {matches.length > 0 && (
        <Panel className="u-ox-auto">
          <table className="list mono">
            <thead><tr><th>#</th><th>Index</th><th>Match</th>{matches[0].length > 1 && <th>Groups</th>}</tr></thead>
            <tbody>
              {matches.slice(0, MAX_ROWS).map((m, i) => (
                <tr key={i}>
                  <td>{i + 1}</td><td>{m.index}</td><td>{m[0]}</td>
                  {m.length > 1 && (
                    <td>{m.slice(1).map((g, j) => (<Fragment key={j}><span className="muted">${j + 1}:</span> {g ?? '—'}{'  '}</Fragment>))}
                      {m.groups && Object.entries(m.groups).map(([k, v]) => (<Fragment key={k}><span className="muted">{k}:</span> {v}{'  '}</Fragment>))}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </Panel>
      )}
      {matches.length > MAX_ROWS && <Note>The table has the first {MAX_ROWS} matches{more ? `, and the first ${number(MAX)} are marked in the text` : ''}.</Note>}
      <Grid2>
        <div><label>Replace with (supports $1, $&lt;name&gt;)</label><input type="text" className="mono" value={replace} onChange={(e) => setReplace(e.target.value)} /></div>
        {replace && <div><label>Result</label><Output>{replaced}</Output></div>}
      </Grid2>
    </Stack>
  );
}
