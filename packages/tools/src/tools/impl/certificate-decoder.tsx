import { useEffect, useState } from 'react';
import { CopyButton, Dropzone, ErrorText, KV, Note, Panel, Stack } from '../../components/ds';
import { blocks, decode, dnString, fingerprint, type Decoded } from '../../lib/x509';

interface Item { d?: Decoded; error?: string; label: string; sha256?: string; sha1?: string }

const fmtDate = (d: Date) => d.toISOString().replace('T', ' ').replace(/\.\d+Z$/, ' UTC');

function validity(d: Decoded, now: Date) {
  if (!d.notBefore || !d.notAfter) return null;
  const day = 86400000;
  if (now < d.notBefore) return { cls: 'warn', text: `Not valid yet: starts in ${Math.ceil((+d.notBefore - +now) / day)} days` };
  if (now > d.notAfter) return { cls: 'bad', text: `Expired ${Math.floor((+now - +d.notAfter) / day)} days ago` };
  const left = Math.floor((+d.notAfter - +now) / day);
  return { cls: left < 30 ? 'warn' : 'ok', text: `Valid: ${left} days left` };
}

const SAMPLE_HINT = 'Paste a certificate (-----BEGIN CERTIFICATE-----), a whole chain, or a certificate request (CSR).';

export default function CertificateDecoder() {
  const [text, setText] = useState('');
  const [items, setItems] = useState<Item[]>([]);
  const [now] = useState(() => new Date());

  const run = async (input: string | Uint8Array) => {
    let found;
    try { found = blocks(input); } catch { setItems([{ label: '', error: 'This doesn’t look like PEM or base64.' }]); return; }
    if (!found.length) { setItems([{ label: '', error: 'This doesn’t look like PEM or base64. Paste text that starts with -----BEGIN CERTIFICATE-----, or drop the file.' }]); return; }
    const out: Item[] = [];
    for (const b of found) {
      if (/PRIVATE KEY/.test(b.label)) { out.push({ label: b.label, error: 'This is a private key, not a certificate. It was not decoded. Keep it secret: don’t paste it into websites you don’t trust.' }); continue; }
      try {
        const d = decode(b.der);
        out.push({ label: b.label, d, sha256: await fingerprint(b.der, 'SHA-256'), sha1: await fingerprint(b.der, 'SHA-1') });
      } catch (e) { out.push({ label: b.label, error: `Could not decode this ${b.label.toLowerCase()}: ${(e as Error).message}` }); }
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
    if (iss === dnString(d.subject)) return 'Self-signed (subject and issuer are the same)';
    const idx = certs.findIndex((c) => c.d && dnString(c.d.subject) === iss);
    return idx >= 0 ? `Issued by certificate ${idx + 1} below` : null;
  };

  return (
    <Stack>
      <div>
        <label htmlFor="cd-in">Certificate, chain or request</label>
        <textarea id="cd-in" className="u-minh-120-wb-break-all mono" value={text} onChange={(e) => setText(e.target.value)} spellCheck={false} placeholder={SAMPLE_HINT} />
      </div>
      <Dropzone accept=".pem,.crt,.cer,.der,.csr,.req,application/x-x509-ca-cert,application/pkix-cert" multiple={false} onFiles={(f) => f[0] && onFile(f[0])}>Or drop a .pem, .crt, .cer, .der or .csr file</Dropzone>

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
                  <h3>{items.length > 1 && <span className="muted">{i + 1}. </span>}{cn ?? (dnString(d.subject) || '(no subject)')}</h3>
                  <span className="cd-kind">{d.kind === 'request' ? 'Certificate request' : d.exts.find((e) => e.oid === '2.5.29.19')?.lines[0] === 'Certificate authority: yes' ? 'CA certificate' : 'Certificate'}</span>
                  {v && <span className={`cd-status ${v.cls}`} data-testid="cd-status">{v.text}</span>}
                </div>
                <KV items={[
                  ['Subject', dnString(d.subject) || '(empty)'],
                  ...(d.issuer ? [['Issuer', <>{dnString(d.issuer)}{issued && <span className="muted cd-note">{issued}</span>}</>] as [string, React.ReactNode]] : []),
                  ...(d.notBefore && d.notAfter ? [['Valid from', fmtDate(d.notBefore)], ['Valid until', fmtDate(d.notAfter)]] as [string, string][] : []),
                  ...(d.serial ? [['Serial number', <code key="s">{d.serial}</code>]] as [string, React.ReactNode][] : []),
                  ['Public key', d.key],
                  ['Signature', d.sigAlg],
                  ['Version', String(d.version)],
                ]} />
                {d.exts.length > 0 && (
                  <>
                    <h4>Extensions</h4>
                    <dl className="kv cd-exts">
                      {d.exts.map((e, j) => (
                        <div key={j} className="u-contents">
                          <dt>{e.name}{e.critical && <span className="cd-crit"> critical</span>}</dt>
                          <dd>{e.lines.length > 1 ? <ul className="cd-list">{e.lines.map((l, k) => <li key={k}>{l}</li>)}</ul> : e.lines[0]}</dd>
                        </div>
                      ))}
                    </dl>
                  </>
                )}
                <h4>Fingerprints</h4>
                <dl className="kv">
                  <dt>SHA-256</dt><dd className="cd-fp"><code data-testid="cd-sha256">{it.sha256}</code><CopyButton text={it.sha256 ?? ''} /></dd>
                  <dt>SHA-1</dt><dd className="cd-fp"><code data-testid="cd-sha1">{it.sha1}</code><CopyButton text={it.sha1 ?? ''} /></dd>
                </dl>
              </>
            );
          })()}
        </Panel>
      ))}

      {!items.length && <Note>Decoding happens in your browser; nothing is sent anywhere. This tool shows what a certificate says. It does not check signatures or whether the certificate is trusted or revoked.</Note>}
    </Stack>
  );
}
