import QRCode from 'qrcode';
import { useEffect, useMemo, useState } from 'react';
import { downloadBlob, Segmented } from '../../components/ui';
import { Button, Grid2, Row, Stack } from '../../components/ds';
import { toolsConfig } from '../../config';

type Mode = 'text' | 'wifi';
type Level = 'L' | 'M' | 'Q' | 'H';
const esc = (s: string) => s.replace(/([\\;,:"])/g, '\\$1');

export default function QrCodeGenerator() {
  const [mode, setMode] = useState<Mode>('text');
  const [text, setText] = useState(() => toolsConfig().origin);
  const [ssid, setSsid] = useState('');
  const [pass, setPass] = useState('');
  const [enc, setEnc] = useState('WPA');
  const [hidden, setHidden] = useState(false);
  const [fg, setFg] = useState('#000000');
  const [bg, setBg] = useState('#ffffff');
  const [size, setSize] = useState(512);
  const [level, setLevel] = useState<Level>('M');
  const [png, setPng] = useState('');
  const [svg, setSvg] = useState('');
  const [err, setErr] = useState('');

  const payload = useMemo(
    () => (mode === 'text' ? text : ssid ? `WIFI:T:${enc === 'nopass' ? 'nopass' : enc};S:${esc(ssid)};${enc !== 'nopass' ? `P:${esc(pass)};` : ''}${hidden ? 'H:true;' : ''};` : ''),
    [mode, text, ssid, pass, enc, hidden],
  );

  useEffect(() => {
    if (!payload) { setPng(''); setSvg(''); return; }
    const opts = { errorCorrectionLevel: level, margin: 2, color: { dark: fg, light: bg } };
    Promise.all([QRCode.toDataURL(payload, { ...opts, width: size }), QRCode.toString(payload, { ...opts, type: 'svg' })])
      .then(([p, s]) => { setPng(p); setSvg(s); setErr(''); })
      .catch((e) => setErr(e.message));
  }, [payload, fg, bg, size, level]);

  return (
    <Grid2>
      <Stack>
        <Segmented value={mode} onChange={setMode} options={[{ value: 'text', label: 'Link / text' }, { value: 'wifi', label: 'Wi-Fi' }]} />
        {mode === 'text' ? (
          <div><label>Link or text</label><textarea className="u-minh-100" value={text} onChange={(e) => setText(e.target.value)} /></div>
        ) : (
          <>
            <div><label>Network name (SSID)</label><input type="text" value={ssid} onChange={(e) => setSsid(e.target.value)} /></div>
            <Row>
              <div><label>Security</label><select value={enc} onChange={(e) => setEnc(e.target.value)}><option value="WPA">WPA/WPA2/WPA3</option><option value="WEP">WEP</option><option value="nopass">None</option></select></div>
              {enc !== 'nopass' && <div><label>Password</label><input type="text" value={pass} onChange={(e) => setPass(e.target.value)} /></div>}
            </Row>
            <label className="check"><input type="checkbox" checked={hidden} onChange={(e) => setHidden(e.target.checked)} /> Hidden network</label>
          </>
        )}
        <Row>
          <div><label>Foreground</label><input className="u-w-100pc-h-40" type="color" value={fg} onChange={(e) => setFg(e.target.value)} /></div>
          <div><label>Background</label><input className="u-w-100pc-h-40" type="color" value={bg} onChange={(e) => setBg(e.target.value)} /></div>
          <div><label>Error correction</label><select value={level} onChange={(e) => setLevel(e.target.value as Level)}><option value="L">Low (7%)</option><option value="M">Medium (15%)</option><option value="Q">Quartile (25%)</option><option value="H">High (30%)</option></select></div>
        </Row>
        <div><label>PNG size: {size}px</label><input type="range" min={128} max={2048} step={64} value={size} onChange={(e) => setSize(Number(e.target.value))} /></div>
      </Stack>
      <Stack className="u-items-center">
        {err && <p className="error">{err}</p>}
        {png ? <img className="u-w-100pc-maxw-360-ir-pixelated-r-8-b-1px-solid-color-border" src={png} alt="QR code preview" /> : <div className="panel muted u-w-100pc-ta-center">Enter something to encode</div>}
        <Row className="u-justify-center">
          <Button variant="primary" disabled={!png} onClick={async () => downloadBlob(await (await fetch(png)).blob(), 'qr-code.png')}>Download PNG</Button>
          <Button disabled={!svg} onClick={() => downloadBlob(new Blob([svg], { type: 'image/svg+xml' }), 'qr-code.svg')}>Download SVG</Button>
        </Row>
      </Stack>
    </Grid2>
  );
}
