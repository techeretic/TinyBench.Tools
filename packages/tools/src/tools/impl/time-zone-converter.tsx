import { useEffect, useMemo, useState } from 'react';
import { Button, Fixed, Panel, Row, Stack } from '../../components/ds';
import { date as dateIn, messages, number } from '../../i18n';
import en from '../../i18n/en/time-zone-converter';
import cities from '../../i18n/en/cities';

const t = messages('time-zone-converter', en);
const tCity = messages('cities', cities);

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
/** The city in a zone's name, in English. */
const english = (z: string) => z.split('/').pop()!.replace(/_/g, ' ');
/** The city in the page's language. The browser names countries and zones, but not cities. */
const city = (z: string) => (z in cities ? tCity(z as keyof typeof cities) : english(z));
/** A zone in a list to choose from: its name, and the city where that is another word. */
const zoneName = (z: string) => (city(z) === english(z) ? z : `${z} · ${city(z)}`);
/** Without accents or capitals, to compare what someone typed. */
const bare = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();
/** Two names of one zone: browsers list the old one, and people type either. */
const TWIN: Record<string, string> = { 'Europe/Kiev': 'Europe/Kyiv', 'Asia/Calcutta': 'Asia/Kolkata', 'Asia/Katmandu': 'Asia/Kathmandu', 'Asia/Rangoon': 'Asia/Yangon', 'Asia/Saigon': 'Asia/Ho_Chi_Minh', 'America/Buenos_Aires': 'America/Argentina/Buenos_Aires', 'America/Godthab': 'America/Nuuk' };
/** Every name a person may type for a zone: its id, its city in the page's language and in English, the other name of the zone, and a name that used to be right. */
const names = (z: string) => {
  const twin = TWIN[z] ?? z;
  const former = `former:${z}`;
  return [z, zoneName(z), city(z), english(z), city(twin), english(twin), former in cities ? tCity(former as keyof typeof cities) : ''];
};
const findZone = (typed: string) => { const q = bare(typed); return q ? ZONES.find((z) => names(z).some((n) => bare(n) === q)) : undefined; };
const pad = (n: number) => String(n).padStart(2, '0');

export default function TimeZoneConverter() {
  const now = new Date();
  const [date, setDate] = useState(`${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`);
  const [time, setTime] = useState(`${pad(now.getHours())}:00`);
  const [from, setFrom] = useState(LOCAL);
  const [list, setList] = useState<string[]>(() => { try { const v = JSON.parse(localStorage.getItem(KEY) ?? 'null'); return Array.isArray(v) && v.length ? v : DEFAULTS; } catch { return DEFAULTS; } });
  const [add, setAdd] = useState('');
  useEffect(() => { try { localStorage.setItem(KEY, JSON.stringify(list)); } catch { /* blocked */ } }, [list]);

  const instant = useMemo(() => (date && time ? wallToInstant(date, time, from) : NaN), [date, time, from]);
  const srcDay = isNaN(instant) ? null : parts(instant, from);
  const fmtT = (zone: string) => dateIn(instant, { timeZone: zone, hour: '2-digit', minute: '2-digit' });
  const fmtD = (zone: string) => dateIn(instant, { timeZone: zone, weekday: 'short', month: 'short', day: 'numeric' });
  const dayShift = (zone: string) => { if (!srcDay) return 0; const p = parts(instant, zone); return Math.round((Date.UTC(p.y, p.mo - 1, p.d) - Date.UTC(srcDay.y, srcDay.mo - 1, srcDay.d)) / 86400000); };

  // Meeting planner: 24 hourly columns starting at midnight in the source zone.
  const dayStart = date ? wallToInstant(date, '00:00', from) : NaN;
  const hours = Array.from({ length: 24 }, (_, i) => dayStart + i * 3600000);
  const selCol = Math.floor((instant - dayStart) / 3600000);

  return (
    <Stack>
      <Row>
        <Fixed width={170}><label htmlFor="tz-d">{t('date')}</label><input id="tz-d" type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Fixed>
        <Fixed width={130}><label htmlFor="tz-t">{t('time')}</label><input id="tz-t" type="time" value={time} onChange={(e) => setTime(e.target.value)} /></Fixed>
        <div><label htmlFor="tz-f">{t('inZone')}</label><select id="tz-f" value={from} onChange={(e) => setFrom(e.target.value)}>{ZONES.map((z) => <option key={z} value={z}>{zoneName(z)}</option>)}</select></div>
        <Button onClick={() => { const n = new Date(); setDate(`${n.getFullYear()}-${pad(n.getMonth() + 1)}-${pad(n.getDate())}`); setTime(`${pad(n.getHours())}:${pad(n.getMinutes())}`); setFrom(LOCAL); }}>{t('now')}</Button>
      </Row>
      {!isNaN(instant) && (
        <Panel result>
          <div className="u-ox-auto"><table className="list"><tbody>
            {list.map((z) => {
              const shift = dayShift(z);
              return (
                <tr key={z} style={z === from ? { background: 'var(--cat-soft)' } : undefined}>
                  <td><b>{city(z)}</b><div className="muted small">{z} · {fmtOffset(offsetMin(instant, z))}</div></td>
                  <td className="mono u-fs-1_25rem-fw-700-ws-nowrap">{fmtT(z)}</td>
                  <td className="small u-ws-nowrap">{fmtD(z)}{shift ? <span className="muted"> {t('dayShift', { n: Math.abs(shift), shift: number(shift, { signDisplay: 'always' }) })}</span> : null}</td>
                  <td className="u-w-70-ta-right">
                    <Button variant="ghost" onClick={() => setFrom(z)} title={t('useAsSource')} aria-label={t('useCity', { city: city(z) })}>⇡</Button>
                    <Button variant="ghost" onClick={() => setList(list.filter((x) => x !== z))} aria-label={t('removeCity', { city: city(z) })}>✕</Button>
                  </td>
                </tr>
              );
            })}
          </tbody></table></div>
          <Row spaced>
            <div className="u-maxw-320">
              <input type="text" list="tz-all" value={add} onChange={(e) => setAdd(e.target.value)} placeholder={t('addHint')} aria-label={t('add')}
                onKeyDown={(e) => { if (e.key === 'Enter') { const z = findZone(add); if (z && !list.includes(z)) setList([...list, z]); setAdd(''); } }} />
              <datalist id="tz-all">{ZONES.map((z) => <option key={z} value={z} label={zoneName(z) === z ? undefined : zoneName(z)} />)}</datalist>
            </div>
          </Row>
        </Panel>
      )}
      {!isNaN(dayStart) && (
        <Panel className="u-maxw-100pc-ox-auto" tabIndex={0} role="region" aria-label={t('planner')}>
          <label>{t('legend')}</label>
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
          <p className="muted small u-m-0_4rem-0-0">{t('note')}</p>
        </Panel>
      )}
    </Stack>
  );
}
