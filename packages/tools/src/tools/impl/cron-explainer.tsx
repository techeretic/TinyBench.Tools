import { useMemo, useState } from 'react';
import cronstrue from 'cronstrue';
import { Segmented } from '../../components/ui';
import { Panel, Row, Stack } from '../../components/ds';
import { date } from '../../i18n';

const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
const DAYS = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];
const SHORTCUTS: Record<string, string> = {
  '@yearly': '0 0 1 1 *', '@annually': '0 0 1 1 *', '@monthly': '0 0 1 * *', '@weekly': '0 0 * * 0',
  '@daily': '0 0 * * *', '@midnight': '0 0 * * *', '@hourly': '0 * * * *',
};
const PRESETS: [string, string][] = [
  ['*/5 * * * *', 'Every 5 minutes'], ['0 * * * *', 'Hourly'], ['0 9 * * 1-5', 'Weekdays at 9:00'],
  ['30 2 * * *', 'Daily at 2:30'], ['0 0 * * 0', 'Sundays at midnight'], ['0 0 1 * *', 'First of the month'], ['0 */6 * * *', 'Every 6 hours'],
];
const FIELDS = [
  { name: 'Minute', min: 0, max: 59 },
  { name: 'Hour', min: 0, max: 23 },
  { name: 'Day of month', min: 1, max: 31 },
  { name: 'Month', min: 1, max: 12, names: MONTHS },
  { name: 'Day of week', min: 0, max: 7, names: DAYS },
];

// As in cron: a day field that starts with * (also * with a step) means a day has to match both, otherwise either.
interface Parsed { sets: Set<number>[]; bothDays: boolean }

function parseField(src: string, f: (typeof FIELDS)[number]): Set<number> {
  const out = new Set<number>();
  const num = (s: string) => {
    const i = f.names?.indexOf(s.toUpperCase()) ?? -1;
    const v = i >= 0 ? i + (f.name === 'Month' ? 1 : 0) : /^\d+$/.test(s) ? Number(s) : NaN;
    if (isNaN(v) || v < f.min || v > f.max) throw new Error(`${f.name}: “${s}” is not between ${f.min} and ${f.max}.`);
    return v;
  };
  for (const part of src.split(',')) {
    const [range, stepStr, ...more] = part.split('/');
    const step = stepStr === undefined ? 1 : Number(stepStr);
    if (more.length || !Number.isInteger(step) || step < 1) throw new Error(`${f.name}: bad step “${[stepStr, ...more].join('/')}”.`);
    let lo: number, hi: number;
    if (range === '*') [lo, hi] = [f.min, f.max];
    else if (range.includes('-')) { const [a, b] = range.split('-'); lo = num(a); hi = num(b); if (lo > hi) throw new Error(`${f.name}: range “${range}” runs backwards.`); }
    else { lo = num(range); hi = stepStr === undefined ? lo : f.max; }
    for (let v = lo; v <= hi; v += step) out.add(f.name === 'Day of week' && v === 7 ? 0 : v);
  }
  return out;
}

function parse(expr: string): Parsed {
  const e = SHORTCUTS[expr.trim().toLowerCase()] ?? expr.trim();
  const parts = e.split(/\s+/);
  if (parts.length !== 5) throw new Error(`Expected 5 fields (minute hour day month weekday), got ${parts.length}.`);
  return { sets: parts.map((p, i) => parseField(p, FIELDS[i])), bothDays: parts[2].startsWith('*') || parts[4].startsWith('*') };
}

function nextRuns(p: Parsed, utc: boolean, count: number): Date[] {
  const [mins, hours, doms, months, dows] = p.sets;
  const g = (d: Date) => utc
    ? { mo: d.getUTCMonth() + 1, dom: d.getUTCDate(), dow: d.getUTCDay(), h: d.getUTCHours(), m: d.getUTCMinutes() }
    : { mo: d.getMonth() + 1, dom: d.getDate(), dow: d.getDay(), h: d.getHours(), m: d.getMinutes() };
  const dayOk = (dom: number, dow: number) =>
    p.bothDays ? doms.has(dom) && dows.has(dow) : doms.has(dom) || dows.has(dow);
  const d = new Date(Math.floor(Date.now() / 60000) * 60000 + 60000);
  const out: Date[] = [];
  for (let guard = 0; out.length < count && guard < 200000; guard++) {
    const t = g(d);
    if (!months.has(t.mo)) { utc ? d.setUTCMonth(d.getUTCMonth() + 1, 1) : d.setMonth(d.getMonth() + 1, 1); utc ? d.setUTCHours(0, 0) : d.setHours(0, 0); continue; }
    if (!dayOk(t.dom, t.dow)) { utc ? d.setUTCDate(d.getUTCDate() + 1) : d.setDate(d.getDate() + 1); utc ? d.setUTCHours(0, 0) : d.setHours(0, 0); continue; }
    if (!hours.has(t.h)) { utc ? d.setUTCHours(d.getUTCHours() + 1, 0) : d.setHours(d.getHours() + 1, 0); continue; }
    if (!mins.has(t.m)) { d.setTime(d.getTime() + 60000); continue; }
    out.push(new Date(d));
    d.setTime(d.getTime() + 60000);
  }
  return out;
}

export default function CronExplainer() {
  const [expr, setExpr] = useState('0 9 * * 1-5');
  const [utc, setUtc] = useState<'local' | 'utc'>('local');

  const r = useMemo(() => {
    try {
      const p = parse(expr);
      const e = SHORTCUTS[expr.trim().toLowerCase()] ?? expr.trim();
      let text = '';
      try { text = cronstrue.toString(e, { use24HourTimeFormat: true, verbose: true, logicalAndDayFields: p.bothDays }); } catch { /* our parser already validated it */ }
      return { text, runs: nextRuns(p, utc === 'utc', 8), parts: e.split(/\s+/), error: '' };
    } catch (err) {
      return { text: '', runs: [], parts: [], error: (err as Error).message };
    }
  }, [expr, utc]);

  const fmt = (d: Date) => date(d, { weekday: 'short', year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: utc === 'utc' ? 'UTC' : undefined });

  return (
    <Stack>
      <div>
        <label htmlFor="cron-in">Cron expression</label>
        <input id="cron-in" type="text" value={expr} onChange={(e) => setExpr(e.target.value)} spellCheck={false} className="mono u-fs-1_15rem" />
      </div>
      <div className="chips flush">
        {PRESETS.map(([v, l]) => <button key={v} type="button" className="chip" onClick={() => setExpr(v)}>{l}</button>)}
      </div>
      {r.error ? <p className="error">{r.error}</p> : (
        <>
          <Panel result>
            <div className="u-fs-1_15rem-fw-650">{r.text || 'Valid expression'}</div>
            <div className="stat-grid u-mt-0_6rem-cols-repeat-5-minmax-0-1fr">
              {r.parts.map((p, i) => <div className="stat" key={i}><b className="mono u-fs-1rem">{p}</b><span>{FIELDS[i].name}</span></div>)}
            </div>
          </Panel>
          <Panel>
            <Row className="u-items-center-mb-0_4rem">
              <b>Next runs</b>
              <span className="shrink push"><Segmented value={utc} onChange={setUtc} options={[{ value: 'local', label: 'Local time' }, { value: 'utc', label: 'UTC' }]} /></span>
            </Row>
            {r.runs.length ? (
              <table className="list"><tbody>{r.runs.map((d, i) => <tr key={i}><td className="mono">{fmt(d)}</td></tr>)}</tbody></table>
            ) : <p className="muted">This schedule never runs (for example, February 30th).</p>}
          </Panel>
        </>
      )}
      <p className="muted small">When both day-of-month and day-of-week are set, cron runs when <em>either</em> matches, or only when both do if one of them starts with <code>*</code>, like <code>*/2</code>. Shortcuts like <code>@daily</code> and <code>@hourly</code> work too.</p>
    </Stack>
  );
}
