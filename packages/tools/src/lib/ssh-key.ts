// SSH key pairs with Web Crypto, written in OpenSSH's own formats.

export type KeyType = 'ed25519' | 'rsa-3072' | 'rsa-4096';

export interface SshKeyPair { type: KeyType; publicKey: string; privateKey: string; fingerprint: string; randomart: string; fileBase: string }

const enc = new TextEncoder();

class Writer {
  private parts: number[] = [];
  bytes(b: Uint8Array) { for (const x of b) this.parts.push(x); return this; }
  u32(n: number) { return this.bytes(new Uint8Array([n >>> 24, (n >>> 16) & 255, (n >>> 8) & 255, n & 255])); }
  string(s: string | Uint8Array) { const b = typeof s === 'string' ? enc.encode(s) : s; return this.u32(b.length).bytes(b); }
  /** RFC 4251 mpint: big-endian two's complement, no extra leading zeros, a 0x00 if the top bit is set. */
  mpint(b: Uint8Array) {
    let i = 0; while (i < b.length && b[i] === 0) i++;
    let v = b.subarray(i);
    if (v.length && v[0] & 0x80) { const p = new Uint8Array(v.length + 1); p.set(v, 1); v = p; }
    return this.string(v);
  }
  get length() { return this.parts.length; }
  done() { return new Uint8Array(this.parts); }
}

const b64 = (b: Uint8Array) => { let s = ''; for (const x of b) s += String.fromCharCode(x); return btoa(s); };
const b64url = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

/** Whether this browser's Web Crypto can make Ed25519 keys. */
export async function ed25519Supported(): Promise<boolean> {
  try { await crypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']); return true; } catch { return false; }
}

async function fingerprintOf(blob: Uint8Array) {
  const h = new Uint8Array(await crypto.subtle.digest('SHA-256', blob as BufferSource));
  return { text: 'SHA256:' + b64(h).replace(/=+$/, ''), hash: h }; // text-ok: how ssh-keygen starts a fingerprint
}

/**
 * The "drunken bishop" picture ssh-keygen prints, from the SHA-256 digest
 * (as OpenSSH 6.8+ does for SHA256 fingerprints).
 */
export function randomart(hash: Uint8Array, title: string): string {
  const W = 17, H = 9, sym = ' .o+=*BOX@%&#/^';
  const field = Array.from({ length: H }, () => new Array<number>(W).fill(0));
  let x = 8, y = 4;
  for (const byte of hash) {
    let b = byte;
    for (let i = 0; i < 4; i++) {
      x = Math.max(0, Math.min(W - 1, x + (b & 1 ? 1 : -1)));
      y = Math.max(0, Math.min(H - 1, y + (b & 2 ? 1 : -1)));
      if (field[y][x] < sym.length - 1) field[y][x]++;
      b >>= 2;
    }
  }
  const sx = 8, sy = 4;
  const center = (s: string) => { const pad = W - s.length; return s.length >= W ? s.slice(0, W) : '-'.repeat(Math.floor(pad / 2)) + s + '-'.repeat(pad - Math.floor(pad / 2)); };
  // A walk that ends where it started shows E, as ssh-keygen does.
  const rows = field.map((r, ry) => '|' + r.map((v, rx) => (rx === x && ry === y ? 'E' : rx === sx && ry === sy ? 'S' : sym[v])).join('') + '|');
  return [`+${center(`[${title}]`)}+`, ...rows, `+${center('[SHA256]')}+`].join('\n');
}

function privateFile(pubBlob: Uint8Array, keyPart: (w: Writer) => void, comment: string): string {
  const check = crypto.getRandomValues(new Uint32Array(1))[0];
  const priv = new Writer().u32(check).u32(check);
  keyPart(priv);
  priv.string(comment);
  for (let i = 1; priv.length % 8; i++) priv.bytes(new Uint8Array([i]));
  const body = new Writer()
    .bytes(enc.encode('openssh-key-v1\0'))
    .string('none').string('none').string(new Uint8Array(0))
    .u32(1)
    .string(pubBlob)
    .string(priv.done())
    .done();
  const lines = b64(body).match(/.{1,70}/g)!.join('\n');
  return `-----BEGIN OPENSSH PRIVATE KEY-----\n${lines}\n-----END OPENSSH PRIVATE KEY-----\n`;
}

export async function generate(type: KeyType, comment: string): Promise<SshKeyPair> {
  comment = comment.replace(/[\r\n]+/g, ' ').trim();
  if (type === 'ed25519') {
    const kp = await crypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']) as CryptoKeyPair;
    const pub = new Uint8Array(await crypto.subtle.exportKey('raw', kp.publicKey));
    const pkcs8 = new Uint8Array(await crypto.subtle.exportKey('pkcs8', kp.privateKey));
    const seed = pkcs8.subarray(pkcs8.length - 32); // PKCS#8 for Ed25519 ends with the 32-byte seed
    const blob = new Writer().string('ssh-ed25519').string(pub).done();
    const secret = new Uint8Array(64); secret.set(seed); secret.set(pub, 32);
    const privateKey = privateFile(blob, (w) => w.string('ssh-ed25519').string(pub).string(secret), comment);
    const fp = await fingerprintOf(blob);
    return { type, publicKey: `ssh-ed25519 ${b64(blob)}${comment ? ' ' + comment : ''}\n`, privateKey, fingerprint: fp.text, randomart: randomart(fp.hash, 'ED25519 256'), fileBase: 'id_ed25519' };
  }
  const bits = type === 'rsa-4096' ? 4096 : 3072;
  const kp = await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: bits, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']) as CryptoKeyPair;
  const j = await crypto.subtle.exportKey('jwk', kp.privateKey);
  const [n, e, d, p, q, qi] = [j.n, j.e, j.d, j.p, j.q, j.qi].map((v) => b64url(v!));
  const blob = new Writer().string('ssh-rsa').mpint(e).mpint(n).done();
  const privateKey = privateFile(blob, (w) => w.string('ssh-rsa').mpint(n).mpint(e).mpint(d).mpint(qi).mpint(p).mpint(q), comment);
  const fp = await fingerprintOf(blob);
  return { type, publicKey: `ssh-rsa ${b64(blob)}${comment ? ' ' + comment : ''}\n`, privateKey, fingerprint: fp.text, randomart: randomart(fp.hash, `RSA ${bits}`), fileBase: 'id_rsa' };
}
