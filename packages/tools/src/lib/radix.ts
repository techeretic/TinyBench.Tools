import { decimalSign, messages } from '../i18n';
import en from '../i18n/en/number-base-converter';

const t = messages('number-base-converter', en);

// Integer base conversion with BigInt (any size), plus two's complement.

export const DIGITS = '0123456789abcdefghijklmnopqrstuvwxyz';
const PREFIX: Record<string, number> = { '0x': 16, '0b': 2, '0o': 8 };

/** Parse an integer written in `base`. Accepts a sign, a matching 0x/0b/0o prefix, and separators: _ and spaces, and in a
 *  decimal number a point or comma between thousands. 12,5 is refused, because it isn't 125; in other bases a comma is refused too. */
export function parseInBase(input: string, base: number): bigint {
  let s = input.trim().toLowerCase().replace(/[\s_]/g, '');
  const signs = s.match(/[.,]/g) ?? [];
  if (base === 10 && signs.length) {
    const groups = /^[+-]?\d{1,3}([.,])\d{3}(?:\1\d{3})*$/.test(s) || /^[+-]?\d{1,2}(?:,\d{2})*,\d{3}$/.test(s);
    // A single sign is what this page writes 1.5 with, or it's the other one.
    if (!groups || (signs.length === 1 && signs[0] === decimalSign())) throw new Error(t('notWhole', { number: input.trim() }));
    s = s.replace(/[.,]/g, '');
  } else if (s.includes(',')) throw new Error(t('notWhole', { number: input.trim() })); // in hex, "1,5" is not 0x15
  if (!s) throw new Error(t('empty'));
  let neg = false;
  if (s[0] === '-' || s[0] === '+') { neg = s[0] === '-'; s = s.slice(1); }
  const p = s.slice(0, 2);
  // A prefix only counts when its letter isn't a digit here: in hex, 0b101 is the number 0xb101.
  if (PREFIX[p] !== undefined && (PREFIX[p] === base || DIGITS.indexOf(p[1]) >= base)) {
    if (PREFIX[p] !== base) throw new Error(t('wrongPrefix', { prefix: p, base: PREFIX[p] }));
    s = s.slice(2);
  }
  if (!s) throw new Error(t('noDigits'));
  const B = BigInt(base);
  let v = 0n;
  for (const ch of s) {
    const d = DIGITS.indexOf(ch);
    if (d < 0 || d >= base) throw new Error(t('badDigit', { digit: ch, base }));
    v = v * B + BigInt(d);
  }
  return neg ? -v : v;
}

/** Write a non-negative or negative integer in `base` (negative gets a leading minus). */
export function formatInBase(v: bigint, base: number): string {
  if (v === 0n) return '0';
  const neg = v < 0n;
  let n = neg ? -v : v;
  const B = BigInt(base);
  let out = '';
  while (n > 0n) { out = DIGITS[Number(n % B)] + out; n /= B; }
  return (neg ? '-' : '') + out;
}

export type Width = 0 | 8 | 16 | 32 | 64;

/** Range a width can hold, signed or unsigned. */
export function range(width: Exclude<Width, 0>, signed: boolean): [bigint, bigint] {
  const w = BigInt(width);
  return signed ? [-(1n << (w - 1n)), (1n << (w - 1n)) - 1n] : [0n, (1n << w) - 1n];
}

/** The unsigned bit pattern a value has at `width` (two's complement for negatives). */
export function toBits(v: bigint, width: Exclude<Width, 0>): bigint {
  return v < 0n ? (1n << BigInt(width)) + v : v;
}

/** Read a raw bit pattern at `width` as signed (two's complement). */
export function fromBits(raw: bigint, width: Exclude<Width, 0>): bigint {
  const w = BigInt(width);
  return raw >= 1n << (w - 1n) ? raw - (1n << w) : raw;
}

/** Group a digit string from the right, e.g. nibbles for binary. */
export function group(s: string, size: number, sep = ' '): string {
  const neg = s.startsWith('-');
  const d = neg ? s.slice(1) : s;
  const parts: string[] = [];
  for (let i = d.length; i > 0; i -= size) parts.unshift(d.slice(Math.max(0, i - size), i));
  return (neg ? '-' : '') + parts.join(sep);
}
