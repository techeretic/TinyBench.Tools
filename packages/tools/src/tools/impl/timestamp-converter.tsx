import { useEffect, useMemo, useState } from 'react';
import { CopyButton, MARKS } from '../../components/ui';
import { Button, Panel, Row, Stack } from '../../components/ds';
import { locale, messages, relativeTime } from '../../i18n';
import en from '../../i18n/en/timestamp-converter';

const t = messages('timestamp-converter', en);

const localZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
const zones: string[] = (() => {
  // UTC, and older names of zones, aren't in the browser's list.
  try { return [...new Set(['UTC', localZone, ...Intl.supportedValuesOf('timeZone')])].sort(); }
  catch { return ['UTC', localZone]; }
})();

/**
 * A date with the year last, in the order the page writes dates: 3/12/2026 is 3 December in Spain and
 * March 12 in the US. The browser would always read it the American way. Null for anything else.
 */
function yearLast(s: string): Date | null {
  const m = /^(\d{1,2})([./-])(\d{1,2})\2(\d{4})(?:,?\s+(\d{1,2}):(\d{2})(?::(\d{2}))?)?$/.exec(s);
  if (!m) return null;
  const order = new Intl.DateTimeFormat(locale()).formatToParts(0).map((p) => p.type).filter((t) => t === 'day' || t === 'month');
  const [a, b, y, h, min, sec] = [m[1], m[3], m[4], m[5] ?? 0, m[6] ?? 0, m[7] ?? 0].map(Number);
  const [day, month] = order[0] === 'day' ? [a, b] : [b, a];
  const d = new Date(y, month - 1, day, h, min, sec);
  return d.getMonth() === month - 1 && d.getDate() === day && h < 24 && min < 60 && sec < 60 ? d : new Date(NaN);
}

/** Interpret input as a date. Numbers are seconds, ms, µs or ns depending on magnitude. */
function parse(input: string): { date: Date; unit?: 'readSeconds' | 'readMilliseconds' | 'readMicroseconds' | 'readNanoseconds' } | { error: string } | null {
  const s = input.trim();
  if (!s) return null;
  if (/^-?\d+([.,]\d+)?$/.test(s)) {
    const n = Number(s.replace(',', '.'));
    const abs = Math.abs(n);
    const [ms, unit] = abs < 1e11 ? [n * 1000, 'readSeconds'] as const : abs < 1e14 ? [n, 'readMilliseconds'] as const : abs < 1e17 ? [n / 1e3, 'readMicroseconds'] as const : [n / 1e6, 'readNanoseconds'] as const;
    const date = new Date(ms);
    return isNaN(date.getTime()) ? { error: t('outOfRange') } : { date, unit };
  }
  const date = yearLast(s) ?? new Date(s);
  return isNaN(date.getTime()) ? { error: t('badDate', { example: '2026-12-03 14:30' }) } : { date };
}

function relative(d: Date, now: number) {
  const diff = (d.getTime() - now) / 1000;
  const units: [Intl.RelativeTimeFormatUnit, number][] = [['year', 31536000], ['month', 2592000], ['week', 604800], ['day', 86400], ['hour', 3600], ['minute', 60], ['second', 1]];
  for (const [u, sec] of units) if (Math.abs(diff) >= sec || u === 'second') return relativeTime(Math.round(diff / sec), u);
  return '';
}

function inZone(d: Date, timeZone: string) {
  const f = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23', timeZoneName: 'shortOffset' });
  const p = Object.fromEntries(f.formatToParts(d).map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute}:${p.second} ${p.timeZoneName}`;
}

export default function TimestampConverter() {
  const [input, setInput] = useState(() => String(Math.floor(Date.now() / 1000)));
  const [zone, setZone] = useState(localZone === 'UTC' ? 'America/New_York' : 'UTC');
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);

  const r = useMemo(() => parse(input), [input]);
  const rows = useMemo(() => {
    if (!r || 'error' in r) return [];
    const d = r.date;
    const sec = Math.floor(d.getTime() / 1000);
    return [
      [t('unixSeconds'), String(sec)],
      [t('unixMilliseconds'), String(d.getTime())],
      ['ISO 8601 (UTC)', d.toISOString()],
      ['UTC', d.toUTCString()],
      [t('yourTime', { zone: localZone }), inZone(d, localZone)],
      [zone, inZone(d, zone)],
      ['RFC 2822', d.toUTCString().replace('GMT', '+0000')],
    ] as [string, string][];
  }, [r, zone]);

  return (
    <Stack>
      <Row>
        <div>
          <label htmlFor="ts-in">{t('input')}</label>
          <input id="ts-in" type="text" value={input} onChange={(e) => setInput(e.target.value)} spellCheck={false} className="mono" placeholder="1764770000, 1764770000000, 2026-12-03T14:30:00Z…" />
        </div>
        <Button onClick={() => setInput(String(Math.floor(Date.now() / 1000)))}>{t('nowSeconds')}</Button>
        <Button onClick={() => setInput(String(Date.now()))}>{t('nowMilliseconds')}</Button>
      </Row>
      <p className="muted small">
        {t.rich('current', { b: (c) => <b className="mono">{c}</b> }, { seconds: String(Math.floor(now / 1000)) })}
        {r && 'date' in r && <> · {r.unit ? <>{t.rich(r.unit, MARKS)} · </> : null}{relative(r.date, now)}</>}
      </p>
      {r && 'error' in r && <p className="error">{r.error}</p>}
      {rows.length > 0 && (
        <Panel>
          <table className="list named"><tbody>
            {rows.map(([k, v], i) => (
              <tr key={i}><td className="muted u-w-32pc">{k}</td><td className="mono break">{v}</td><td className="u-w-90"><CopyButton text={v} className="btn ghost" /></td></tr>
            ))}
          </tbody></table>
        </Panel>
      )}
      <Row>
        <div className="u-maxw-320">
          <label htmlFor="ts-zone">{t('alsoIn')}</label>
          <select id="ts-zone" value={zone} onChange={(e) => setZone(e.target.value)}>{zones.map((z) => <option key={z}>{z}</option>)}</select>
        </div>
      </Row>
    </Stack>
  );
}
