import { useMemo, useState } from 'react';
import { Segmented } from '../../components/ui';
import { Button, Checkbox, Fixed, NumberInput, Panel, Row, Stack } from '../../components/ds';
import { commas, date, messages, number } from '../../i18n';
import en from '../../i18n/en/date-calculator';

const t = messages('date-calculator', en);

const pad = (n: number) => String(n).padStart(2, '0');
const toStr = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parse = (s: string) => { const [y, m, d] = s.split('-').map(Number); return y ? new Date(y, m - 1, d) : null; }; // local midnight
const DAY = 86400000;
const daysBetween = (a: Date, b: Date) => Math.round((Date.UTC(b.getFullYear(), b.getMonth(), b.getDate()) - Date.UTC(a.getFullYear(), a.getMonth(), a.getDate())) / DAY);
const fmt = (d: Date) => date(d, { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });

const addMonths = (d: Date, n: number) => {
  const r = new Date(d.getFullYear(), d.getMonth() + n, 1);
  r.setDate(Math.min(d.getDate(), new Date(r.getFullYear(), r.getMonth() + 1, 0).getDate()));
  return r;
};

/** Whole months from the earlier date (clamping the day, so Jan 31 + 1 month = Feb 28/29), then leftover days. */
function ymd(a: Date, b: Date) {
  const [x, y] = a <= b ? [a, b] : [b, a];
  let months = (y.getFullYear() - x.getFullYear()) * 12 + (y.getMonth() - x.getMonth());
  if (addMonths(x, months) > y) months--;
  const days = daysBetween(addMonths(x, months), y);
  return { years: Math.floor(months / 12), months: months % 12, days };
}

function workingDays(a: Date, b: Date, inclusive: boolean) {
  const [x, y] = a <= b ? [a, b] : [b, a];
  let n = 0;
  const d = new Date(x);
  const total = daysBetween(x, y) + (inclusive ? 1 : 0);
  for (let i = 0; i < total; i++) { const w = d.getDay(); if (w !== 0 && w !== 6) n++; d.setDate(d.getDate() + 1); }
  return n;
}

function addBusiness(d: Date, n: number) {
  const r = new Date(d);
  const step = n < 0 ? -1 : 1;
  let left = Math.abs(n);
  while (left > 0) { r.setDate(r.getDate() + step); if (r.getDay() !== 0 && r.getDay() !== 6) left--; }
  return r;
}

/** The smaller words after the number. */
const SMALL = { m: (c: string) => <span className="muted u-fs-1rem-fw-500">{c}</span> };

/** About 10,000 years. More would run past the last date there is. */
const MAX = { years: 10_000, months: 120_000, weeks: 520_000, days: 3_650_000 };

export default function DateCalculator() {
  const today = toStr(new Date());
  const [mode, setMode] = useState<'diff' | 'add'>('diff');
  const [a, setA] = useState(today);
  const [b, setB] = useState(`${new Date().getFullYear()}-12-31`);
  const [inclusive, setInclusive] = useState(false);
  const [base, setBase] = useState(today);
  const [amt, setAmt] = useState({ years: 0, months: 0, weeks: 0, days: 30 });
  const [sign, setSign] = useState<1 | -1>(1);
  const [business, setBusiness] = useState(false);

  const diff = useMemo(() => {
    const x = parse(a), y = parse(b);
    if (!x || !y) return null;
    const days = daysBetween(x, y);
    const abs = Math.abs(days) + (inclusive ? 1 : 0);
    return { days, abs, parts: ymd(x, y), work: workingDays(x, y, inclusive), x, y };
  }, [a, b, inclusive]);

  const added = useMemo(() => {
    const d = parse(base);
    if (!d) return null;
    if (business) return addBusiness(d, sign * (amt.days + amt.weeks * 5));
    const r = new Date(d);
    const day = r.getDate();
    r.setDate(1);
    r.setFullYear(r.getFullYear() + sign * amt.years);
    r.setMonth(r.getMonth() + sign * amt.months);
    r.setDate(Math.min(day, new Date(r.getFullYear(), r.getMonth() + 1, 0).getDate())); // Jan 31 + 1 month = Feb 28/29
    r.setDate(r.getDate() + sign * (amt.weeks * 7 + amt.days));
    return r;
  }, [base, amt, sign, business]);

  return (
    <Stack>
      <Segmented value={mode} onChange={setMode} options={[{ value: 'diff', label: t('difference') }, { value: 'add', label: t('change') }]} />
      {mode === 'diff' ? (
        <>
          <Row>
            <div><label htmlFor="dc-a">{t('startDate')}</label><input id="dc-a" type="date" value={a} onChange={(e) => setA(e.target.value)} /></div>
            <Button onClick={() => { setA(b); setB(a); }} aria-label={t('swap')}>⇄</Button>
            <div><label htmlFor="dc-b">{t('endDate')}</label><input id="dc-b" type="date" value={b} onChange={(e) => setB(e.target.value)} /></div>
            <Checkbox atInput label={t('includeEnd')} checked={inclusive} onChange={(e) => setInclusive(e.target.checked)} />
          </Row>
          {diff && (
            <Panel result>
              <div className="u-fs-1_8rem-fw-750">{t.rich(diff.days < 0 ? 'before' : diff.days === 0 && !inclusive ? 'sameDay' : 'apart', SMALL, { n: diff.abs })}</div>
              <div className="stat-grid u-mt-0_6rem">
                <div className="stat"><b>{commas([diff.parts.years && t('nYears', { n: diff.parts.years }), diff.parts.months && t('nMonths', { n: diff.parts.months }), t('nDays', { n: diff.parts.days })].filter((x) => !!x))}</b><span>{t('calendar')}</span></div>
                <div className="stat"><b>{t('weeksDays', { weeks: String(Math.floor(diff.abs / 7)), days: diff.abs % 7 })}</b><span>{t('weeks')}</span></div>
                <div className="stat"><b>{number(diff.work)}</b><span>{t('workingDays')}</span></div>
                <div className="stat"><b>{number(diff.abs * 24)}</b><span>{t('hours')}</span></div>
              </div>
              <p className="muted small u-m-0_6rem-0-0">{t('range', { from: fmt(diff.x), to: fmt(diff.y) })}</p>
            </Panel>
          )}
        </>
      ) : (
        <>
          <Row>
            <Fixed width={170}><label htmlFor="dc-base">{t('startDate')}</label><input id="dc-base" type="date" value={base} onChange={(e) => setBase(e.target.value)} /></Fixed>
            <Segmented value={String(sign)} onChange={(v) => setSign(Number(v) as 1 | -1)} options={[{ value: '1', label: t('add') }, { value: '-1', label: t('subtract') }]} />
            {(['years', 'months', 'weeks', 'days'] as const).filter((k) => !business || k === 'weeks' || k === 'days').map((k) => (
              <Fixed key={k} width={90}><label htmlFor={`dc-${k}`}>{t(k)}</label><NumberInput id={`dc-${k}`} whole min={0} max={MAX[k]} value={amt[k]} onValue={(n) => setAmt({ ...amt, [k]: n })} /></Fixed>
            ))}
            <Checkbox atInput label={t('workingOnly')} checked={business} onChange={(e) => setBusiness(e.target.checked)} />
          </Row>
          {added && (
            <Panel result>
              <div className="u-fs-1_6rem-fw-750">{fmt(added)}</div>
              <p className="muted u-m-0_3rem-0-0">{t(sign > 0 ? (business ? 'afterWorking' : 'after') : (business ? 'earlierWorking' : 'earlier'), { n: Math.abs(daysBetween(parse(base)!, added)), date: toStr(added) })}</p>
            </Panel>
          )}
        </>
      )}
    </Stack>
  );
}
