import { useMemo, useState } from 'react';
import { CopyButton } from '../../components/ui';
import { Button, Panel, Row, Stack } from '../../components/ds';
import { decimalSign, number, parseNumber } from '../../i18n';

type Unit = { id: string; name: string; f: number } | { id: string; name: string; to: (v: number) => number; from: (v: number) => number };
interface Cat { id: string; name: string; units: Unit[]; def: [string, string] }

const u = (id: string, name: string, f: number): Unit => ({ id, name, f });

const CATS: Cat[] = [
  { id: 'length', name: 'Length', def: ['km', 'mi'], units: [
    u('mm', 'Millimeter', 0.001), u('cm', 'Centimeter', 0.01), u('m', 'Meter', 1), u('km', 'Kilometer', 1000),
    u('in', 'Inch', 0.0254), u('ft', 'Foot', 0.3048), u('yd', 'Yard', 0.9144), u('mi', 'Mile', 1609.344), u('nmi', 'Nautical mile', 1852),
  ] },
  { id: 'weight', name: 'Weight', def: ['kg', 'lb'], units: [
    u('mg', 'Milligram', 1e-6), u('g', 'Gram', 0.001), u('kg', 'Kilogram', 1), u('t', 'Tonne', 1000),
    u('oz', 'Ounce', 0.028349523125), u('lb', 'Pound', 0.45359237), u('st', 'Stone', 6.35029318), u('ton', 'US ton', 907.18474),
  ] },
  { id: 'temp', name: 'Temperature', def: ['c', 'f'], units: [
    { id: 'c', name: 'Celsius', to: (v) => v, from: (v) => v },
    { id: 'f', name: 'Fahrenheit', to: (v) => (v - 32) * 5 / 9, from: (v) => v * 9 / 5 + 32 },
    { id: 'k', name: 'Kelvin', to: (v) => v - 273.15, from: (v) => v + 273.15 },
  ] },
  { id: 'area', name: 'Area', def: ['m2', 'ft2'], units: [
    u('cm2', 'Square centimeter', 1e-4), u('m2', 'Square meter', 1), u('ha', 'Hectare', 1e4), u('km2', 'Square kilometer', 1e6),
    u('in2', 'Square inch', 0.00064516), u('ft2', 'Square foot', 0.09290304), u('yd2', 'Square yard', 0.83612736), u('ac', 'Acre', 4046.8564224), u('mi2', 'Square mile', 2589988.110336),
  ] },
  { id: 'volume', name: 'Volume', def: ['l', 'gal'], units: [
    u('ml', 'Milliliter', 0.001), u('l', 'Liter', 1), u('m3', 'Cubic meter', 1000), u('tsp', 'Teaspoon (US)', 0.00492892159375), u('tbsp', 'Tablespoon (US)', 0.0147867647812),
    u('floz', 'Fluid ounce (US)', 0.0295735295625), u('cup', 'Cup (US)', 0.2365882365), u('pt', 'Pint (US)', 0.473176473), u('qt', 'Quart (US)', 0.946352946), u('gal', 'Gallon (US)', 3.785411784), u('galuk', 'Gallon (UK)', 4.54609),
  ] },
  { id: 'speed', name: 'Speed', def: ['kmh', 'mph'], units: [
    u('ms', 'Meters/second', 1), u('kmh', 'Kilometers/hour', 1 / 3.6), u('mph', 'Miles/hour', 0.44704), u('kn', 'Knot', 1852 / 3600), u('fts', 'Feet/second', 0.3048),
  ] },
  { id: 'time', name: 'Time', def: ['h', 'min'], units: [
    u('ms', 'Millisecond', 0.001), u('s', 'Second', 1), u('min', 'Minute', 60), u('h', 'Hour', 3600), u('d', 'Day', 86400), u('wk', 'Week', 604800), u('yr', 'Year (365.25 d)', 31557600),
  ] },
  { id: 'data', name: 'Data', def: ['GB', 'MiB'], units: [
    u('b', 'Bit', 0.125), u('B', 'Byte', 1), u('KB', 'Kilobyte (1000)', 1e3), u('MB', 'Megabyte', 1e6), u('GB', 'Gigabyte', 1e9), u('TB', 'Terabyte', 1e12),
    u('KiB', 'Kibibyte (1024)', 1024), u('MiB', 'Mebibyte', 1024 ** 2), u('GiB', 'Gibibyte', 1024 ** 3), u('TiB', 'Tebibyte', 1024 ** 4),
  ] },
  { id: 'pressure', name: 'Pressure', def: ['bar', 'psi'], units: [
    u('pa', 'Pascal', 1), u('kpa', 'Kilopascal', 1000), u('bar', 'Bar', 1e5), u('atm', 'Atmosphere', 101325), u('psi', 'PSI', 6894.757293168), u('mmhg', 'mmHg', 133.322387415),
  ] },
  { id: 'energy', name: 'Energy', def: ['kcal', 'kj'], units: [
    u('j', 'Joule', 1), u('kj', 'Kilojoule', 1000), u('cal', 'Calorie', 4.184), u('kcal', 'Kilocalorie', 4184), u('wh', 'Watt-hour', 3600), u('kwh', 'Kilowatt-hour', 3.6e6), u('btu', 'BTU', 1055.05585262),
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

export default function UnitConverter() {
  const [catId, setCatId] = useState('length');
  const cat = CATS.find((c) => c.id === catId)!;
  const [from, setFrom] = useState(cat.def[0]);
  const [to, setTo] = useState(cat.def[1]);
  const [value, setValue] = useState('10');

  const pick = (id: string) => { const c = CATS.find((x) => x.id === id)!; setCatId(id); setFrom(c.def[0]); setTo(c.def[1]); };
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
            style={{ padding: '5px 11px', border: 0, cursor: 'pointer', background: c.id === catId ? 'var(--cat)' : undefined, color: c.id === catId ? 'var(--cat-ink)' : undefined }}>{c.name}</button>
        ))}
      </div>
      <Panel result>
        <Row>
          <div><label>Value</label><input className="u-fs-1_2rem" type="text" inputMode="decimal" value={value} onChange={(e) => setValue(e.target.value)} /></div>
          <div><label>From</label><select value={fu.id} onChange={(e) => setFrom(e.target.value)}>{cat.units.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></div>
          <Button onClick={() => { setFrom(tu.id); setTo(fu.id); }} aria-label="Swap units" title="Swap">⇄</Button>
          <div><label>To</label><select value={tu.id} onChange={(e) => setTo(e.target.value)}>{cat.units.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></div>
        </Row>
        <Row className="u-items-center-mt-0_75rem">
          <div className="u-fs-1_6rem-fw-700-font-variant-numeric-tabular-nums-wb-break-all">
            {result} <span className="muted u-fs-1rem-fw-500">{tu.name}</span>
          </div>
          <span className="shrink"><CopyButton text={result === '—' ? '' : fmt(fromBase(tu, base), true)} /></span>
        </Row>
      </Panel>
      <Panel>
        <label>{value || '—'} {fu.name.toLowerCase()} in every unit</label>
        <table className="list"><tbody>
          {all.map(([x, s]) => (
            <tr key={x.id} className={x.id === fu.id ? 'uc-from' : undefined} aria-current={x.id === fu.id ? 'true' : undefined}>
              <td className="muted u-w-45pc">{x.name}</td>
              <td className="mono"><Button className="u-p-0-6px-h-auto-font-inherit" type="button" variant="ghost" onClick={() => setTo(x.id)} title="Show as result">{s}</Button></td>
            </tr>
          ))}
        </tbody></table>
      </Panel>
    </Stack>
  );
}
