import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { MARKS, tu } from '../../components/ui';
import { Button, Checkbox, Dropzone, ErrorText, Field, KV, Note, Panel, Row, Segmented, Stack, Stat, StatGrid, downloadBlob, formatBytes } from '../../components/ds';
import { columnStats, compareCells, decimalComma, exportRows, headerNames, toNumber, type ExportFormat } from '../../lib/csv';
import { commas, messages, number } from '../../i18n';
import en from '../../i18n/en/csv-viewer';
import type { ErrorReply } from '../../i18n/errors';
import { errorText } from '../../i18n/error-text';

const t = messages('csv-viewer', en);

const ROW_H = 32;
const VIEW_H = 520;
const SAMPLE = `name,city,joined,orders,total,active
Ada Lovelace,London,2024-01-15,12,"1,204.50",true
Grace Hopper,New York,2023-11-02,30,3310.00,true
Alan Turing,Manchester,2024-03-20,4,98.75,false
Katherine Johnson,Hampton,2022-07-09,18,2045.10,true
Linus Torvalds,Portland,2024-02-28,7,310.00,true
Margaret Hamilton,Boston,2023-05-17,22,1980.40,false
Tim Berners-Lee,Geneva,2021-12-01,15,1500.00,true
Radia Perlman,Seattle,2024-04-11,9,875.25,true
`;

const DELIMS = [['', 'auto'], [',', 'comma'], [';', 'semicolon'], ['\t', 'tab'], ['|', 'pipe']] as const;
const delimName = (d: string) => { const own = ({ ',': 'isComma', ';': 'isSemicolon', '\t': 'isTab', '|': 'isPipe' } as const)[d]; return own ? t(own) : JSON.stringify(d); };
const SIGNS = '= + - @';
/** What Papa Parse can find wrong with a row. */
const PROBLEM: Record<string, 'openQuote' | 'strayQuote'> = { MissingQuotes: 'openQuote', InvalidQuotes: 'strayQuote' };

interface Parsed { rows: string[][]; delimiter: string; errors: { row?: number; code: string }[]; errorCount: number; json: boolean }

function parse(source: File | string, delimiter: string): Promise<Parsed> {
  return new Promise((resolve, reject) => {
    const w = new Worker(new URL('../../lib/csv.worker.ts', import.meta.url), { type: 'module' });
    w.onmessage = (e) => { w.terminate(); e.data.ok ? resolve({ errorCount: 0, ...e.data }) : reject(e.data.error); };
    w.onerror = (e) => { w.terminate(); reject(e.message || { code: 'tableNotStarted' }); };
    w.postMessage({ source, delimiter });
  });
}

/** A figure we worked out. A small one keeps four digits that say something. */
const fmtNum = (n: number) => number(n, n && Math.abs(n) < 0.01 ? { maximumSignificantDigits: 4 } : { maximumFractionDigits: 4 });
/** A number from the data, with every digit it has. */
const fmtCell = (n: number) => number(n, { maximumFractionDigits: 20 });

export default function CsvViewer() {
  const [source, setSource] = useState<File | string | null>(null);
  const [paste, setPaste] = useState('');
  const [mode, setMode] = useState<'file' | 'paste'>('file');
  const [delim, setDelim] = useState('');
  const [data, setData] = useState<Parsed | null>(null);
  const [hasHeader, setHasHeader] = useState(true);
  const [query, setQuery] = useState('');
  const [filterCol, setFilterCol] = useState(-1);
  const [sort, setSort] = useState<{ col: number; dir: 1 | -1 } | null>(null);
  const [statsCol, setStatsCol] = useState(0);
  const [fmt, setFmt] = useState<ExportFormat>('csv');
  const [guard, setGuard] = useState(false);
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ErrorReply>('');
  const [scrollTop, setScrollTop] = useState(0);
  const scroller = useRef<HTMLDivElement>(null);

  /* Parse whenever the source or delimiter changes */
  useEffect(() => {
    if (!source) return;
    let live = true;
    setBusy(true); setError('');
    const timer = setTimeout(() => {
      parse(source, delim)
        .then((d) => {
          if (!live) return;
          setData(d); setSort(null); setQuery(''); setFilterCol(-1); setStatsCol(0);
          scroller.current?.scrollTo(0, 0); setScrollTop(0);
        })
        .catch((e) => { if (live) { setData(null); setError(e as ErrorReply); } }) // not the last file's rows under this one's name
        .finally(() => live && setBusy(false));
    }, typeof source === 'string' ? 300 : 0);
    return () => { live = false; clearTimeout(timer); };
  }, [source, delim]);

  const width = useMemo(() => (data ? data.rows.reduce((m, r) => Math.max(m, r.length), 0) : 0), [data]);
  const header = useMemo(() => headerNames(data?.rows[0], width, hasHeader, (place) => t('column', { number: String(place) })), [data, width, hasHeader]);
  const body = useMemo(() => (data ? (hasHeader ? data.rows.slice(1) : data.rows) : []), [data, hasHeader]);

  /* Which columns write numbers with a decimal comma */
  const comma = useMemo(() => header.map((_, c) => decimalComma(body.slice(0, 5000).map((r) => r[c] ?? ''), data?.delimiter ?? '')), [header, body, data]);

  /* Filter, then sort, as row indexes into body */
  const q = useDeferredValue(query.trim().toLowerCase());
  const view = useMemo(() => {
    let idx = body.map((_, i) => i);
    if (q) idx = idx.filter((i) => (filterCol < 0 ? body[i].some((c) => c.toLowerCase().includes(q)) : (body[i][filterCol] ?? '').toLowerCase().includes(q)));
    if (sort) idx.sort((a, b) => compareCells(body[a][sort.col] ?? '', body[b][sort.col] ?? '', comma[sort.col]) * sort.dir || a - b);
    return idx;
  }, [body, q, filterCol, sort, comma]);

  /* Column widths and numeric alignment from a sample */
  const cols = useMemo(() => header.map((h, c) => {
    const sample = body.slice(0, 200).map((r) => r[c] ?? '');
    const len = Math.max(h.length + 2, ...sample.map((v) => v.length));
    const filled = sample.filter((v) => v.trim());
    return { w: Math.max(80, Math.min(340, len * 8.4 + 30)), num: filled.length > 0 && filled.every((v) => toNumber(v, comma[c]) !== null) };
  }), [header, body, comma]);
  const tableW = 56 + cols.reduce((s, c) => s + c.w, 0);

  const stats = useMemo(() => (data && header.length ? columnStats(view.map((i) => body[i][statsCol] ?? ''), comma[statsCol]) : null), [data, header, view, body, statsCol, comma]);

  /* Virtual window */
  const start = Math.max(0, Math.floor(scrollTop / ROW_H) - 8);
  const end = Math.min(view.length, Math.ceil((scrollTop + VIEW_H) / ROW_H) + 8);

  const toggleSort = (c: number) => setSort((s) => (!s || s.col !== c ? { col: c, dir: 1 } : s.dir === 1 ? { col: c, dir: -1 } : null));

  const exportText = () => exportRows(header, view.map((i) => body[i]), fmt, { hasHeader, guardFormulas: guard });
  const base = source instanceof File ? source.name.replace(/\.[^.]+$/, '') : t('fileName');
  const ext = { csv: 'csv', tsv: 'tsv', json: 'json', markdown: 'md' }[fmt];
  const mime = { csv: 'text/csv', tsv: 'text/tab-separated-values', json: 'application/json', markdown: 'text/markdown' }[fmt];
  const doDownload = async () => downloadBlob(new Blob([await exportText()], { type: `${mime};charset=utf-8` }), `${base}.${ext}`);
  const doCopy = async () => {
    try { await navigator.clipboard.writeText(await exportText()); } catch { return; /* clipboard blocked */ }
    setCopied(true); setTimeout(() => setCopied(false), 1500);
  };

  return (
    <Stack>
      <Segmented value={mode} onChange={setMode} options={[{ value: 'file', label: t('open') }, { value: 'paste', label: t('paste') }]} />
      {mode === 'file' ? (
        <Dropzone accept=".csv,.tsv,.txt,.json,text/csv,text/tab-separated-values,application/json,text/plain" multiple={false} onFiles={(fs) => fs[0] && setSource(fs[0])}>
          {source instanceof File ? t.rich('dropReplace', MARKS, { name: source.name, size: formatBytes(source.size) }) : t.rich('drop', MARKS)}
        </Dropzone>
      ) : (
        <Field label={t('pasteLabel')} htmlFor="csv-paste">
          <textarea id="csv-paste" rows={8} className="mono" value={paste} spellCheck={false} onChange={(e) => { setPaste(e.target.value); setSource(e.target.value); }} placeholder={'name,age\nAda,36'} />{/* text-ok: data */}
        </Field>
      )}
      <Row align="center">
        <div>
          <label>{t('delimiter')}</label>
          <Segmented<string> value={delim} onChange={setDelim} options={DELIMS.map(([value, name]) => ({ value, label: t(name) }))} />
        </div>
        <Checkbox atInput label={t('header')} checked={hasHeader} onChange={(e) => { setHasHeader(e.target.checked); setSort(null); }} />
        {!data && <Button compact variant="ghost" onClick={() => { setMode('paste'); setPaste(SAMPLE); setSource(SAMPLE); }}>{t('sample')}</Button>}
      </Row>
      {busy && <Note>{t('parsing')}</Note>}
      <ErrorText>{errorText(error)}</ErrorText>

      {data && (
        <>
          <StatGrid>
            <Stat value={number(body.length)} label={t('rows')} />
            <Stat value={header.length} label={t('columns')} />
            <Stat value={data.json ? 'JSON' : delimName(data.delimiter)} label={data.json ? t('source') : t('isDelimiter')} />
            {q && <Stat value={number(view.length)} label={t('matching')} />}
          </StatGrid>
          {data.errorCount > 0 && (
            <Note>{t('unclean', { n: data.errorCount, problems: data.errors.slice(0, 3).map((e) => { const problem = PROBLEM[e.code] ? t(PROBLEM[e.code]) : e.code; return e.row === undefined ? problem : t('inRow', { row: String(e.row), problem }); }).join(' · ') })}</Note>
          )}

          <Row>
            <Field label={t('filter')} htmlFor="csv-q"><input id="csv-q" type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t('contains')} /></Field>
            <Field label={t('inColumn')} htmlFor="csv-qc">
              <select id="csv-qc" value={filterCol} onChange={(e) => setFilterCol(Number(e.target.value))}>
                <option value={-1}>{t('allColumns')}</option>
                {header.map((h, i) => <option key={i} value={i}>{h}</option>)}
              </select>
            </Field>
          </Row>

          <div
            ref={scroller}
            className="csv-scroll"
            style={{ maxHeight: VIEW_H }}
            onScroll={(e) => setScrollTop(e.currentTarget.scrollTop)}
            tabIndex={0}
            aria-label={t('table')}
          >
            <table className="csv-table" style={{ width: tableW }} aria-rowcount={view.length + 1}>
              <colgroup><col className="u-w-56" />{cols.map((c, i) => <col key={i} style={{ width: c.w }} />)}</colgroup>
              <thead>
                <tr>
                  <th className="csv-rownum" scope="col">#</th>
                  {header.map((h, c) => (
                    <th key={c} scope="col" aria-sort={sort?.col === c ? (sort.dir === 1 ? 'ascending' : 'descending') : 'none'} className={cols[c]?.num ? 'num' : ''}>
                      <button type="button" onClick={() => toggleSort(c)} title={t('sortBy', { column: h })} aria-label={t('sortBy', { column: h })}>
                        <span className="csv-h">{h}</span>
                        <span className="csv-sort" aria-hidden>{sort?.col === c ? (sort.dir === 1 ? '▲' : '▼') : ''}</span>
                      </button>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {start > 0 && <tr aria-hidden className="csv-spacer"><td colSpan={header.length + 1} style={{ height: start * ROW_H }} /></tr>}
                {view.slice(start, end).map((i, k) => (
                  <tr key={i} aria-rowindex={start + k + 2}>
                    <td className="csv-rownum">{i + 1}</td>
                    {header.map((_, c) => {
                      const v = body[i][c] ?? '';
                      return <td key={c} className={cols[c]?.num ? 'num' : ''} title={v.length > 30 ? v : undefined}>{v}</td>;
                    })}
                  </tr>
                ))}
                {end < view.length && <tr aria-hidden className="csv-spacer"><td colSpan={header.length + 1} style={{ height: (view.length - end) * ROW_H }} /></tr>}
              </tbody>
            </table>
            {view.length === 0 && <p className="note csv-empty">{t('noRows')}</p>}
          </div>
          <Note>{t('sortNote')}</Note>

          <Panel>
            <Stack>
              <Field label={t('stats')} htmlFor="csv-sc">
                <select id="csv-sc" value={statsCol} onChange={(e) => setStatsCol(Number(e.target.value))}>
                  {header.map((h, i) => <option key={i} value={i}>{h}</option>)}
                </select>
              </Field>
              {stats && (
                <KV items={[
                  [t('type'), t(stats.type)],
                  [t('values'), [t('filled', { n: stats.count - stats.empty }), t('blank', { n: stats.empty }), t('unique', { n: stats.unique })].join(' · ')],
                  ...(stats.type === 'number' ? [
                    [t('minMax'), `${fmtCell(Number(stats.min))} / ${fmtCell(Number(stats.max))}`],
                    [t('meanMedian'), `${fmtNum(stats.mean!)} / ${fmtNum(stats.median!)}`],
                    [t('sum'), fmtNum(stats.sum!)],
                  ] as [string, string][] : []),
                  ...(stats.type === 'date' ? [[t('earliestLatest'), `${stats.min} / ${stats.max}`]] as [string, string][] : []),
                  [t('common'), stats.top.length ? commas(stats.top.map(([v, n]) => `${v} (${number(n)})`)) : '—'],
                ]} />
              )}
              {!!stats?.notNumbers && <Note>{t('notNumbers', { n: stats.notNumbers })}</Note>}
              {q && <Note>{t('cover', { n: view.length })}</Note>}
            </Stack>
          </Panel>

          <Panel>
            <Stack>
              <Row align="center">
                <div>
                  <label>{q || sort ? t('exportView') : t('exportAll')}</label>
                  <Segmented<ExportFormat> value={fmt} onChange={setFmt} options={[{ value: 'csv', label: 'CSV' }, { value: 'tsv', label: 'TSV' }, { value: 'json', label: 'JSON' }, { value: 'markdown', label: 'Markdown' }]} />{/* text-ok: names of formats */}
                </div>
              </Row>
              {(fmt === 'csv' || fmt === 'tsv') && (
                <Checkbox label={t('guard', { signs: SIGNS })} checked={guard} onChange={(e) => setGuard(e.target.checked)} />
              )}
              {fmt === 'json' && !hasHeader && <Note>{t('arrays')}</Note>}
              <Row align="center">
                <Button variant="primary" icon="download" onClick={doDownload}>{tu('downloadAs', { format: `.${ext}` })}</Button>
                <Button icon={copied ? 'check' : 'copy'} onClick={doCopy}>{copied ? tu('copied') : tu('copy')}</Button>
              </Row>
            </Stack>
          </Panel>
        </>
      )}
    </Stack>
  );
}
