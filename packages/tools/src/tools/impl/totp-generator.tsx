import { useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import { CopyButton, Segmented } from '../../components/ui';
import { Button, Grid2, Note, Panel, Row, Stack } from '../../components/ds';
import { toolsConfig } from '../../config';
import { messages } from '../../i18n';
import en from '../../i18n/en/totp-generator';

const t = messages('totp-generator', en);

const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const b32encode = (u: Uint8Array) => { let bits = '', out = ''; for (const b of u) bits += b.toString(2).padStart(8, '0'); for (let i = 0; i + 5 <= bits.length; i += 5) out += B32[parseInt(bits.slice(i, i + 5), 2)]; return out; };
function b32decode(s: string) {
  const clean = s.toUpperCase().replace(/[\s=-]/g, '');
  if (!clean || /[^A-Z2-7]/.test(clean)) throw new Error(t('badSecret'));
  let bits = '';
  for (const c of clean) bits += B32.indexOf(c).toString(2).padStart(5, '0');
  return Uint8Array.from({ length: Math.floor(bits.length / 8) }, (_, i) => parseInt(bits.slice(i * 8, i * 8 + 8), 2));
}

type Algo = 'SHA-1' | 'SHA-256' | 'SHA-512';

/** RFC 6238 TOTP via Web Crypto HMAC. */
async function totp(key: Uint8Array, counter: number, digits: number, algo: Algo) {
  const msg = new Uint8Array(8);
  new DataView(msg.buffer).setBigUint64(0, BigInt(counter));
  const k = await crypto.subtle.importKey('raw', key as BufferSource, { name: 'HMAC', hash: algo }, false, ['sign']);
  const h = new Uint8Array(await crypto.subtle.sign('HMAC', k, msg));
  const o = h[h.length - 1] & 15;
  const n = ((h[o] & 127) << 24) | (h[o + 1] << 16) | (h[o + 2] << 8) | h[o + 3];
  return String(n % 10 ** digits).padStart(digits, '0');
}

export default function TotpGenerator() {
  const [secret, setSecret] = useState(() => b32encode(crypto.getRandomValues(new Uint8Array(20))));
  const [issuer, setIssuer] = useState(() => toolsConfig().siteName);
  const [account, setAccount] = useState('test@example.com');
  const [digits, setDigits] = useState<'6' | '8'>('6');
  const [period, setPeriod] = useState<'30' | '60'>('30');
  const [algo, setAlgo] = useState<Algo>('SHA-1');
  const [now, setNow] = useState(Date.now());
  const [codes, setCodes] = useState<{ prev: string; cur: string; next: string } | null>(null);
  const [qr, setQr] = useState('');
  const [check, setCheck] = useState('');

  useEffect(() => { const timer = setInterval(() => setNow(Date.now()), 250); return () => clearInterval(timer); }, []);
  const p = Number(period);
  const counter = Math.floor(now / 1000 / p);
  const left = p - (Math.floor(now / 1000) % p);

  const { key, error } = useMemo(() => { try { return { key: b32decode(secret), error: '' }; } catch (e) { return { key: null, error: (e as Error).message }; } }, [secret]);

  useEffect(() => {
    if (!key) { setCodes(null); return; }
    let live = true;
    Promise.all([-1, 0, 1].map((d) => totp(key, counter + d, Number(digits), algo))).then(([prev, cur, next]) => { if (live) setCodes({ prev, cur, next }); });
    return () => { live = false; };
  }, [key, counter, digits, algo]);

  const uri = `otpauth://totp/${encodeURIComponent(issuer)}:${encodeURIComponent(account)}?secret=${secret.replace(/[\s=]/g, '').toUpperCase()}&issuer=${encodeURIComponent(issuer)}&algorithm=${algo.replace('-', '')}&digits=${digits}&period=${period}`;
  useEffect(() => { if (key) QRCode.toDataURL(uri, { margin: 1, width: 220 }).then(setQr); else setQr(''); }, [uri, key]);

  const verdict = check.length === Number(digits) && codes ? (check === codes.cur ? 'match' : check === codes.prev || check === codes.next ? 'adjacent' : 'no') : '';
  /** In two halves: 720 949, and 8 digits as 4 + 4. */
  const grouped = (c: string) => `${c.slice(0, c.length / 2)} ${c.slice(c.length / 2)}`;

  return (
    <Stack>
      <Row>
        <div><label htmlFor="tp-s">{t('secret')}</label><input id="tp-s" type="text" className="mono" value={secret} onChange={(e) => setSecret(e.target.value)} spellCheck={false} /></div>
        <Button onClick={() => setSecret(b32encode(crypto.getRandomValues(new Uint8Array(20))))}>{t('newSecret')}</Button>
        <span className="shrink"><CopyButton text={secret} /></span>
      </Row>
      {error && <p className="error">{error}</p>}
      <Grid2 top>
        <Panel className="u-ta-center" result>
          <label>{t('current')}</label>
          <div className="mono u-fs-clamp-2rem-6vw-3rem-fw-800-letter-spacing-0_06em">{codes ? grouped(codes.cur) : '— — —'}</div>
          <div className="u-h-6-bg-color-surface-sunken-r-3-of-hidden-m-0_5rem-0" role="progressbar" aria-valuemin={0} aria-valuemax={p} aria-valuenow={left} aria-label={t('timer')}>
            <div style={{ height: '100%', width: `${(left / p) * 100}%`, background: left <= 5 ? 'var(--color-danger)' : 'var(--cat)', transition: 'width .25s linear' }} />
          </div>
          <div className="muted small">{t.rich('around', { mono: (c) => <span className="mono">{c}</span> }, { left, previous: codes?.prev ?? '', next: codes?.next ?? '' })}</div>
          <Row className="u-justify-center-mt-0_6rem"><span className="shrink"><CopyButton text={codes?.cur ?? ''} label={t('copyCode')} /></span></Row>
          <div className="u-mt-0_8rem-ta-left">
            <label htmlFor="tp-c">{t('check')}</label>
            <input id="tp-c" type="text" inputMode="numeric" className="mono" value={check} onChange={(e) => setCheck(e.target.value.replace(/\D/g, '').slice(0, Number(digits)))} placeholder={'0'.repeat(Number(digits))} />
            {verdict === 'match' && <p className="ok small u-m-0_3rem-0-0">{t('match')}</p>}
            {verdict === 'adjacent' && <p className="small u-m-0_3rem-0-0">{t('adjacent')}</p>}
            {verdict === 'no' && <p className="error small u-m-0_3rem-0-0">{t('noMatch')}</p>}
          </div>
        </Panel>
        <Panel className="stack">
          {qr && <img className="u-self-center-r-8" src={qr} alt={t('qr')} width={180} height={180} />}
          <Row>
            <div><label htmlFor="tp-i">{t('issuer')}</label><input id="tp-i" type="text" value={issuer} onChange={(e) => setIssuer(e.target.value)} /></div>
            <div><label htmlFor="tp-a">{t('account')}</label><input id="tp-a" type="text" value={account} onChange={(e) => setAccount(e.target.value)} /></div>
          </Row>
          <Row>
            <Segmented value={digits} onChange={setDigits} options={[{ value: '6', label: t('sixDigits') }, { value: '8', label: '8' }]} />
            <Segmented value={period} onChange={setPeriod} options={[{ value: '30', label: t('seconds', { n: 30 }) }, { value: '60', label: t('seconds', { n: 60 }) }]} />
            <Segmented<Algo> value={algo} onChange={setAlgo} options={[{ value: 'SHA-1', label: 'SHA-1' }, { value: 'SHA-256', label: '256' }, { value: 'SHA-512', label: '512' }]} />
          </Row>
          <Note>{t('defaults')}</Note>
          <Row align="center"><code className="output small u-flex-1">{uri}</code><span className="shrink"><CopyButton text={uri} className="btn ghost" /></span></Row>
        </Panel>
      </Grid2>
    </Stack>
  );
}
