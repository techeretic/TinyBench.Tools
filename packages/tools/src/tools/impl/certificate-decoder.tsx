import { useEffect, useState } from 'react';
import { CopyButton, Dropzone, SampleButton, ErrorText, KV, Note, Panel, Stack } from '../../components/ds';
import { blocks, decode, dnString, fingerprint, type Decoded } from '../../lib/x509';
import { toolsConfig } from '../../config';
import { date, messages } from '../../i18n';
import en from '../../i18n/en/certificate-decoder';

const t = messages('certificate-decoder', en);

interface Item { d?: Decoded; error?: string; label: string; sha256?: string; sha1?: string }

/** Always in UTC, as in the certificate, and saying so. English keeps the ISO form it always had. */
const fmtDate = (d: Date) => (toolsConfig().language === 'en'
  ? d.toISOString().replace('T', ' ').replace(/\.\d+Z$/, ' UTC')
  : date(d, { year: 'numeric', month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23', timeZone: 'UTC', timeZoneName: 'short' }));

function validity(d: Decoded, now: Date) {
  if (!d.notBefore || !d.notAfter) return null;
  const day = 86400000;
  const count = (n: number) => ({ n, days: String(n) });
  if (now < d.notBefore) return { cls: 'warn', text: t('notYet', count(Math.ceil((+d.notBefore - +now) / day))) };
  if (now > d.notAfter) return { cls: 'bad', text: t('expired', count(Math.floor((+now - +d.notAfter) / day))) };
  const left = Math.floor((+d.notAfter - +now) / day);
  return { cls: left < 30 ? 'warn' : 'ok', text: t('valid', count(left)) };
}

/** A self-signed certificate for example.com, made for this sample: its key was thrown away. */
const SAMPLE = `-----BEGIN CERTIFICATE-----
MIICMTCCAdegAwIBAgIUMpF/pVA5CxC8yyk/AnR7Y7ycKBowCgYIKoZIzj0EAwIw
RjELMAkGA1UEBhMCVVMxHTAbBgNVBAoMFEV4YW1wbGUgT3JnIChzYW1wbGUpMRgw
FgYDVQQDDA93d3cuZXhhbXBsZS5jb20wHhcNMjYxMjE3MDYyNDIwWhcNMzYxMjE0
MDYyNDIwWjBGMQswCQYDVQQGEwJVUzEdMBsGA1UECgwURXhhbXBsZSBPcmcgKHNh
bXBsZSkxGDAWBgNVBAMMD3d3dy5leGFtcGxlLmNvbTBZMBMGByqGSM49AgEGCCqG
SM49AwEHA0IABNr5wMgHa4A6qGDTLVTdsWgjlaLhxOjM1Uxo9Q32CRaMDRHorUTD
ppAt4brtxjbtrH6/CopT8TUbYDAA/Jpjp7GjgaIwgZ8wHQYDVR0OBBYEFMt0o2YW
WPhsb58V6ROe5CZCw/GPMB8GA1UdIwQYMBaAFMt0o2YWWPhsb58V6ROe5CZCw/GP
MA8GA1UdEwEB/wQFMAMBAf8wJwYDVR0RBCAwHoIPd3d3LmV4YW1wbGUuY29tggtl
eGFtcGxlLmNvbTAOBgNVHQ8BAf8EBAMCB4AwEwYDVR0lBAwwCgYIKwYBBQUHAwEw
CgYIKoZIzj0EAwIDSAAwRQIhAJv/KPwkxYCcMwaCItcKkMUI8lEaLQuyBPV/rDS6
E58bAiAkOd4UD3fbzJ1XOWxiTuBujwPeWlxIu7e7tw1I/Zzybw==
-----END CERTIFICATE-----`;

/** What a PEM block that can't be read calls itself. */
const failed = (label: string, reason: string) =>
  label === 'CERTIFICATE' ? t('failedCertificate', { reason }) : label === 'CERTIFICATE REQUEST' ? t('failedRequest', { reason }) : t('failedOther', { label: label.toLowerCase(), reason });

export default function CertificateDecoder() {
  const [text, setText] = useState('');
  const [items, setItems] = useState<Item[]>([]);
  const [now] = useState(() => new Date());

  const run = async (input: string | Uint8Array) => {
    let found;
    try { found = blocks(input); } catch { setItems([{ label: '', error: t('notPem') }]); return; }
    if (!found.length) { setItems([{ label: '', error: t('notPemHelp') }]); return; }
    const out: Item[] = [];
    for (const b of found) {
      if (/PRIVATE KEY/.test(b.label)) { out.push({ label: b.label, error: t('privateKey') }); continue; }
      try {
        const d = decode(b.der);
        out.push({ label: b.label, d, sha256: await fingerprint(b.der, 'SHA-256'), sha1: await fingerprint(b.der, 'SHA-1') });
      } catch (e) { out.push({ label: b.label, error: failed(b.label, (e as Error).message) }); }
    }
    setItems(out);
  };

  useEffect(() => { if (!text.trim()) { setItems([]); return; } void run(text); }, [text]);

  const onFile = async (f: File) => {
    const bytes = new Uint8Array(await f.arrayBuffer());
    const asText = new TextDecoder('latin1').decode(bytes);
    if (/-----BEGIN /.test(asText)) setText(asText);
    else { setText(''); await run(bytes); }
  };

  // In a chain, say which certificate issued which.
  const certs = items.filter((i) => i.d?.kind === 'certificate');
  const issuerOf = (d: Decoded) => {
    if (!d.issuer) return null;
    const iss = dnString(d.issuer);
    if (iss === dnString(d.subject)) return t('selfSigned');
    const idx = certs.findIndex((c) => c.d && dnString(c.d.subject) === iss);
    return idx >= 0 ? t('issuedBy', { number: idx + 1 }) : null;
  };

  return (
    <Stack>
      <div>
        <label htmlFor="cd-in">{t('input')}</label>
        <textarea id="cd-in" className="u-minh-120-wb-break-all mono" value={text} onChange={(e) => setText(e.target.value)} spellCheck={false} placeholder={t('inputHint')} />
        {!text && <SampleButton onClick={() => setText(SAMPLE)} />}
      </div>
      <Dropzone accept=".pem,.crt,.cer,.der,.csr,.req,application/x-x509-ca-cert,application/pkix-cert" multiple={false} onFiles={(f) => f[0] && onFile(f[0])}>{t('drop')}</Dropzone>

      {items.map((it, i) => (
        <Panel key={i} result className="cd-card" data-testid="cd-card">
          {it.error ? <ErrorText>{it.error}</ErrorText> : it.d && (() => {
            const d = it.d;
            const v = validity(d, now);
            const cn = d.subject.find(([k]) => k === 'CN')?.[1];
            const issued = issuerOf(d);
            return (
              <>
                <div className="cd-head">
                  <h3>{items.length > 1 && <span className="muted">{i + 1}. </span>}{cn ?? (dnString(d.subject) || t('noSubject'))}</h3>
                  <span className="cd-kind">{t(d.kind === 'request' ? 'request' : d.exts.find((e) => e.oid === '2.5.29.19')?.ca ? 'caCertificate' : 'certificate')}</span>
                  {v && <span className={`cd-status ${v.cls}`} data-testid="cd-status">{v.text}</span>}
                </div>
                <KV items={[
                  [t('subject'), dnString(d.subject) || t('empty')],
                  ...(d.issuer ? [[t('issuer'), <>{dnString(d.issuer)}{issued && <span className="muted cd-note">{issued}</span>}</>] as [string, React.ReactNode]] : []),
                  ...(d.notBefore && d.notAfter ? [[t('validFrom'), fmtDate(d.notBefore)], [t('validUntil'), fmtDate(d.notAfter)]] as [string, string][] : []),
                  ...(d.serial ? [[t('serial'), <code key="s">{d.serial}</code>]] as [string, React.ReactNode][] : []),
                  [t('publicKey'), d.key],
                  [t('signature'), d.sigAlg],
                  [t('version'), String(d.version)],
                ]} />
                {d.exts.length > 0 && (
                  <>
                    <h4>{t('extensions')}</h4>
                    <dl className="kv cd-exts">
                      {d.exts.map((e, j) => (
                        <div key={j} className="u-contents">
                          <dt>{e.name}{e.critical && <span className="cd-crit"> {t('critical')}</span>}</dt>
                          <dd>{e.lines.length > 1 ? <ul className="cd-list">{e.lines.map((l, k) => <li key={k}>{l}</li>)}</ul> : e.lines[0]}</dd>
                        </div>
                      ))}
                    </dl>
                  </>
                )}
                <h4>{t('fingerprints')}</h4>
                <dl className="kv">
                  <dt>SHA-256</dt><dd className="cd-fp"><code data-testid="cd-sha256">{it.sha256}</code><CopyButton text={it.sha256 ?? ''} /></dd>
                  <dt>SHA-1</dt><dd className="cd-fp"><code data-testid="cd-sha1">{it.sha1}</code><CopyButton text={it.sha1 ?? ''} /></dd>
                </dl>
              </>
            );
          })()}
        </Panel>
      ))}

      {!items.length && <Note>{t('about')}</Note>}
    </Stack>
  );
}
