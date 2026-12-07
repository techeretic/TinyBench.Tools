// A small DER reader and X.509 certificate / CSR decoder. Decodes only; never verifies signatures.

export interface Node { tag: number; cls: number; constructed: boolean; start: number; end: number; hdr: number; bytes: Uint8Array }

/** Read one TLV at `pos`. */
function readNode(b: Uint8Array, pos: number): Node {
  if (pos + 2 > b.length) throw new Error('Unexpected end of data.');
  const id = b[pos];
  const cls = id >> 6, constructed = !!(id & 0x20);
  let tag = id & 0x1f, p = pos + 1;
  if (tag === 0x1f) { tag = 0; do { tag = tag * 128 + (b[p] & 0x7f); } while (b[p++] & 0x80); }
  let len = b[p++];
  if (len === 0x80) throw new Error('Indefinite lengths aren’t allowed in DER.');
  if (len & 0x80) {
    const n = len & 0x7f;
    if (n > 4) throw new Error('Length too large.');
    len = 0;
    for (let i = 0; i < n; i++) len = len * 256 + b[p++];
  }
  if (p + len > b.length) throw new Error('Length runs past the end of the data.');
  return { tag, cls, constructed, start: p, end: p + len, hdr: pos, bytes: b };
}

export const value = (n: Node) => n.bytes.subarray(n.start, n.end);
export const raw = (n: Node) => n.bytes.subarray(n.hdr, n.end);

/** Children of a constructed node (or of an OCTET STRING / BIT STRING that wraps DER). */
export function kids(n: Node, skip = 0): Node[] {
  const out: Node[] = [];
  for (let p = n.start + skip; p < n.end;) { const k = readNode(n.bytes, p); out.push(k); p = k.end; }
  return out;
}

export function root(b: Uint8Array): Node {
  const n = readNode(b, 0);
  if (n.end !== b.length) throw new Error('Extra data after the certificate.');
  return n;
}

export function oid(n: Node): string {
  const v = value(n);
  const parts: number[] = [];
  let acc = 0;
  for (let i = 0; i < v.length; i++) {
    acc = acc * 128 + (v[i] & 0x7f);
    if (!(v[i] & 0x80)) {
      if (!parts.length) parts.push(acc < 80 ? Math.floor(acc / 40) : 2, acc < 80 ? acc % 40 : acc - 80);
      else parts.push(acc);
      acc = 0;
    }
  }
  return parts.join('.');
}

const hexOf = (v: Uint8Array, sep = ':') => [...v].map((x) => x.toString(16).padStart(2, '0').toUpperCase()).join(sep);

export function bigHex(n: Node): string {
  let v = value(n);
  while (v.length > 1 && v[0] === 0) v = v.subarray(1);
  return hexOf(v);
}

function str(n: Node): string {
  const v = value(n);
  switch (n.tag) {
    case 0x0c: return new TextDecoder().decode(v); // UTF8String
    case 0x1e: { let s = ''; for (let i = 0; i + 1 < v.length; i += 2) s += String.fromCharCode((v[i] << 8) | v[i + 1]); return s; } // BMPString
    case 0x1c: { let s = ''; for (let i = 0; i + 3 < v.length; i += 4) s += String.fromCodePoint((v[i] << 24) | (v[i + 1] << 16) | (v[i + 2] << 8) | v[i + 3]); return s; }
    default: return new TextDecoder('latin1').decode(v); // Printable, IA5, T61, Visible, Numeric
  }
}

function time(n: Node): Date {
  const s = new TextDecoder().decode(value(n));
  const m = n.tag === 0x17 ? /^(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})?Z$/.exec(s) : /^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})?(?:\.\d+)?Z$/.exec(s);
  if (!m) throw new Error(`Unreadable time “${s}”.`);
  let y = Number(m[1]);
  if (n.tag === 0x17) y += y < 50 ? 2000 : 1900; // RFC 5280: UTCTime YY < 50 is 20YY
  return new Date(Date.UTC(y, Number(m[2]) - 1, Number(m[3]), Number(m[4]), Number(m[5]), Number(m[6] ?? 0)));
}

export const OIDS: Record<string, string> = {
  '2.5.4.3': 'CN', '2.5.4.6': 'C', '2.5.4.7': 'L', '2.5.4.8': 'ST', '2.5.4.9': 'street', '2.5.4.10': 'O', '2.5.4.11': 'OU', '2.5.4.5': 'serialNumber',
  '2.5.4.4': 'SN', '2.5.4.42': 'GN', '2.5.4.12': 'title', '2.5.4.15': 'businessCategory', '2.5.4.17': 'postalCode', '0.9.2342.19200300.100.1.25': 'DC',
  '0.9.2342.19200300.100.1.1': 'UID', '1.2.840.113549.1.9.1': 'emailAddress', '1.3.6.1.4.1.311.60.2.1.3': 'jurisdictionC',
  '1.2.840.113549.1.1.1': 'RSA', '1.2.840.10045.2.1': 'EC', '1.3.101.112': 'Ed25519', '1.3.101.113': 'Ed448', '1.2.840.10040.4.1': 'DSA', '1.2.840.113549.1.1.10': 'RSA-PSS',
  '1.2.840.113549.1.1.5': 'SHA-1 with RSA', '1.2.840.113549.1.1.11': 'SHA-256 with RSA', '1.2.840.113549.1.1.12': 'SHA-384 with RSA', '1.2.840.113549.1.1.13': 'SHA-512 with RSA', '1.2.840.113549.1.1.4': 'MD5 with RSA',
  '1.2.840.10045.4.1': 'ECDSA with SHA-1', '1.2.840.10045.4.3.2': 'ECDSA with SHA-256', '1.2.840.10045.4.3.3': 'ECDSA with SHA-384', '1.2.840.10045.4.3.4': 'ECDSA with SHA-512',
  '1.2.840.10045.3.1.7': 'P-256', '1.3.132.0.34': 'P-384', '1.3.132.0.35': 'P-521', '1.3.132.0.10': 'secp256k1',
  '2.5.29.17': 'Subject alternative names', '2.5.29.15': 'Key usage', '2.5.29.37': 'Extended key usage', '2.5.29.19': 'Basic constraints', '2.5.29.14': 'Subject key identifier',
  '2.5.29.35': 'Authority key identifier', '1.3.6.1.5.5.7.1.1': 'Authority information access', '2.5.29.31': 'CRL distribution points', '2.5.29.32': 'Certificate policies',
  '1.3.6.1.4.1.11129.2.4.2': 'Certificate transparency timestamps', '2.5.29.18': 'Issuer alternative names', '2.5.29.30': 'Name constraints', '1.3.6.1.5.5.7.1.24': 'TLS feature (OCSP must-staple)',
  '1.3.6.1.5.5.7.3.1': 'TLS server', '1.3.6.1.5.5.7.3.2': 'TLS client', '1.3.6.1.5.5.7.3.3': 'Code signing', '1.3.6.1.5.5.7.3.4': 'Email protection', '1.3.6.1.5.5.7.3.8': 'Time stamping', '1.3.6.1.5.5.7.3.9': 'OCSP signing',
  '2.5.29.37.0': 'Any', '1.3.6.1.5.5.7.48.1': 'OCSP', '1.3.6.1.5.5.7.48.2': 'CA issuers', '2.23.140.1.2.1': 'Domain validated', '2.23.140.1.2.2': 'Organization validated', '2.23.140.1.1': 'Extended validation', '2.5.29.32.0': 'Any policy',
};
const name = (o: string) => OIDS[o] ?? o;

export type Dn = [string, string][];
function dn(n: Node): Dn {
  return kids(n).flatMap((set) => kids(set).map((atv) => { const [t, v] = kids(atv); return [name(oid(t)), str(v)] as [string, string]; }));
}
export const dnString = (d: Dn) => d.map(([k, v]) => `${k}=${v}`).join(', ');

export interface Ext { oid: string; name: string; critical: boolean; lines: string[] }
export interface Decoded {
  kind: 'certificate' | 'request';
  version: number;
  serial?: string;
  subject: Dn;
  issuer?: Dn;
  notBefore?: Date;
  notAfter?: Date;
  key: string;
  sigAlg: string;
  exts: Ext[];
  der: Uint8Array;
}

function ipString(v: Uint8Array): string {
  if (v.length === 4) return [...v].join('.');
  if (v.length === 16) {
    const g = [...Array(8)].map((_, i) => ((v[i * 2] << 8) | v[i * 2 + 1]).toString(16));
    // Compress the longest run of zero groups, as people write IPv6.
    let best = -1, bestLen = 1;
    for (let i = 0; i < 8;) { if (g[i] !== '0') { i++; continue; } let j = i; while (j < 8 && g[j] === '0') j++; if (j - i > bestLen) { best = i; bestLen = j - i; } i = j; }
    return best < 0 ? g.join(':') : `${g.slice(0, best).join(':')}::${g.slice(best + bestLen).join(':')}`;
  }
  return hexOf(v);
}

function generalName(n: Node): string {
  const v = value(n);
  switch (n.tag) {
    case 1: return `Email: ${new TextDecoder().decode(v)}`;
    case 2: return `DNS: ${new TextDecoder().decode(v)}`;
    case 6: return `URI: ${new TextDecoder().decode(v)}`;
    case 7: return `IP: ${ipString(v)}`;
    case 4: return `Directory: ${dnString(dn(kids(n)[0]))}`;
    case 8: return `Registered ID: ${oid({ ...n })}`;
    default: return `Other name (tag ${n.tag})`;
  }
}

const KU = ['Digital signature', 'Non-repudiation', 'Key encipherment', 'Data encipherment', 'Key agreement', 'Certificate signing', 'CRL signing', 'Encipher only', 'Decipher only'];

function extension(o: string, inner: Node): string[] {
  switch (o) {
    case '2.5.29.17': case '2.5.29.18': return kids(inner).map(generalName);
    case '2.5.29.15': {
      const v = value(inner); // BIT STRING: first byte is the unused-bit count
      const bits: string[] = [];
      for (let i = 0; i < KU.length; i++) { const byte = v[1 + (i >> 3)] ?? 0; if (byte & (0x80 >> (i & 7))) bits.push(KU[i]); }
      return bits;
    }
    case '2.5.29.37': return kids(inner).map((k) => name(oid(k)));
    case '2.5.29.19': {
      const ks = kids(inner);
      const ca = ks[0]?.tag === 1 && value(ks[0])[0] !== 0;
      const path = ks.find((k) => k.tag === 2);
      return [ca ? 'Certificate authority: yes' : 'Certificate authority: no', ...(path ? [`Path length limit: ${parseInt(bigHex(path).replace(/:/g, ''), 16)}`] : [])];
    }
    case '2.5.29.14': return [hexOf(value(inner))];
    case '2.5.29.35': return kids(inner).filter((k) => k.cls === 2 && k.tag === 0).map((k) => `Key ID: ${hexOf(value(k))}`);
    case '1.3.6.1.5.5.7.1.1': return kids(inner).map((ad) => { const [m, loc] = kids(ad); return `${name(oid(m))}: ${generalName(loc).replace(/^URI: /, '')}`; });
    case '2.5.29.31': return kids(inner).flatMap((dp) => kids(dp).filter((k) => k.cls === 2 && k.tag === 0).flatMap((dpn) => kids(dpn).filter((f) => f.tag === 0).flatMap((full) => kids(full).map(generalName))));
    case '2.5.29.32': return kids(inner).map((pi) => name(oid(kids(pi)[0])));
    case '1.3.6.1.4.1.11129.2.4.2': { const v = value(inner); const n = v.length > 2 ? Math.max(0, countScts(v.subarray(2))) : 0; return [`${n} signed timestamp${n === 1 ? '' : 's'}`]; }
    default: return [`${value(inner).length} bytes`];
  }
}
function countScts(v: Uint8Array) { let n = 0; for (let p = 0; p + 2 <= v.length; n++) p += 2 + ((v[p] << 8) | v[p + 1]); return n; }

function extensions(list: Node): Ext[] {
  return kids(list).map((e) => {
    const ks = kids(e);
    const o = oid(ks[0]);
    const critical = ks.length === 3 && ks[1].tag === 1 && value(ks[1])[0] !== 0;
    const octet = ks[ks.length - 1];
    let lines: string[];
    try { lines = extension(o, readNode(octet.bytes, octet.start)); } catch { lines = ['(could not be decoded)']; }
    return { oid: o, name: name(o), critical, lines };
  });
}

function keyInfo(spki: Node): string {
  const [alg, bits] = kids(spki);
  const [algOid, params] = kids(alg);
  const a = name(oid(algOid));
  if (a === 'RSA' || a === 'RSA-PSS') {
    const [mod, exp] = kids(readNode(bits.bytes, bits.start + 1)); // skip unused-bits byte
    let m = value(mod); while (m.length && m[0] === 0) m = m.subarray(1);
    const size = (m.length - 1) * 8 + (32 - Math.clz32(m[0]));
    return `${a} ${size}-bit (exponent ${parseInt(bigHex(exp).replace(/:/g, ''), 16)})`;
  }
  if (a === 'EC') return `EC ${params?.tag === 6 ? name(oid(params)) : 'custom curve'}`;
  return a;
}

/** Decode one DER certificate or certification request. */
export function decode(der: Uint8Array): Decoded {
  const top = kids(root(der));
  if (top.length !== 3) throw new Error('Not a certificate or certificate request.');
  const info = kids(top[0]);
  const sigAlg = name(oid(kids(top[1])[0]));
  // A certificate's TBS has the serial (INTEGER) and validity; a request's info starts with version, subject, key.
  const isCert = info.length >= 6 && (info[0].cls === 2 || info[0].tag === 2);
  if (isCert) {
    let i = 0;
    const version = info[0].cls === 2 && info[0].tag === 0 ? Number(value(kids(info[i++])[0])[0]) + 1 : 1;
    const serial = bigHex(info[i++]);
    i++; // inner signature algorithm
    const issuer = dn(info[i++]);
    const [nb, na] = kids(info[i++]);
    const subject = dn(info[i++]);
    const key = keyInfo(info[i++]);
    const extNode = info.slice(i).find((k) => k.cls === 2 && k.tag === 3);
    return { kind: 'certificate', version, serial, issuer, subject, notBefore: time(nb), notAfter: time(na), key, sigAlg, exts: extNode ? extensions(kids(extNode)[0]) : [], der };
  }
  const [ver, subj, spki, attrs] = info;
  let exts: Ext[] = [];
  if (attrs && attrs.cls === 2) {
    for (const attr of kids(attrs)) {
      const [t, set] = kids(attr);
      if (oid(t) === '1.2.840.113549.1.9.14') exts = extensions(kids(set)[0]);
    }
  }
  return { kind: 'request', version: Number(value(ver)[0]) + 1, subject: dn(subj), key: keyInfo(spki), sigAlg, exts, der };
}

export interface Block { label: string; der: Uint8Array }

/** Find PEM blocks; fall back to bare base64 or raw DER bytes. */
export function blocks(input: string | Uint8Array): Block[] {
  if (input instanceof Uint8Array) {
    const text = new TextDecoder('latin1').decode(input);
    return /-----BEGIN /.test(text) ? blocks(text) : [{ label: 'CERTIFICATE', der: input }];
  }
  const out: Block[] = [];
  for (const m of input.matchAll(/-----BEGIN ([A-Z0-9 ]+)-----([\s\S]*?)-----END \1-----/g)) out.push({ label: m[1], der: b64(m[2]) });
  if (!out.length && input.trim()) {
    const s = input.replace(/\s+/g, '');
    if (/^[A-Za-z0-9+/=_-]+$/.test(s)) out.push({ label: 'CERTIFICATE', der: b64(s) });
  }
  return out;
}

function b64(s: string): Uint8Array {
  const clean = s.replace(/^[A-Za-z-]+:.*$/gm, '').replace(/\s+/g, '').replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(clean);
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}

export async function fingerprint(der: Uint8Array, alg: 'SHA-1' | 'SHA-256'): Promise<string> {
  return hexOf(new Uint8Array(await crypto.subtle.digest(alg, der as BufferSource)));
}
