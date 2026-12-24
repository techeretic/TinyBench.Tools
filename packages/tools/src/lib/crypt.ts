// Password-based encryption: PBKDF2-SHA-256 (600k rounds) → AES-256-GCM, all via Web Crypto.
// Format: "PAE1" | kind (0 text, 1 file) | salt[16] | iv[12] | ciphertext+tag
// The 5-byte header is authenticated as additional data, so it can't be altered unnoticed.

import { messages } from '../i18n';
import en from '../i18n/en/encrypt-decrypt';

const t = messages('encrypt-decrypt', en);

const MAGIC = [0x50, 0x41, 0x45, 0x31];
const ITER = 600_000;
export type Kind = 0 | 1;

async function deriveKey(password: string, salt: Uint8Array) {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', salt: salt as BufferSource, iterations: ITER, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

export async function encrypt(data: Uint8Array, password: string, kind: Kind): Promise<Uint8Array> {
  const header = new Uint8Array([...MAGIC, kind]);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveKey(password, salt);
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: header }, key, data as BufferSource));
  const out = new Uint8Array(5 + 16 + 12 + ct.length);
  out.set(header); out.set(salt, 5); out.set(iv, 21); out.set(ct, 33);
  return out;
}

export function kindOf(blob: Uint8Array): Kind | null {
  if (blob.length < 33 + 16 || MAGIC.some((b, i) => blob[i] !== b)) return null;
  return blob[4] === 1 ? 1 : 0;
}

export async function decrypt(blob: Uint8Array, password: string): Promise<{ kind: Kind; data: Uint8Array }> {
  const kind = kindOf(blob);
  if (kind === null) throw new Error(t('notOurs'));
  const key = await deriveKey(password, blob.subarray(5, 21));
  try {
    const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: blob.subarray(21, 33) as BufferSource, additionalData: blob.subarray(0, 5) as BufferSource }, key, blob.subarray(33) as BufferSource);
    return { kind, data: new Uint8Array(pt) };
  } catch {
    throw new Error(t('wrong'));
  }
}

/** File payload = [name length (2 bytes)] [UTF-8 name] [bytes], so decrypting restores the filename. */
export function packFile(name: string, bytes: Uint8Array) {
  const n = new TextEncoder().encode(name).subarray(0, 1000);
  const out = new Uint8Array(2 + n.length + bytes.length);
  out[0] = n.length >> 8; out[1] = n.length & 255;
  out.set(n, 2); out.set(bytes, 2 + n.length);
  return out;
}
export function unpackFile(data: Uint8Array) {
  const len = (data[0] << 8) | data[1];
  return { name: new TextDecoder().decode(data.subarray(2, 2 + len)) || t('unnamed'), bytes: data.subarray(2 + len) };
}

export const toB64 = (u: Uint8Array) => {
  let s = '';
  for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000));
  return btoa(s);
};
export const fromB64 = (s: string) => {
  const bin = atob(s.replace(/\s+/g, '').replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
};
