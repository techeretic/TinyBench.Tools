import { useEffect, useMemo, useState } from 'react';
import { CopyButton } from '../../components/ui';
import { Button, Panel, Row, Stack } from '../../components/ds';

const localZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
const zones: string[] = (() => {
  try { return (Intl as unknown as { supportedValuesOf(k: string): string[] }).supportedValuesOf('timeZone'); }
  catch { return ['UTC', localZone]; }
})();

/** Interpret input as a date. Numbers are seconds, ms, µs or ns depending on magnitude. */
function parse(input: string): { date: Date; unit?: string } | { error: string } | null {
  const s = input.trim();
  if (!s) return null;
  if (/^-?\d+(\.\d+)?$/.test(s)) {
    const n = Number(s);
    const abs = Math.abs(n);
    const [ms, unit] = abs < 1e11 ? [n * 1000, 'seconds'] : abs < 1e14 ? [n, 'milliseconds'] : abs < 1e17 ? [n / 1e3, 'microseconds'] : [n / 1e6, 'nanoseconds'];
    const date = new Date(ms);
    return isNaN(date.getTime()) ? { error: 'That number is out of range for a date.' } : { date, unit };
  }
  const date = new Date(s);
  return isNaN(date.getTime()) ? { error: 'Couldn’t read that as a date. Try 2026-12-03 14:30, an ISO 8601 string, or a Unix timestamp.' } : { date };
}

function relative(d: Date, now: number) {
  const diff = (d.getTime() - now) / 1000;
  const rtf = new Intl.RelativeTimeFormat(undefined, { numeric: 'auto' });
  const units: [Intl.RelativeTimeFormatUnit, number][] = [['year', 31536000], ['month', 2592000], ['week', 604800], ['day', 86400], ['hour', 3600], ['minute', 60], ['second', 1]];
  for (const [u, sec] of units) if (Math.abs(diff) >= sec || u === 'second') return rtf.format(Math.round(diff / sec), u);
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
      ['Unix seconds', String(sec)],
      ['Unix milliseconds', String(d.getTime())],
      ['ISO 8601 (UTC)', d.toISOString()],
      ['UTC', d.toUTCString()],
      [`Your time (${localZone})`, inZone(d, localZone)],
      [zone, inZone(d, zone)],
      ['RFC 2822', d.toUTCString().replace('GMT', '+0000')],
    ] as [string, string][];
  }, [r, zone]);

  return (
    <Stack>
      <Row>
        <div>
          <label>Timestamp or date</label>
          <input type="text" value={input} onChange={(e) => setInput(e.target.value)} spellCheck={false} className="mono" placeholder="1764770000, 1764770000000, 2026-12-03T14:30:00Z…" />
        </div>
        <Button onClick={() => setInput(String(Math.floor(Date.now() / 1000)))}>Now (s)</Button>
        <Button onClick={() => setInput(String(Date.now()))}>Now (ms)</Button>
      </Row>
      <p className="muted small">
        Current Unix time: <b className="mono">{Math.floor(now / 1000)}</b>
        {r && 'date' in r && <> · {r.unit ? <>read as <b>{r.unit}</b> · </> : null}{relative(r.date, now)}</>}
      </p>
      {r && 'error' in r && <p className="error">{r.error}</p>}
      {rows.length > 0 && (
        <Panel>
          <table className="list"><tbody>
            {rows.map(([k, v]) => (
              <tr key={k}><td className="muted u-w-32pc">{k}</td><td className="mono break">{v}</td><td className="u-w-90"><CopyButton text={v} className="btn ghost" /></td></tr>
            ))}
          </tbody></table>
        </Panel>
      )}
      <Row>
        <div className="u-maxw-320">
          <label>Also show in time zone</label>
          <select value={zone} onChange={(e) => setZone(e.target.value)}>{zones.map((z) => <option key={z}>{z}</option>)}</select>
        </div>
      </Row>
    </Stack>
  );
}
