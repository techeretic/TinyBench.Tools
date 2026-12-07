import { useMemo, useState } from 'react';
import { contrast, parseColor, toHex } from '../../lib/color';
import { Button, Row, Stack } from '../../components/ds';

function ColorInput({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  const rgb = parseColor(value);
  return (
    <div>
      <label>{label}</label>
      <Row className="u-gap-8">
        <input type="color" className="shrink color-md" aria-label={`${label}: pick a color`} value={rgb ? toHex({ ...rgb, a: 1 }) : '#000000'} onChange={(e) => onChange(e.target.value)} />
        <input type="text" className="mono" aria-label={label} value={value} onChange={(e) => onChange(e.target.value)} spellCheck={false} />
      </Row>
    </div>
  );
}

const Badge = ({ pass, label }: { pass: boolean; label: string }) => (
  <div className="stat"><b className={pass ? 'ok' : 'error'}>{pass ? 'Pass' : 'Fail'}</b><span>{label}</span></div>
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
        <ColorInput label="Text color" value={fg} onChange={setFg} />
        <Button onClick={() => { setFg(bg); setBg(fg); }} title="Swap">⇄</Button>
        <ColorInput label="Background color" value={bg} onChange={setBg} />
      </Row>
      <div style={{ background: bg, color: fg, borderRadius: 'var(--radius-lg)', padding: '1.5rem', border: '1px solid var(--color-border)' }}>
        <p className="u-fs-1_6rem-fw-700-m-0-0-0_5rem">Large heading text</p>
        <p className="flush">Normal body text looks like this. The quick brown fox jumps over the lazy dog.</p>
      </div>
      {ratio === null ? <p className="error">Enter two valid colors.</p> : (
        <>
          <div className="stat-grid">
            <div className="stat"><b>{ratio.toFixed(2)}:1</b><span>Contrast ratio</span></div>
            <Badge pass={ratio >= 4.5} label="AA · normal text (4.5)" />
            <Badge pass={ratio >= 3} label="AA · large text (3)" />
            <Badge pass={ratio >= 7} label="AAA · normal text (7)" />
            <Badge pass={ratio >= 4.5} label="AAA · large text (4.5)" />
            <Badge pass={ratio >= 3} label="UI components (3)" />
          </div>
          <p className="muted small">Large text means at least 24px regular, or 18.66px bold. Transparency is ignored.</p>
        </>
      )}
    </Stack>
  );
}
