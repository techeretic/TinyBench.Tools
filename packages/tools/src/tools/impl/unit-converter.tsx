import { useMemo, useState } from 'react';
import { CopyButton } from '../../components/ui';
import { Button, Panel, Row, Stack } from '../../components/ds';
import { decimalSign, messages, number, parseNumber } from '../../i18n';
import en from '../../i18n/en/unit-converter';
import { toolsConfig } from '../../config';

const t = messages('unit-converter', en);

const CATEGORIES = ['length', 'weight', 'temp', 'area', 'volume', 'speed', 'time', 'data', 'pressure', 'energy'] as const;
type CatId = (typeof CATEGORIES)[number];
/** The message with a unit's name. */
type UnitName = Exclude<keyof typeof en, CatId | 'value' | 'from' | 'to' | 'swap' | 'swapUnits' | 'everyUnit' | 'showAsResult'>;
type Unit = { id: string; name: UnitName; f: number } | { id: string; name: UnitName; to: (v: number) => number; from: (v: number) => number };
interface Cat { id: CatId; units: Unit[]; def: [string, string] }

const u = (id: string, name: UnitName, f: number): Unit => ({ id, name, f });

const CATS: Cat[] = [
  { id: 'length', def: ['km', 'mi'], units: [
    u('mm', 'millimeter', 0.001), u('cm', 'centimeter', 0.01), u('m', 'meter', 1), u('km', 'kilometer', 1000),
    u('in', 'inch', 0.0254), u('ft', 'foot', 0.3048), u('yd', 'yard', 0.9144), u('mi', 'mile', 1609.344), u('nmi', 'nauticalMile', 1852),
  ] },
  { id: 'weight', def: ['kg', 'lb'], units: [
    u('mg', 'milligram', 1e-6), u('g', 'gram', 0.001), u('kg', 'kilogram', 1), u('t', 'tonne', 1000),
    u('oz', 'ounce', 0.028349523125), u('lb', 'pound', 0.45359237), u('st', 'stone', 6.35029318), u('ton', 'usTon', 907.18474),
  ] },
  { id: 'temp', def: ['c', 'f'], units: [
    { id: 'c', name: 'celsius', to: (v) => v, from: (v) => v },
    { id: 'f', name: 'fahrenheit', to: (v) => (v - 32) * 5 / 9, from: (v) => v * 9 / 5 + 32 },
    { id: 'k', name: 'kelvin', to: (v) => v - 273.15, from: (v) => v + 273.15 },
  ] },
  { id: 'area', def: ['m2', 'ft2'], units: [
    u('cm2', 'squareCentimeter', 1e-4), u('m2', 'squareMeter', 1), u('ha', 'hectare', 1e4), u('km2', 'squareKilometer', 1e6),
    u('in2', 'squareInch', 0.00064516), u('ft2', 'squareFoot', 0.09290304), u('yd2', 'squareYard', 0.83612736), u('ac', 'acre', 4046.8564224), u('mi2', 'squareMile', 2589988.110336),
  ] },
  { id: 'volume', def: ['l', 'gal'], units: [
    u('ml', 'milliliter', 0.001), u('l', 'liter', 1), u('m3', 'cubicMeter', 1000), u('tsp', 'teaspoon', 0.00492892159375), u('tbsp', 'tablespoon', 0.0147867647812),
    u('floz', 'fluidOunce', 0.0295735295625), u('cup', 'cup', 0.2365882365), u('pt', 'pint', 0.473176473), u('qt', 'quart', 0.946352946), u('gal', 'gallon', 3.785411784), u('galuk', 'gallonUk', 4.54609),
  ] },
  { id: 'speed', def: ['kmh', 'mph'], units: [
    u('ms', 'metersPerSecond', 1), u('kmh', 'kilometersPerHour', 1 / 3.6), u('mph', 'milesPerHour', 0.44704), u('kn', 'knot', 1852 / 3600), u('fts', 'feetPerSecond', 0.3048),
  ] },
  { id: 'time', def: ['h', 'min'], units: [
    u('ms', 'millisecond', 0.001), u('s', 'second', 1), u('min', 'minute', 60), u('h', 'hour', 3600), u('d', 'day', 86400), u('wk', 'week', 604800), u('yr', 'year', 31557600),
  ] },
  { id: 'data', def: ['GB', 'MiB'], units: [
    u('b', 'bit', 0.125), u('B', 'byte', 1), u('KB', 'kilobyte', 1e3), u('MB', 'megabyte', 1e6), u('GB', 'gigabyte', 1e9), u('TB', 'terabyte', 1e12),
    u('KiB', 'kibibyte', 1024), u('MiB', 'mebibyte', 1024 ** 2), u('GiB', 'gibibyte', 1024 ** 3), u('TiB', 'tebibyte', 1024 ** 4),
  ] },
  { id: 'pressure', def: ['bar', 'psi'], units: [
    u('pa', 'pascal', 1), u('kpa', 'kilopascal', 1000), u('bar', 'bar', 1e5), u('atm', 'atmosphere', 101325), u('psi', 'psi', 6894.757293168), u('mmhg', 'mmHg', 133.322387415),
  ] },
  { id: 'energy', def: ['kcal', 'kj'], units: [
    u('j', 'joule', 1), u('kj', 'kilojoule', 1000), u('cal', 'calorie', 4.184), u('kcal', 'kilocalorie', 4184), u('wh', 'wattHour', 3600), u('kwh', 'kilowattHour', 3.6e6), u('btu', 'btu', 1055.05585262),
  ] },
];

const toBase = (x: Unit, v: number) => ('f' in x ? v * x.f : x.to(v));
const fromBase = (x: Unit, v: number) => ('f' in x ? v / x.f : x.from(v));

/** `plain`: without thousands separators, to copy. */
function fmt(n: number, plain = false) {
  if (!isFinite(n)) return '—';
  if (n === 0) return '0';
  const a = Math.abs(n);
  if (a >= 1e15 || a < 1e-6) return n.toExponential(6).replace(/\.?0+e/, 'e').replace('.', decimalSign());
  return number(Number(n.toPrecision(10)), { maximumFractionDigits: 10, useGrouping: !plain });
}

/** A unit inside a sentence: "10 kilometer in every unit". German nouns keep their capital, and so do "BTU" and the like. */
function inSentence(name: string) {
  const { language } = toolsConfig();
  return language === 'en' ? name.toLowerCase() : language === 'de' ? name : name.replace(/^\p{Lu}(?=\p{Ll})/u, (c) => c.toLowerCase());
}

export default function UnitConverter() {
  const [catId, setCatId] = useState<CatId>('length');
  const cat = CATS.find((c) => c.id === catId)!;
  const [from, setFrom] = useState(cat.def[0]);
  const [to, setTo] = useState(cat.def[1]);
  const [value, setValue] = useState('10');

  const pick = (id: CatId) => { const c = CATS.find((x) => x.id === id)!; setCatId(id); setFrom(c.def[0]); setTo(c.def[1]); };
  const fu = cat.units.find((x) => x.id === from) ?? cat.units[0];
  const tu = cat.units.find((x) => x.id === to) ?? cat.units[1];
  const base = toBase(fu, parseNumber(value));
  const result = fmt(fromBase(tu, base));
  const all = useMemo(() => cat.units.map((x) => [x, fmt(fromBase(x, base))] as const), [cat, base]);

  return (
    <Stack>
      <div className="chips flush">
        {CATS.map((c) => (
          <button key={c.id} type="button" className="chip" onClick={() => pick(c.id)}
            style={{ padding: '5px 11px', border: 0, cursor: 'pointer', background: c.id === catId ? 'var(--cat)' : undefined, color: c.id === catId ? 'var(--cat-ink)' : undefined }}>{t(c.id)}</button>
        ))}
      </div>
      <Panel result>
        <Row>
          <div><label>{t('value')}</label><input className="u-fs-1_2rem" type="text" inputMode="decimal" value={value} onChange={(e) => setValue(e.target.value)} /></div>
          <div><label>{t('from')}</label><select value={fu.id} onChange={(e) => setFrom(e.target.value)}>{cat.units.map((x) => <option key={x.id} value={x.id}>{t(x.name)}</option>)}</select></div>
          <Button onClick={() => { setFrom(tu.id); setTo(fu.id); }} aria-label={t('swapUnits')} title={t('swap')}>⇄</Button>
          <div><label>{t('to')}</label><select value={tu.id} onChange={(e) => setTo(e.target.value)}>{cat.units.map((x) => <option key={x.id} value={x.id}>{t(x.name)}</option>)}</select></div>
        </Row>
        <Row className="u-items-center-mt-0_75rem">
          <div className="u-fs-1_6rem-fw-700-font-variant-numeric-tabular-nums-wb-break-all">
            {result} <span className="muted u-fs-1rem-fw-500">{t(tu.name)}</span>
          </div>
          <span className="shrink"><CopyButton text={result === '—' ? '' : fmt(fromBase(tu, base), true)} /></span>
        </Row>
      </Panel>
      <Panel>
        <label>{t('everyUnit', { value: value || '—', unit: inSentence(t(fu.name)) })}</label>
        <table className="list"><tbody>
          {all.map(([x, s]) => (
            <tr key={x.id} className={x.id === fu.id ? 'uc-from' : undefined} aria-current={x.id === fu.id ? 'true' : undefined}>
              <td className="muted u-w-45pc">{t(x.name)}</td>
              <td className="mono"><Button className="u-p-0-6px-h-auto-font-inherit" type="button" variant="ghost" onClick={() => setTo(x.id)} title={t('showAsResult')}>{s}</Button></td>
            </tr>
          ))}
        </tbody></table>
      </Panel>
    </Stack>
  );
}
