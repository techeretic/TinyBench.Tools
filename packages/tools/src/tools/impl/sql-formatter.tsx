import { useMemo, useState } from 'react';
import { format, type SqlLanguage } from 'sql-formatter';
import { CopyButton, Segmented, tu } from '../../components/ui';
import { toolsConfig } from '../../config';
import { messages } from '../../i18n';
import en from '../../i18n/en/sql-formatter';
import { Grid2, Row, Stack } from '../../components/ds';
import { minifySql } from '../../lib/sql-minify';

const t = messages('sql-formatter', en);

/** Names of databases. The standard has a name that is translated. */
const DIALECTS: [SqlLanguage, string][] = [
  ['sql', ''], ['postgresql', 'PostgreSQL'], ['mysql', 'MySQL'], ['mariadb', 'MariaDB'], ['sqlite', 'SQLite'],
  ['transactsql', 'SQL Server (T-SQL)'], ['plsql', 'Oracle PL/SQL'], ['bigquery', 'BigQuery'], ['snowflake', 'Snowflake'],
  ['redshift', 'Redshift'], ['spark', 'Spark SQL'], ['trino', 'Trino / Presto'], ['db2', 'DB2'], ['duckdb', 'DuckDB'],
];

type Mode = 'format' | 'minify';
type Case = 'upper' | 'lower' | 'preserve';

const SAMPLE = `select u.id, u.name, count(o.id) as orders, sum(o.total) as revenue from users u left join orders o on o.user_id = u.id and o.status = 'paid' where u.created_at >= '2026-01-01' group by u.id, u.name having count(o.id) > 2 order by revenue desc limit 20;`;

export default function SqlFormatter() {
  const [input, setInput] = useState(SAMPLE);
  const [mode, setMode] = useState<Mode>('format');
  const [lang, setLang] = useState<SqlLanguage>('sql');
  const [kcase, setKcase] = useState<Case>('upper');
  const [indent, setIndent] = useState<'2' | '4' | 'tab'>('2');

  const { output, error } = useMemo(() => {
    if (!input.trim()) return { output: '', error: '' };
    if (mode === 'minify') return { output: minifySql(input, lang), error: '' };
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
        <Segmented<Mode> value={mode} onChange={setMode} options={[{ value: 'format', label: t('format') }, { value: 'minify', label: tu('minify') }]} />
        <div className="shrink u-minw-180">
          <select value={lang} onChange={(e) => setLang(e.target.value as SqlLanguage)} aria-label={t('dialect')}>{DIALECTS.map(([v, l]) => <option key={v} value={v}>{l || t('standard')}</option>)}</select>
        </div>
        {mode === 'format' && (
          <>
            <Segmented<Case> value={kcase} onChange={setKcase} options={[{ value: 'upper', label: t('upper') }, { value: 'lower', label: t('lower') }, { value: 'preserve', label: t('keep') }]} />
            <Segmented value={indent} onChange={setIndent} options={[{ value: '2', label: '2' }, { value: '4', label: '4' }, { value: 'tab', label: tu('tab') }]} />
          </>
        )}
        <span className="shrink push"><CopyButton text={output} /></span>
      </Row>
      <Grid2>
        <div>
          <label>SQL</label>{/* text-ok: a name */}
          <textarea className="u-minh-360" value={input} onChange={(e) => setInput(e.target.value)} spellCheck={false} />
        </div>
        <div>
          <label>{mode === 'format' ? t('formatted') : t('minified')}</label>
          {error && toolsConfig().language !== 'en' && <p className="error">{t('bad')}</p>}
          {error ? <pre className="error output">{error}</pre> : <textarea className="u-minh-360" readOnly value={output} spellCheck={false} />}
        </div>
      </Grid2>
    </Stack>
  );
}
