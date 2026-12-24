import { useState } from 'react';
import { CopyButton, tu } from '../../components/ui';
import { Button, Checkbox, Grid2, Panel, Row, Slider, Stack } from '../../components/ds';
import { SHADOWS as PRESETS, presetName, layerCss, type ShadowLayer as Layer } from '../../lib/design-presets';
import { messages } from '../../i18n';
import en from '../../i18n/en/box-shadow-generator';

const t = messages('box-shadow-generator', en);

export default function BoxShadowGenerator() {
  const [layers, setLayers] = useState<Layer[]>(PRESETS[2][1]);
  const [sel, setSel] = useState(0);
  const [bg, setBg] = useState('#f1f2f6');
  const [box, setBox] = useState('#ffffff');
  const [radius, setRadius] = useState(16);

  const css = layers.map(layerCss).join(',\n    ');
  const rule = `box-shadow: ${css};`;
  const cur = layers[Math.min(sel, layers.length - 1)];
  const upd = (p: Partial<Layer>) => setLayers(layers.map((l, i) => (i === sel ? { ...l, ...p } : l)));
  const slider = (k: 'x' | 'y' | 'blur' | 'spread', min: number, max: number) => (
    <Slider id={`bs-${k}`} label={t(k)} shown={t('px', { n: cur[k] })} min={min} max={max} value={cur[k]} onValue={(v) => upd({ [k]: v })} />
  );

  return (
    <Stack>
      <Grid2 top>
        <Panel result style={{ background: bg, display: 'grid', placeItems: 'center', minHeight: 340 }}>
          <div style={{ width: 200, height: 140, background: box, borderRadius: radius, boxShadow: layers.map(layerCss).join(', '), display: 'grid', placeItems: 'center', color: '#55556b', fontSize: 14 }}>{t('preview')}</div>{/* ds-ok: label on a user-chosen box color */}
        </Panel>
        <Panel className="stack">
          <div className="chips flush">
            {PRESETS.map(([n, ls]) => <button key={n} type="button" className="chip" onClick={() => { setLayers(ls); setSel(0); }}>{presetName(n)}</button>)}
          </div>
          <Row align="center">
            <span className="small muted shrink">{t('layers')}</span>
            {layers.map((_, i) => <button key={i} type="button" className={'btn shrink' + (i === sel ? ' primary' : '')} onClick={() => setSel(i)}>{i + 1}</button>)}
            <Button variant="ghost" disabled={layers.length >= 6} onClick={() => { setLayers([...layers, { ...cur, y: cur.y * 2, blur: cur.blur * 2 }]); setSel(layers.length); }}>{t('add')}</Button>
            <Button variant="ghost" disabled={layers.length <= 1} onClick={() => { setLayers(layers.filter((_, i) => i !== sel)); setSel(0); }}>{tu('remove')}</Button>
          </Row>
          <Grid2>
            {slider('x', -50, 50)}
            {slider('y', -50, 80)}
            {slider('blur', 0, 120)}
            {slider('spread', -40, 40)}
          </Grid2>
          <Row align="center">
            <label className="check shrink">{tu('color')} <input type="color" value={cur.color} onChange={(e) => upd({ color: e.target.value })} className="color-sm" /></label>
            <Slider id="bs-a" label={t('opacity')} shown={tu('percent', { n: Math.round(cur.alpha * 100) })} min={0} max={1} step={0.01} value={cur.alpha} onValue={(alpha) => upd({ alpha })} />
            <Checkbox label={t('inset')} checked={cur.inset} onChange={(e) => upd({ inset: e.target.checked })} />
          </Row>
          <Row align="center">
            <label className="check shrink">{t('page')} <input type="color" value={bg} onChange={(e) => setBg(e.target.value)} className="color-sm" /></label>
            <label className="check shrink">{t('box')} <input type="color" value={box} onChange={(e) => setBox(e.target.value)} className="color-sm" /></label>
            <Slider id="bs-r" label={t('radius')} shown={t('px', { n: radius })} min={0} max={70} value={radius} onValue={setRadius} />
          </Row>
        </Panel>
      </Grid2>
      <Panel>
        <Row align="center" bar><b>CSS</b><span className="shrink push"><CopyButton text={rule} /></span></Row>
        <pre className="output flush">{rule}</pre>
      </Panel>
    </Stack>
  );
}
