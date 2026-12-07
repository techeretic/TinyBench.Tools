import { useMemo, useState } from 'react';
import { format, type SqlLanguage } from 'sql-formatter';
import { CopyButton, Segmented } from '../../components/ui';
import { Grid2, Row, Stack } from '../../components/ds';

const DIALECTS: [SqlLanguage, string][] = [
  ['sql', 'Standard SQL'], ['postgresql', 'PostgreSQL'], ['mysql', 'MySQL'], ['mariadb', 'MariaDB'], ['sqlite', 'SQLite'],
  ['transactsql', 'SQL Server (T-SQL)'], ['plsql', 'Oracle PL/SQL'], ['bigquery', 'BigQuery'], ['snowflake', 'Snowflake'],
  ['redshift', 'Redshift'], ['spark', 'Spark SQL'], ['trino', 'Trino / Presto'], ['db2', 'DB2'], ['duckdb', 'DuckDB'],
];

type Mode = 'format' | 'minify';
type Case = 'upper' | 'lower' | 'preserve';

/** Collapse SQL onto one line, dropping comments but leaving string and identifier literals intact. */
function minify(sql: string) {
  let out = '';
  let i = 0;
  let space = false;
  while (i < sql.length) {
    const c = sql[i];
    if (c === '-' && sql[i + 1] === '-') { while (i < sql.length && sql[i] !== '\n') i++; space = true; continue; }
    if (c === '/' && sql[i + 1] === '*') { const end = sql.indexOf('*/', i + 2); i = end < 0 ? sql.length : end + 2; space = true; continue; }
    if (/\s/.test(c)) { space = true; i++; continue; }
    if (space && out && !/[(,;]$/.test(out) && !/[),;]/.test(c)) out += ' ';
    space = false;
    if (c === "'" || c === '"' || c === '`') {
      let j = i + 1;
      while (j < sql.length) { if (sql[j] === c) { if (sql[j + 1] === c) { j += 2; continue; } break; } j++; }
      out += sql.slice(i, j + 1);
      i = j + 1;
      continue;
    }
    out += c;
    i++;
  }
  return out.trim();
}

const SAMPLE = `select u.id, u.name, count(o.id) as orders, sum(o.total) as revenue from users u left join orders o on o.user_id = u.id and o.status = 'paid' where u.created_at >= '2026-01-01' group by u.id, u.name having count(o.id) > 2 order by revenue desc limit 20;`;

export default function SqlFormatter() {
  const [input, setInput] = useState(SAMPLE);
  const [mode, setMode] = useState<Mode>('format');
  const [lang, setLang] = useState<SqlLanguage>('sql');
  const [kcase, setKcase] = useState<Case>('upper');
  const [indent, setIndent] = useState<'2' | '4' | 'tab'>('2');

  const { output, error } = useMemo(() => {
    if (!input.trim()) return { output: '', error: '' };
    if (mode === 'minify') return { output: minify(input), error: '' };
    try {
      return {
        output: format(input, { language: lang, keywordCase: kcase, tabWidth: indent === 'tab' ? 2 : Number(indent), useTabs: indent === 'tab', linesBetweenQueries: 1 }),
        error: '',
      };
    } catch (e) {
      return { output: '', error: (e as Error).message.split('\n').slice(0, 3).join('\n') };
    }
  }, [input, mode, lang, kcase, indent]);

  return (
    <Stack>
      <Row>
        <Segmented<Mode> value={mode} onChange={setMode} options={[{ value: 'format', label: 'Format' }, { value: 'minify', label: 'Minify' }]} />
        {mode === 'format' && (
          <>
            <div className="shrink u-minw-180">
              <select value={lang} onChange={(e) => setLang(e.target.value as SqlLanguage)} aria-label="Dialect">{DIALECTS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
            </div>
            <Segmented<Case> value={kcase} onChange={setKcase} options={[{ value: 'upper', label: 'UPPER' }, { value: 'lower', label: 'lower' }, { value: 'preserve', label: 'Keep' }]} />
            <Segmented value={indent} onChange={setIndent} options={[{ value: '2', label: '2' }, { value: '4', label: '4' }, { value: 'tab', label: 'Tab' }]} />
          </>
        )}
        <span className="shrink push"><CopyButton text={output} /></span>
      </Row>
      <Grid2>
        <div>
          <label>SQL</label>
          <textarea className="u-minh-360" value={input} onChange={(e) => setInput(e.target.value)} spellCheck={false} />
        </div>
        <div>
          <label>{mode === 'format' ? 'Formatted' : 'Minified'}</label>
          {error ? <pre className="error output">{error}</pre> : <textarea className="u-minh-360" readOnly value={output} spellCheck={false} />}
        </div>
      </Grid2>
    </Stack>
  );
}
