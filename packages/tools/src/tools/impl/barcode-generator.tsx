import { useEffect, useRef, useState } from 'react';
import JsBarcode from 'jsbarcode';
import Icon from '../../components/Icon';
import { downloadBlob, tu } from '../../components/ui';
import { messages } from '../../i18n';
import en from '../../i18n/en/barcode-generator';
import { canvasToBlob } from '../../lib/pdf';
import { Button, Checkbox, Fixed, Note, Panel, Row, Slider, Stack } from '../../components/ds';

const t = messages('barcode-generator', en);

/** A barcode library's name for a format. What it can hold is the message of the same name. */
type FormatId = 'CODE128' | 'EAN13' | 'EAN8' | 'UPC' | 'CODE39' | 'ITF14' | 'codabar' | 'MSI';

const FORMATS: { id: FormatId; name: string; sample: string }[] = [
  { id: 'CODE128', name: 'Code 128', sample: 'PRATHAMESH-0042' },
  { id: 'EAN13', name: 'EAN-13', sample: '5901234123457' },
  { id: 'EAN8', name: 'EAN-8', sample: '96385074' },
  { id: 'UPC', name: 'UPC-A', sample: '036000291452' },
  { id: 'CODE39', name: 'Code 39', sample: 'ABC-1234' },
  { id: 'ITF14', name: 'ITF-14', sample: '15400141288763' },
  { id: 'codabar', name: 'Codabar', sample: 'A40156B' },
  { id: 'MSI', name: 'MSI', sample: '1234567' },
];

export default function BarcodeGenerator() {
  const [fmt, setFmt] = useState(FORMATS[0]);
  const [value, setValue] = useState(FORMATS[0].sample);
  const [width, setWidth] = useState(2);
  const [height, setHeight] = useState(90);
  const [showText, setShowText] = useState(true);
  const [fg, setFg] = useState('#000000');
  const [bg, setBg] = useState('#ffffff');
  const [error, setError] = useState('');
  const svg = useRef<SVGSVGElement>(null);

  useEffect(() => {
    if (!svg.current) return;
    // The library reads É, Ñ and some others as Code 128 control codes: "CAFÉ" became a barcode for "CAF".
    if (fmt.id === 'CODE128' && /[^\x00-\x7f]/.test(value)) { setError(t('accents')); return; }
    let ok = true;
    try {
      JsBarcode(svg.current, value || ' ', { format: fmt.id, width, height, displayValue: showText, lineColor: fg, background: bg, margin: 12, font: 'ui-monospace, monospace', fontSize: 16, valid: (v: boolean) => { ok = v; } });
      setError(ok ? '' : t('invalid', { value, format: fmt.name, hint: t(fmt.id) }));
    } catch (e) { setError((e as Error).message || t('invalidValue', { format: fmt.name })); }
  }, [value, fmt, width, height, showText, fg, bg]);

  const svgText = () => new XMLSerializer().serializeToString(svg.current!);
  const name = t('fileName', { format: fmt.id.toLowerCase(), value: value.replace(/[^\w-]+/g, '_').slice(0, 40) });
  const savePng = async () => {
    const s = svg.current!;
    const w = s.width.baseVal.value, h = s.height.baseVal.value;
    const img = new Image();
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svgText());
    await img.decode();
    const c = document.createElement('canvas');
    c.width = w * 3; c.height = h * 3; // 3× for print
    const ctx = c.getContext('2d')!;
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(img, 0, 0, c.width, c.height);
    downloadBlob(await canvasToBlob(c, 'image/png'), `${name}.png`);
  };

  return (
    <Stack>
      <Row>
        <Fixed width={170}>
          <label htmlFor="bc-f">{tu('format')}</label>
          <select id="bc-f" value={fmt.id} onChange={(e) => { const f = FORMATS.find((x) => x.id === e.target.value)!; setFmt(f); setValue(f.sample); }}>
            {FORMATS.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
          </select>
        </Fixed>
        <div><label htmlFor="bc-v">{t('value')}</label><input id="bc-v" type="text" className="mono" value={value} onChange={(e) => setValue(e.target.value)} spellCheck={false} /></div>
      </Row>
      <Note>{t(fmt.id)}</Note>
      <Panel className="u-d-grid-place-center-minh-180-ox-auto-bg-repeating-conic-gradient-color-surface-sunken-0-25pc-color-surface-0-50pc-0-0-16px-16px" result>
        <svg ref={svg} role="img" aria-label={t('picture', { format: fmt.name, value })} style={{ maxWidth: '100%', height: 'auto', opacity: error ? 0.25 : 1 }} />
      </Panel>
      {error && <p className="error">{error}</p>}
      <Row>
        <Slider id="bc-w" label={t('barWidth')} shown={t('px', { n: width })} min={1} max={4} step={1} value={width} onValue={setWidth} />
        <Slider id="bc-h" label={t('height')} shown={t('px', { n: height })} min={30} max={200} value={height} onValue={setHeight} />
        <Checkbox atInput label={t('showText')} checked={showText} onChange={(e) => setShowText(e.target.checked)} />
        <label className="check shrink at-input">{t('bars')} <input type="color" value={fg} onChange={(e) => setFg(e.target.value)} className="color-sm" /></label>
        <label className="check shrink at-input">{t('background')} <input type="color" value={bg} onChange={(e) => setBg(e.target.value)} className="color-sm" /></label>
      </Row>
      <Row>
        <Button variant="primary" disabled={!!error} onClick={savePng}><Icon name="download" size={15} />PNG</Button>
        <Button disabled={!!error} onClick={() => downloadBlob(new Blob([svgText()], { type: 'image/svg+xml' }), `${name}.svg`)}><Icon name="download" size={15} />SVG</Button>
      </Row>
      <Note>{t('note')}</Note>
    </Stack>
  );
}
