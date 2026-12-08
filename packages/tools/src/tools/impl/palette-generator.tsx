import { useMemo, useState } from 'react';
import { CopyButton, Segmented } from '../../components/ui';
import { contrast, oklchToRgb, parseColor, toHex, toOklch, type RGB } from '../../lib/color';
import { Button, Fixed, Output, Panel, Row, Stack } from '../../components/ds';

type Harmony = 'complementary' | 'analogous' | 'triadic' | 'split' | 'tetradic' | 'monochrome';
const HARMONIES: { value: Harmony; label: string; offsets: number[] }[] = [
  { value: 'complementary', label: 'Complementary', offsets: [0, 180] },
  { value: 'analogous', label: 'Analogous', offsets: [-30, 0, 30] },
  { value: 'triadic', label: 'Triadic', offsets: [0, 120, 240] },
  { value: 'split', label: 'Split', offsets: [0, 150, 210] },
  { value: 'tetradic', label: 'Tetradic', offsets: [0, 90, 180, 270] },
  { value: 'monochrome', label: 'Mono', offsets: [0] },
];
const STEPS = [50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950];
const LIGHT = [0.97, 0.935, 0.88, 0.81, 0.71, 0.62, 0.53, 0.45, 0.38, 0.31, 0.24];

/** A 50–950 scale at fixed OKLCH lightness steps, with chroma tapering towards the ends. */
function scale(base: RGB) {
  const { c, h } = toOklch(base);
  return LIGHT.map((L, i) => {
    const taper = 1 - Math.abs(i - 5.5) / 7;
    return toHex(oklchToRgb(L, c * (0.35 + 0.75 * taper), h));
  });
}
const ink = (hex: string) => { const c = parseColor(hex)!; return contrast(c, parseColor('#fff')!) >= contrast(c, parseColor('#111')!) ? '#fff' : '#111'; };

export default function PaletteGenerator() {
  const [base, setBase] = useState('#0e7490');
  const [harmony, setHarmony] = useState<Harmony>('triadic');
  const [name, setName] = useState('brand');
  const rgb = parseColor(base) ?? parseColor('#0e7490')!;
  const hex = toHex(rgb).slice(0, 7);

  const colors = useMemo(() => {
    const { l, c, h } = toOklch(rgb);
    const h0 = HARMONIES.find((x) => x.value === harmony)!.offsets;
    if (harmony === 'monochrome') return [0.3, 0.45, l, 0.75, 0.9].map((L) => toHex(oklchToRgb(L, c * (L > 0.85 ? 0.4 : 1), h)));
    return h0.map((o) => toHex(oklchToRgb(l, c, (h + o + 360) % 360)));
  }, [rgb.r, rgb.g, rgb.b, harmony]);

  const scales = useMemo(() => colors.slice(0, harmony === 'monochrome' ? 1 : 4).map((c) => scale(parseColor(c)!)), [colors, harmony]);
  const names = harmony === 'monochrome' ? [name] : colors.map((_, i) => (i === 0 ? name : ['accent', 'support', 'extra'][i - 1]));
  const cssVars = `:root {\n${scales.map((s, i) => s.map((c, j) => `  --${names[i]}-${STEPS[j]}: ${c};`).join('\n')).join('\n\n')}\n}`;
  const tailwind = `colors: {\n${scales.map((s, i) => `  ${JSON.stringify(names[i])}: {\n${s.map((c, j) => `    ${STEPS[j]}: '${c}',`).join('\n')}\n  },`).join('\n')}\n}`;
  const [fmt, setFmt] = useState<'css' | 'tw'>('css');

  return (
    <Stack>
      <Row>
        <Fixed><label htmlFor="pg-c">Base color</label><input className="u-w-64-h-38" id="pg-c" type="color" value={hex} onChange={(e) => setBase(e.target.value)} /></Fixed>
        <Fixed width={150}><label htmlFor="pg-t">or type any CSS color</label><input id="pg-t" type="text" className="mono" value={base} onChange={(e) => setBase(e.target.value)} /></Fixed>
        <Button onClick={() => setBase(toHex(oklchToRgb(0.55, 0.12 + Math.random() * 0.08, Math.random() * 360)).slice(0, 7))}>↻ Random</Button>
        <Segmented<Harmony> value={harmony} onChange={setHarmony} options={HARMONIES.map(({ value, label }) => ({ value, label }))} />
      </Row>
      {!parseColor(base) && <p className="error">That isn’t a color I can read.</p>}
      <div className="panel result-card bleed">
        <div style={{ display: 'grid', gridTemplateColumns: `repeat(${colors.length}, minmax(0, 1fr))`, minHeight: 150 }}>
          {colors.map((c, i) => (
            <div key={i} style={{ background: c, color: ink(c), padding: '0.75rem', display: 'flex', flexDirection: 'column', justifyContent: 'flex-end', gap: 6 }}>
              <b className="mono">{c}</b>
              <span><CopyButton text={c} className="btn ghost on-swatch" /></span>
            </div>
          ))}
        </div>
      </div>
      <Panel>
        <label>Shade scales (OKLCH, even lightness steps)</label>
        <Stack className="u-gap-6">
          {scales.map((s, i) => (
            <div className="u-d-grid-cols-64px-repeat-11-minmax-0-1fr-gap-3-items-stretch" key={i}>
              <span className="small muted u-self-center">{names[i]}</span>
              {s.map((c, j) => (
                <button key={j} type="button" title={`${STEPS[j]} · ${c} (click to copy)`} onClick={() => navigator.clipboard?.writeText(c)}
                  style={{ background: c, color: ink(c), border: 0, borderRadius: 6, height: 44, font: '600 10px var(--font-mono)', cursor: 'pointer', padding: 0 }}>{STEPS[j]}</button>
              ))}
            </div>
          ))}
        </Stack>
      </Panel>
      <Panel>
        <Row align="center" bar>
          <Segmented value={fmt} onChange={setFmt} options={[{ value: 'css', label: 'CSS variables' }, { value: 'tw', label: 'Tailwind' }]} />
          <Fixed width={140}><input type="text" value={name} onChange={(e) => setName(e.target.value.replace(/[^\w-]/g, '') || 'brand')} aria-label="Palette name" /></Fixed>
          <span className="shrink push"><CopyButton text={fmt === 'css' ? cssVars : tailwind} /></span>
        </Row>
        <Output className="u-maxh-260-of-auto-m-0" tabIndex={0}>{fmt === 'css' ? cssVars : tailwind}</Output>
      </Panel>
    </Stack>
  );
}
