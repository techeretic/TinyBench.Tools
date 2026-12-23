import { useEffect, useMemo, useState } from 'react';
import { Button, Fixed, Panel, Row, Stack } from '../../components/ds';
import { date as dateIn } from '../../i18n';

const LOCAL = Intl.DateTimeFormat().resolvedOptions().timeZone;
const ZONES: string[] = (() => { try { return (Intl as unknown as { supportedValuesOf(k: string): string[] }).supportedValuesOf('timeZone'); } catch { return ['UTC', LOCAL]; } })();
const KEY = 'pa:tz-list';
const DEFAULTS = [...new Set([LOCAL, 'UTC', 'America/Los_Angeles', 'America/New_York', 'Europe/London', 'Asia/Kolkata', 'Asia/Tokyo'])];

function parts(t: number, zone: string) {
  const f = new Intl.DateTimeFormat('en-US', { timeZone: zone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' });
  const p = Object.fromEntries(f.formatToParts(t).map((x) => [x.type, x.value]));
  return { y: +p.year, mo: +p.month, d: +p.day, h: +p.hour, mi: +p.minute, s: +p.second };
}
/** Offset of a zone from UTC at instant t, in minutes. */
const offsetMin = (t: number, zone: string) => { const p = parts(t, zone); return Math.round((Date.UTC(p.y, p.mo - 1, p.d, p.h, p.mi, p.s) - Math.floor(t / 1000) * 1000) / 60000); };
/** The instant at which the wall clock in `zone` reads the given local date and time. */
function wallToInstant(date: string, time: string, zone: string) {
  const [y, mo, d] = date.split('-').map(Number);
  const [h, mi] = time.split(':').map(Number);
  const guess = Date.UTC(y, mo - 1, d, h, mi);
  let t = guess - offsetMin(guess, zone) * 60000;
  t = guess - offsetMin(t, zone) * 60000; // second pass handles DST edges
  return t;
}
const fmtOffset = (m: number) => `UTC${m < 0 ? '−' : '+'}${String(Math.floor(Math.abs(m) / 60)).padStart(2, '0')}:${String(Math.abs(m) % 60).padStart(2, '0')}`;
const city = (z: string) => z.split('/').pop()!.replace(/_/g, ' ');
const pad = (n: number) => String(n).padStart(2, '0');

export default function TimeZoneConverter() {
  const now = new Date();
  const [date, setDate] = useState(`${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`);
  const [time, setTime] = useState(`${pad(now.getHours())}:00`);
  const [from, setFrom] = useState(LOCAL);
  const [list, setList] = useState<string[]>(() => { try { const v = JSON.parse(localStorage.getItem(KEY) ?? 'null'); return Array.isArray(v) && v.length ? v : DEFAULTS; } catch { return DEFAULTS; } });
  const [add, setAdd] = useState('');
  useEffect(() => { try { localStorage.setItem(KEY, JSON.stringify(list)); } catch { /* blocked */ } }, [list]);

  const t = useMemo(() => (date && time ? wallToInstant(date, time, from) : NaN), [date, time, from]);
  const srcDay = isNaN(t) ? null : parts(t, from);
  const fmtT = (zone: string) => dateIn(t, { timeZone: zone, hour: '2-digit', minute: '2-digit' });
  const fmtD = (zone: string) => dateIn(t, { timeZone: zone, weekday: 'short', month: 'short', day: 'numeric' });
  const dayShift = (zone: string) => { if (!srcDay) return 0; const p = parts(t, zone); return Math.round((Date.UTC(p.y, p.mo - 1, p.d) - Date.UTC(srcDay.y, srcDay.mo - 1, srcDay.d)) / 86400000); };

  // Meeting planner: 24 hourly columns starting at midnight in the source zone.
  const dayStart = date ? wallToInstant(date, '00:00', from) : NaN;
  const hours = Array.from({ length: 24 }, (_, i) => dayStart + i * 3600000);
  const selCol = Math.floor((t - dayStart) / 3600000);

  return (
    <Stack>
      <Row>
        <Fixed width={170}><label htmlFor="tz-d">Date</label><input id="tz-d" type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Fixed>
        <Fixed width={130}><label htmlFor="tz-t">Time</label><input id="tz-t" type="time" value={time} onChange={(e) => setTime(e.target.value)} /></Fixed>
        <div><label htmlFor="tz-f">in time zone</label><select id="tz-f" value={from} onChange={(e) => setFrom(e.target.value)}>{ZONES.map((z) => <option key={z}>{z}</option>)}</select></div>
        <Button onClick={() => { const n = new Date(); setDate(`${n.getFullYear()}-${pad(n.getMonth() + 1)}-${pad(n.getDate())}`); setTime(`${pad(n.getHours())}:${pad(n.getMinutes())}`); setFrom(LOCAL); }}>Now</Button>
      </Row>
      {!isNaN(t) && (
        <Panel result>
          <div className="u-ox-auto"><table className="list"><tbody>
            {list.map((z) => {
              const shift = dayShift(z);
              return (
                <tr key={z} style={z === from ? { background: 'var(--cat-soft)' } : undefined}>
                  <td><b>{city(z)}</b><div className="muted small">{z} · {fmtOffset(offsetMin(t, z))}</div></td>
                  <td className="mono u-fs-1_25rem-fw-700-ws-nowrap">{fmtT(z)}</td>
                  <td className="small u-ws-nowrap">{fmtD(z)}{shift ? <span className="muted"> ({shift > 0 ? '+' : ''}{shift} {Math.abs(shift) === 1 ? 'day' : 'days'})</span> : null}</td>
                  <td className="u-w-70-ta-right">
                    <Button variant="ghost" onClick={() => setFrom(z)} title="Use as source" aria-label={`Use ${city(z)} as the source`}>⇡</Button>
                    <Button variant="ghost" onClick={() => setList(list.filter((x) => x !== z))} aria-label={`Remove ${city(z)}`}>✕</Button>
                  </td>
                </tr>
              );
            })}
          </tbody></table></div>
          <Row spaced>
            <div className="u-maxw-320">
              <input type="text" list="tz-all" value={add} onChange={(e) => setAdd(e.target.value)} placeholder="Add a city or zone (e.g. Berlin)" aria-label="Add a time zone"
                onKeyDown={(e) => { if (e.key === 'Enter') { const z = ZONES.find((x) => x.toLowerCase() === add.toLowerCase()) ?? ZONES.find((x) => city(x).toLowerCase() === add.toLowerCase()); if (z && !list.includes(z)) setList([...list, z]); setAdd(''); } }} />
              <datalist id="tz-all">{ZONES.map((z) => <option key={z} value={z} />)}</datalist>
            </div>
          </Row>
        </Panel>
      )}
      {!isNaN(dayStart) && (
        <Panel className="u-maxw-100pc-ox-auto" tabIndex={0} role="region" aria-label="Meeting planner">
          <label>Meeting planner · green = 9:00–17:00 local, amber = early/late</label>
          <table className="u-border-collapse-separate-border-spacing-2-fs-12">
            <tbody>
              {list.map((z) => (
                <tr key={z}>
                  <td className="u-pr-8-ws-nowrap-fw-600">{city(z)}</td>
                  {hours.map((h, i) => {
                    const hr = parts(h, z).h;
                    const bg = hr >= 9 && hr < 17 ? 'var(--color-heat-good)' : hr >= 7 && hr < 21 ? 'var(--color-heat-mid)' : 'var(--color-surface-sunken)';
                    return <td key={i} onClick={() => { const p = parts(h, from); setTime(`${pad(p.h)}:${pad(p.mi)}`); }} title={`${city(z)} ${pad(hr)}:00`}
                      style={{ background: bg, color: hr >= 7 && hr < 21 ? 'var(--color-heat-ink)' : undefined, textAlign: 'center', minWidth: 26, padding: '4px 0', borderRadius: 4, cursor: 'pointer', outline: i === selCol ? '2px solid var(--cat)' : undefined }}>{hr}</td>;
                  })}
                </tr>
              ))}
            </tbody>
          </table>
          <p className="muted small u-m-0_4rem-0-0">Click an hour to select it. Your list of cities is remembered on this device.</p>
        </Panel>
      )}
    </Stack>
  );
}
