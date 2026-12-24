import { useEffect, useMemo, useState } from 'react';
import { CopyButton } from '../../components/ui';
import { Grid2, Output, Panel, Row, Stack, Warning } from '../../components/ds';
import { isRaw, parseExact } from '../../lib/json-exact';
import { dateTime, relativeTime } from '../../i18n';

const SAMPLE =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIiwibmFtZSI6IkphbmUgRG9lIiwiaWF0IjoxNzAwMDAwMDAwLCJleHAiOjQxMDI0NDQ4MDB9.6OhEuZfV7WlCmIuYk_6-dMVEPqCIWLDINM2rGk1nCPU';
const SAMPLE_SECRET = 'sample-secret';

function b64urlToBytes(s: string) {
  let t = s.replace(/-/g, '+').replace(/_/g, '/');
  while (t.length % 4) t += '=';
  return Uint8Array.from(atob(t), (c) => c.charCodeAt(0));
}
/** The object in a part, its long numbers (an id, say) as they are in the token. */
function b64urlJson(s: string): Record<string, unknown> {
  const v = parseExact(new TextDecoder().decode(b64urlToBytes(s)));
  if (!v || typeof v !== 'object' || Array.isArray(v) || isRaw(v)) throw new Error();
  return v as Record<string, unknown>;
}
/** A time in the token, which can be 0. Anything that isn't a time is only in the payload. */
const time = (v: unknown) => (typeof v === 'number' && Math.abs(v) <= 8.64e12 ? v : null);
const fmtTime = (sec: number) => `${dateTime(new Date(sec * 1000))} (${relative(sec)})`;
function relative(sec: number) {
  const d = Math.round(sec - Date.now() / 1000);
  const abs = Math.abs(d);
  const [n, u] = abs < 60 ? [abs, 'second'] : abs < 3600 ? [abs / 60, 'minute'] : abs < 86400 ? [abs / 3600, 'hour'] : [abs / 86400, 'day'];
  return relativeTime(Math.round(d < 0 ? -n : n), u as Intl.RelativeTimeFormatUnit);
}

export default function JwtDecoder() {
  const [token, setToken] = useState(SAMPLE);
  const [secret, setSecret] = useState('');
  const [verified, setVerified] = useState<null | boolean>(null);

  const decoded = useMemo((): { error: string } | { header: Record<string, unknown>; payload: Record<string, unknown>; parts: string[] } => {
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
    if (!secret || 'error' in decoded) return;
    const alg = String(decoded.header.alg || '');
    const hash = { HS256: 'SHA-256', HS384: 'SHA-384', HS512: 'SHA-512' }[alg];
    if (!hash || !decoded.parts[2]) return;
    let cancelled = false;
    (async () => {
      const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash }, false, ['verify']);
      const ok = await crypto.subtle.verify('HMAC', key, b64urlToBytes(decoded.parts[2]), new TextEncoder().encode(`${decoded.parts[0]}.${decoded.parts[1]}`));
      if (!cancelled) setVerified(ok);
    })().catch(() => !cancelled && setVerified(false));
    return () => { cancelled = true; };
  }, [secret, decoded]);

  const p = 'payload' in decoded ? decoded.payload : null;
  const iat = time(p?.iat), nbf = time(p?.nbf), exp = time(p?.exp);
  const expired = exp !== null && exp * 1000 < Date.now();
  const isHmac = 'header' in decoded && /^HS(256|384|512)$/.test(String(decoded.header.alg));

  const alg = 'header' in decoded ? String(decoded.header.alg ?? 'none') : '';
  const signed = 'header' in decoded && !!decoded.parts[2] && !/^none$/i.test(alg);

  return (
    <Stack>
      <div><label htmlFor="jwt-token">Token</label><textarea id="jwt-token" className="u-minh-120-wb-break-all" value={token} onChange={(e) => setToken(e.target.value)} spellCheck={false} /></div>
      {'error' in decoded ? (
        <p className="error">{decoded.error}</p>
      ) : (
        <>
          {/* Decoding proves nothing: say so before the contents, and say what a check did or didn't show. */}
          <div aria-live="polite" data-testid="jwt-status">
            {verified === true ? (
              <Panel><b className="ok">✓ The signature matches this secret.</b> Someone with the secret signed this token, and its contents haven’t changed since. Your server still has to check the expiry, issuer and audience.</Panel>
            ) : verified === false ? (
              <Warning><b className="error">✗ The signature does not match this secret. Don’t trust this token.</b> It was changed, made up, or signed with a different secret.</Warning>
            ) : (
              <Warning>
                <b>Decoded, not verified.</b> Anyone can write a token with any contents, so don’t trust what this one says.{' '}
                {!signed ? 'It has no signature, so there is nothing to check.'
                  : isHmac ? 'To check that it is genuine, enter its secret under “Verify signature”.'
                    : `This tool can’t check ${alg} signatures. Check it on your server, with the issuer’s public key.`}
              </Warning>
            )}
          </div>
          {(iat ?? nbf ?? exp) !== null && (
            <Panel>
              <dl className="kv">
                {iat !== null && (<><dt>Issued</dt><dd>{fmtTime(iat)}</dd></>)}
                {nbf !== null && (<><dt>Not before</dt><dd>{fmtTime(nbf)}</dd></>)}
                {exp !== null && (<><dt>Expires</dt><dd className={expired ? 'error' : verified ? 'ok' : undefined}>{fmtTime(exp)}{expired ? ' — expired' : ''}</dd></>)}
              </dl>
            </Panel>
          )}
          <Grid2>
            <div><Row><label>Header</label><span className="shrink"><CopyButton text={JSON.stringify(decoded.header, null, 2)} className="btn ghost" /></span></Row><Output>{JSON.stringify(decoded.header, null, 2)}</Output></div>
            <div><Row><label>Payload</label><span className="shrink"><CopyButton text={JSON.stringify(p, null, 2)} className="btn ghost" /></span></Row><Output>{JSON.stringify(p, null, 2)}</Output></div>
          </Grid2>
          <Panel>
            <label htmlFor="jwt-secret">Verify signature (HMAC secret)</label>
            <input id="jwt-secret" type="text" value={secret} onChange={(e) => setSecret(e.target.value)} placeholder={!signed ? 'This token has no signature' : isHmac ? 'Enter the shared secret' : 'Only HS256/384/512 can be verified here'} disabled={!isHmac || !signed} />
            {token.trim() === SAMPLE && <p className="muted small u-mt-8">The secret of this example token is <code>{SAMPLE_SECRET}</code>.</p>}
          </Panel>
        </>
      )}
    </Stack>
  );
}
