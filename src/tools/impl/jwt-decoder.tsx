import { useEffect, useMemo, useState } from 'react';
import { CopyButton } from '../../components/ui';
import { Grid2, Output, Panel, Row, Stack } from '../../components/ds';

const SAMPLE =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIiwibmFtZSI6IkphbmUgRG9lIiwiaWF0IjoxNzAwMDAwMDAwLCJleHAiOjQxMDI0NDQ4MDB9.';

function b64urlToBytes(s: string) {
  let t = s.replace(/-/g, '+').replace(/_/g, '/');
  while (t.length % 4) t += '=';
  return Uint8Array.from(atob(t), (c) => c.charCodeAt(0));
}
const b64urlJson = (s: string) => JSON.parse(new TextDecoder().decode(b64urlToBytes(s)));
const fmtTime = (sec: number) => `${new Date(sec * 1000).toLocaleString()} (${relative(sec)})`;
function relative(sec: number) {
  const d = Math.round(sec - Date.now() / 1000);
  const abs = Math.abs(d);
  const [n, u] = abs < 60 ? [abs, 'second'] : abs < 3600 ? [abs / 60, 'minute'] : abs < 86400 ? [abs / 3600, 'hour'] : [abs / 86400, 'day'];
  return new Intl.RelativeTimeFormat(undefined, { numeric: 'auto' }).format(Math.round(d < 0 ? -n : n), u as Intl.RelativeTimeFormatUnit);
}

export default function JwtDecoder() {
  const [token, setToken] = useState(SAMPLE);
  const [secret, setSecret] = useState('');
  const [verified, setVerified] = useState<null | boolean>(null);

  const decoded = useMemo(() => {
    const parts = token.trim().split('.');
    if (parts.length < 2) return { error: 'A JWT has three parts separated by dots.' };
    try {
      return { header: b64urlJson(parts[0]), payload: b64urlJson(parts[1]), parts };
    } catch {
      return { error: 'Could not decode. Check that the token is complete.' };
    }
  }, [token]);

  useEffect(() => {
    setVerified(null);
    if (!secret || !('header' in decoded) || !decoded.parts) return;
    const alg = String(decoded.header.alg || '');
    const hash = { HS256: 'SHA-256', HS384: 'SHA-384', HS512: 'SHA-512' }[alg];
    if (!hash || !decoded.parts[2]) return;
    let cancelled = false;
    (async () => {
      const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash }, false, ['verify']);
      const ok = await crypto.subtle.verify('HMAC', key, b64urlToBytes(decoded.parts![2]), new TextEncoder().encode(`${decoded.parts![0]}.${decoded.parts![1]}`));
      if (!cancelled) setVerified(ok);
    })().catch(() => !cancelled && setVerified(false));
    return () => { cancelled = true; };
  }, [secret, decoded]);

  const p = 'payload' in decoded ? decoded.payload : null;
  const isHmac = 'header' in decoded && /^HS(256|384|512)$/.test(String(decoded.header.alg));

  return (
    <Stack>
      <div><label>Token</label><textarea className="u-minh-120-wb-break-all" value={token} onChange={(e) => setToken(e.target.value)} spellCheck={false} /></div>
      {'error' in decoded ? (
        <p className="error">{decoded.error}</p>
      ) : (
        <>
          {p && (p.exp || p.iat || p.nbf) && (
            <Panel>
              <dl className="kv">
                {p.iat && (<><dt>Issued</dt><dd>{fmtTime(p.iat)}</dd></>)}
                {p.nbf && (<><dt>Not before</dt><dd>{fmtTime(p.nbf)}</dd></>)}
                {p.exp && (<><dt>Expires</dt><dd className={p.exp * 1000 < Date.now() ? 'error' : 'ok'}>{fmtTime(p.exp)}{p.exp * 1000 < Date.now() ? ' — expired' : ''}</dd></>)}
              </dl>
            </Panel>
          )}
          <Grid2>
            <div><Row><label>Header</label><span className="shrink"><CopyButton text={JSON.stringify(decoded.header, null, 2)} className="btn ghost" /></span></Row><Output>{JSON.stringify(decoded.header, null, 2)}</Output></div>
            <div><Row><label>Payload</label><span className="shrink"><CopyButton text={JSON.stringify(p, null, 2)} className="btn ghost" /></span></Row><Output>{JSON.stringify(p, null, 2)}</Output></div>
          </Grid2>
          <Panel>
            <label>Verify signature (HMAC secret)</label>
            <input type="text" value={secret} onChange={(e) => setSecret(e.target.value)} placeholder={isHmac ? 'Enter the shared secret' : 'Only HS256/384/512 can be verified here'} disabled={!isHmac} />
            {verified === true && <p className="ok u-mt-8">✓ Signature verified</p>}
            {verified === false && <p className="error u-mt-8">✗ Signature does not match</p>}
          </Panel>
        </>
      )}
    </Stack>
  );
}
