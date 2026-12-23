import { useMemo, useState } from 'react';
import { CopyButton } from '../../components/ui';
import { hslToRgb, parseColor, toHex, toHsl, toHslString, toOklchString, toRgbString } from '../../lib/color';
import { Grid2, Panel, Row, Stack } from '../../components/ds';
import { messages } from '../../i18n';
import en from '../../i18n/en/color-converter';

const t = messages('color-converter', en);

export default function ColorConverter() {
  const [value, setValue] = useState('#4f46e5');
  const rgb = useMemo(() => parseColor(value), [value]);

  const formats = rgb ? [
    { label: 'HEX', v: toHex(rgb) },
    { label: 'RGB', v: toRgbString(rgb) },
    { label: 'HSL', v: toHslString(rgb) },
    { label: 'OKLCH', v: toOklchString(rgb) },
  ] : [];

  const scale = useMemo(() => {
    if (!rgb) return [];
    const { h, s } = toHsl(rgb);
    return [95, 85, 75, 65, 55, 45, 35, 25, 15].map((l) => toHex(hslToRgb(h, s, l)));
  }, [rgb]);

  return (
    <Stack>
      <Row>
        <input type="color" value={rgb ? toHex({ ...rgb, a: 1 }) : '#000000'} onChange={(e) => setValue(e.target.value)} className="shrink color-lg" aria-label={t('pick')} />
        <div className="u-flex-1-1-260px">
          <input type="text" className="mono" value={value} onChange={(e) => setValue(e.target.value)} placeholder={t('placeholder', { examples: '#fff, rgb(…), hsl(…), oklch(…), tomato' })} spellCheck={false} />
        </div>
      </Row>
      {!rgb && value.trim() && <p className="error">{t('invalid')}</p>}
      {rgb && (
        <Grid2>
          <div style={{ background: toRgbString(rgb), borderRadius: 'var(--radius-lg)', minHeight: 200, border: '1px solid var(--color-border)' }} />
          <Panel>
            <table className="list"><tbody>
              {formats.map((f) => (
                <tr key={f.label}><td className="muted u-w-70">{f.label}</td><td className="mono">{f.v}</td><td className="u-w-90"><CopyButton text={f.v} className="btn ghost" /></td></tr>
              ))}
            </tbody></table>
          </Panel>
        </Grid2>
      )}
      {scale.length > 0 && (
        <div>
          <label>{t('scale')}</label>
          <div className="u-d-grid-cols-repeat-9-1fr-r-radius-lg-of-hidden-b-1px-solid-color-border">
            {scale.map((hex, i) => (
              <button key={hex + i} title={hex} onClick={() => setValue(hex)} style={{ background: hex, height: 56, border: 0, cursor: 'pointer', color: i < 4 ? '#000' : '#fff' /* ds-ok: text on a user color swatch */, fontFamily: 'var(--font-mono)', fontSize: '0.7rem' }}>{hex}</button>
            ))}
          </div>
        </div>
      )}
    </Stack>
  );
}
