import { useCallback, useEffect, useState } from 'react';
import { CopyButton, Segmented } from '../../components/ui';
import { Button, Checkbox, Fixed, Panel, Row, Stack } from '../../components/ds';

const SETS = {
  lower: 'abcdefghijklmnopqrstuvwxyz',
  upper: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ',
  digits: '0123456789',
  symbols: '!@#$%^&*()-_=+[]{};:,.<>/?~',
};
const AMBIGUOUS = /[Il1O0o]/g;
// Short, common, easy-to-type words. 256 words = 8 bits each.
const WORDS = 'able acid aged also area army away baby back ball band bank base bath bear beat bell belt best bird blow blue boat body bone book boot born boss both bowl bulk burn bush busy cafe cake call calm camp card care cart case cash cast cell chef chip city clay club coal coat code cold cook cool copy corn cost crew crop dark data dawn deal deck deep deer desk dial diet dirt dish dock door dose down draw drop drum duck dust duty earn east easy edge else epic even exit face fact fair fall farm fast fear feed feel file fill film find fire firm fish five flag flat flow folk food foot fork form four free frog fuel full fund gain game gate gear gift girl glad goal gold golf good grab gray grid grow hair half hall hand hard harm hawk head heat help herb hero high hill hint hold hole home hook hope horn host hour huge idea inch iron item jazz join joke jump jury keen kept kick kind king kite knee lake lamp land lane last late lazy leaf lens life lift lime line link lion list load loan lock loft long loop lord loud love luck lung mail main make mall mark mask meal mild milk mind mint mode moon more most move much nail name navy near neat neck nest news next nice nine node noon nose note oven pace pack page pain pair palm park path peak pear pine pink pipe plan play plot poem pool port pull pure push quiz race rain ramp rank rare rest rice rich ride ring rise road rock roof room root rope rose ruby rule safe sail salt sand seed ship shoe shop silk sing sink site size skin slow snow soap sock soft soil song soup star stem step suit sun swim tail tale tank task team tent test text tide tile time tiny tool tour town tree trip tuna twin type unit vast verb view vote wage wake walk wall warm wave weak wear west wide wild wind wine wing wise wolf wood wool word work yard year zero zone'.split(' ');

const randInt = (n: number) => {
  // Rejection sampling to avoid modulo bias.
  const max = Math.floor(0x100000000 / n) * n;
  const buf = new Uint32Array(1);
  do crypto.getRandomValues(buf); while (buf[0] >= max);
  return buf[0] % n;
};

export default function PasswordGenerator() {
  const [mode, setMode] = useState<'chars' | 'words'>('chars');
  const [len, setLen] = useState(20);
  const [opts, setOpts] = useState({ lower: true, upper: true, digits: true, symbols: true, noAmbiguous: false });
  const [nWords, setNWords] = useState(5);
  const [sep, setSep] = useState('-');
  const [capWords, setCapWords] = useState(true);
  const [pw, setPw] = useState('');
  const [bits, setBits] = useState(0);

  const gen = useCallback(() => {
    if (mode === 'chars') {
      const chosen = (Object.keys(SETS) as (keyof typeof SETS)[]).filter((k) => opts[k]).map((k) => (opts.noAmbiguous ? SETS[k].replace(AMBIGUOUS, '') : SETS[k]));
      if (!chosen.length) { setPw(''); setBits(0); return; }
      const pool = chosen.join('');
      // Guarantee at least one char from each chosen set, then shuffle.
      const chars = chosen.map((s) => s[randInt(s.length)]);
      while (chars.length < len) chars.push(pool[randInt(pool.length)]);
      for (let i = chars.length - 1; i > 0; i--) { const j = randInt(i + 1); [chars[i], chars[j]] = [chars[j], chars[i]]; }
      setPw(chars.slice(0, len).join(''));
      setBits(len * Math.log2(pool.length));
    } else {
      const w = Array.from({ length: nWords }, () => { const x = WORDS[randInt(WORDS.length)]; return capWords ? x[0].toUpperCase() + x.slice(1) : x; });
      setPw(w.join(sep));
      setBits(nWords * Math.log2(WORDS.length));
    }
  }, [mode, len, opts, nWords, sep, capWords]);
  useEffect(gen, [gen]);

  // [label, bar color, text color]
  // Meaning-based tokens, so every theme reads it the same way (a theme's accent may be any color).
  const strength = bits < 40 ? ['Weak', 'var(--color-danger)'] : bits < 64 ? ['Fair', 'var(--color-warn)'] : ['Strong', 'var(--color-ok)'];
  if (bits >= 100) strength[0] = 'Very strong';

  return (
    <Stack>
      <Segmented value={mode} onChange={setMode} options={[{ value: 'chars', label: 'Password' }, { value: 'words', label: 'Passphrase' }]} />
      <Panel className="u-d-flex-gap-0_75rem-items-center-wrap-wrap">
        <code className="u-flex-1-1-300px-fs-1_25rem-wb-break-all">{pw || '—'}</code>
        <Button onClick={gen}>↻ New</Button>
        <CopyButton text={pw} className="btn primary" />
      </Panel>
      <div>
        <div className="meter" role="meter" aria-label="Password strength" aria-valuemin={0} aria-valuemax={128} aria-valuenow={Math.round(bits)} aria-valuetext={strength[0]}>
          <div style={{ width: `${Math.min(100, (bits / 128) * 100)}%`, background: strength[1] }} />
        </div>
        <p className="small u-m-0_4rem-0-0"><b style={{ color: strength[1] }}>{strength[0]}</b> <span className="muted">· about {Math.round(bits)} bits of entropy</span></p>
      </div>
      {mode === 'chars' ? (
        <>
          <div><label>Length: {len}</label><input type="range" min={6} max={128} value={len} onChange={(e) => setLen(Number(e.target.value))} /></div>
          <Row>
            {([['lower', 'a–z'], ['upper', 'A–Z'], ['digits', '0–9'], ['symbols', '!@#…'], ['noAmbiguous', 'Avoid look-alikes (Il1O0)']] as const).map(([k, l]) => (
              <label key={k} className="check shrink"><input type="checkbox" checked={opts[k]} onChange={(e) => setOpts({ ...opts, [k]: e.target.checked })} /> {l}</label>
            ))}
          </Row>
        </>
      ) : (
        <Row>
          <div><label>Words: {nWords}</label><input type="range" min={3} max={12} value={nWords} onChange={(e) => setNWords(Number(e.target.value))} /></div>
          <Fixed width={100}><label>Separator</label><input type="text" value={sep} maxLength={3} onChange={(e) => setSep(e.target.value)} /></Fixed>
          <Checkbox label="Capitalize" checked={capWords} onChange={(e) => setCapWords(e.target.checked)} />
        </Row>
      )}
    </Stack>
  );
}
