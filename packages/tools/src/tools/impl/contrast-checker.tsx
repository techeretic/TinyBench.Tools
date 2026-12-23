import { useMemo, useState } from 'react';
import { contrast, displayRatio, parseColor, toHex } from '../../lib/color';
import { Button, Row, Stack } from '../../components/ds';
import { messages, number } from '../../i18n';
import en from '../../i18n/en/contrast-checker';

const t = messages('contrast-checker', en);

function ColorInput({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  const rgb = parseColor(value);
  return (
    <div>
      <label>{label}</label>
      <Row className="u-gap-8">
        <input type="color" className="shrink color-md" aria-label={t('pick', { label })} value={rgb ? toHex({ ...rgb, a: 1 }) : '#000000'} onChange={(e) => onChange(e.target.value)} />
        <input type="text" className="mono" aria-label={label} value={value} onChange={(e) => onChange(e.target.value)} spellCheck={false} />
      </Row>
    </div>
  );
}

const Badge = ({ pass, label }: { pass: boolean; label: string }) => (
  <div className="stat"><b className={pass ? 'ok' : 'error'}>{t(pass ? 'pass' : 'fail')}</b><span>{label}</span></div>
);

export default function ContrastChecker() {
  const [fg, setFg] = useState('#1f2937');
  const [bg, setBg] = useState('#f9fafb');
  const ratio = useMemo(() => {
    const a = parseColor(fg), b = parseColor(bg);
    return a && b ? contrast(a, b) : null;
  }, [fg, bg]);

  return (
    <Stack>
      <Row>
        <ColorInput label={t('textColor')} value={fg} onChange={setFg} />
        <Button onClick={() => { setFg(bg); setBg(fg); }} title={t('swap')}>⇄</Button>
        <ColorInput label={t('backgroundColor')} value={bg} onChange={setBg} />
      </Row>
      <div style={{ background: bg, color: fg, borderRadius: 'var(--radius-lg)', padding: '1.5rem', border: '1px solid var(--color-border)' }}>
        <p className="u-fs-1_6rem-fw-700-m-0-0-0_5rem">{t('large')}</p>
        <p className="flush">{t('body')}</p>
      </div>
      {ratio === null ? <p className="error">{t('invalid')}</p> : (
        <>
          <div className="stat-grid">
            <div className="stat"><b>{number(displayRatio(ratio), { minimumFractionDigits: 2, maximumFractionDigits: 2 })}:1</b><span>{t('ratio')}</span></div>
            <Badge pass={ratio >= 4.5} label={t('aaNormal', { ratio: 4.5 })} />
            <Badge pass={ratio >= 3} label={t('aaLarge', { ratio: 3 })} />
            <Badge pass={ratio >= 7} label={t('aaaNormal', { ratio: 7 })} />
            <Badge pass={ratio >= 4.5} label={t('aaaLarge', { ratio: 4.5 })} />
            <Badge pass={ratio >= 3} label={t('ui', { ratio: 3 })} />
          </div>
          <p className="muted small">{t('note', { regular: 24, bold: 18.66 })}</p>
        </>
      )}
    </Stack>
  );
}
