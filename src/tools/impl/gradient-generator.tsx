import { useState } from 'react';
import { CopyButton, Segmented } from '../../components/ui';
import { Button, Fixed, Grid2, Panel, Row, Stack } from '../../components/ds';

type Kind = 'linear' | 'radial' | 'conic';
interface Stop { id: number; color: string; pos: number }

const PRESETS: { name: string; kind: Kind; angle: number; stops: [string, number][] }[] = [
  { name: 'Dusk', kind: 'linear', angle: 135, stops: [['#4f46e5', 0], ['#db2777', 100]] },
  { name: 'Lagoon', kind: 'linear', angle: 160, stops: [['#0ea5e9', 0], ['#14b8a6', 55], ['#a3e635', 100]] },
  { name: 'Ember', kind: 'radial', angle: 0, stops: [['#fde68a', 0], ['#f97316', 45], ['#7c2d12', 100]] },
  { name: 'Prism', kind: 'conic', angle: 0, stops: [['#ef4444', 0], ['#f59e0b', 25], ['#10b981', 50], ['#6366f1', 75], ['#ef4444', 100]] },
  { name: 'Mist', kind: 'linear', angle: 180, stops: [['#f8fafc', 0], ['#cbd5e1', 100]] },
];

let nextId = 10;

export default function GradientGenerator() {
  const [kind, setKind] = useState<Kind>('linear');
  const [angle, setAngle] = useState(135);
  const [shape, setShape] = useState<'circle' | 'ellipse'>('circle');
  const [stops, setStops] = useState<Stop[]>([{ id: 1, color: '#4f46e5', pos: 0 }, { id: 2, color: '#db2777', pos: 100 }]);
  const [sel, setSel] = useState(1);

  const sorted = [...stops].sort((a, b) => a.pos - b.pos);
  const list = sorted.map((s) => `${s.color} ${s.pos}%`).join(', ');
  const css = kind === 'linear' ? `linear-gradient(${angle}deg, ${list})` : kind === 'radial' ? `radial-gradient(${shape} at center, ${list})` : `conic-gradient(from ${angle}deg at center, ${list})`;
  const rule = `background: ${css};`;
  const current = stops.find((s) => s.id === sel) ?? stops[0];
  const update = (id: number, p: Partial<Stop>) => setStops((cur) => cur.map((s) => (s.id === id ? { ...s, ...p } : s)));

  const addStop = () => {
    // Put the new stop in the widest gap, with the color halfway between its neighbours.
    let best = 0;
    let gap = -1;
    for (let i = 0; i < sorted.length - 1; i++) { const g = sorted[i + 1].pos - sorted[i].pos; if (g > gap) { gap = g; best = i; } }
    const a = sorted[best], b = sorted[best + 1] ?? a;
    const mix = (x: string, y: string) => '#' + [1, 3, 5].map((k) => Math.round((parseInt(x.slice(k, k + 2), 16) + parseInt(y.slice(k, k + 2), 16)) / 2).toString(16).padStart(2, '0')).join('');
    const s = { id: nextId++, color: mix(a.color, b.color), pos: Math.round((a.pos + b.pos) / 2) };
    setStops([...stops, s]); setSel(s.id);
  };

  const load = (p: (typeof PRESETS)[number]) => {
    setKind(p.kind); setAngle(p.angle);
    const s = p.stops.map(([color, pos]) => ({ id: nextId++, color, pos }));
    setStops(s); setSel(s[0].id);
  };

  return (
    <Stack>
      <div className="panel result-card bleed">
        <div style={{ height: 260, background: css }} role="img" aria-label="Gradient preview" />
        <div style={{ position: 'relative', height: 34, margin: '10px 18px 6px', borderRadius: 8, background: `linear-gradient(90deg, ${list})` }}>
          {stops.map((s) => (
            <button key={s.id} type="button" aria-label={`Stop at ${s.pos}%`} onClick={() => setSel(s.id)}
              style={{ position: 'absolute', left: `${s.pos}%`, top: -4, transform: 'translateX(-50%)', width: 20, height: 42, borderRadius: 6, background: s.color, border: `3px solid ${s.id === current.id ? 'var(--color-text)' : 'var(--color-on-image)'}`, boxShadow: 'var(--shadow-sm)', cursor: 'pointer', padding: 0 }} />
          ))}
        </div>
      </div>
      <Grid2 top>
        <Panel className="stack">
          <Segmented<Kind> value={kind} onChange={setKind} options={[{ value: 'linear', label: 'Linear' }, { value: 'radial', label: 'Radial' }, { value: 'conic', label: 'Conic' }]} />
          {kind !== 'radial' ? (
            <div><label htmlFor="gg-a">Angle: {angle}°</label><input id="gg-a" type="range" min={0} max={360} value={angle} onChange={(e) => setAngle(Number(e.target.value))} /></div>
          ) : (
            <Segmented value={shape} onChange={setShape} options={[{ value: 'circle', label: 'Circle' }, { value: 'ellipse', label: 'Ellipse' }]} />
          )}
          <div className="chips flush">
            {PRESETS.map((p) => <button key={p.name} type="button" className="chip u-p-4px-10px-4px-4px-b-0-cur-pointer" onClick={() => load(p)}>
              <span style={{ width: 22, height: 22, borderRadius: 6, background: `linear-gradient(135deg, ${p.stops.map(([c, n]) => `${c} ${n}%`).join(', ')})` }} />{p.name}</button>)}
          </div>
        </Panel>
        <Panel className="stack">
          <Row>
            <Fixed><label htmlFor="gg-c">Stop color</label><input className="u-w-56-h-36" id="gg-c" type="color" value={current.color} onChange={(e) => update(current.id, { color: e.target.value })} /></Fixed>
            <div><label htmlFor="gg-p">Position: {current.pos}%</label><input id="gg-p" type="range" min={0} max={100} value={current.pos} onChange={(e) => update(current.id, { pos: Number(e.target.value) })} /></div>
          </Row>
          <Row>
            <Button onClick={addStop} disabled={stops.length >= 8}>+ Add stop</Button>
            <Button disabled={stops.length <= 2} onClick={() => { setStops(stops.filter((s) => s.id !== current.id)); setSel(stops.find((s) => s.id !== current.id)!.id); }}>Remove stop</Button>
            <Button variant="ghost" onClick={() => setStops(stops.map((s) => ({ ...s, pos: 100 - s.pos })))}>⇄ Reverse</Button>
          </Row>
        </Panel>
      </Grid2>
      <Panel>
        <Row align="center">
          <code className="output u-flex-1">{rule}</code>
          <span className="shrink"><CopyButton text={rule} /></span>
        </Row>
      </Panel>
    </Stack>
  );
}
