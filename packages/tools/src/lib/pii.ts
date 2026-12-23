// Find Personal Info (TOOL-120): finds personal data in text. Strict patterns, with checksums
// where the format has one (card numbers, IBANs, routing numbers, Aadhaar), find emails,
// phones, card and bank numbers, ID numbers, IP addresses, keys and passwords, addresses and
// dates of birth. A small named-entity model (run through ModelSession by the tool) finds names,
// places and organizations; this file turns its per-token answers into spans and merges
// everything. No browser APIs: unit-tested.

export type Kind = 'name' | 'email' | 'phone' | 'address' | 'place' | 'organization' | 'card' | 'bank' | 'id' | 'ip' | 'secret' | 'birth';

export const KINDS: { kind: Kind; label: string; on: boolean }[] = [
  { kind: 'name', label: 'Names', on: true },
  { kind: 'email', label: 'Emails', on: true },
  { kind: 'phone', label: 'Phone numbers', on: true },
  { kind: 'address', label: 'Addresses', on: true },
  { kind: 'place', label: 'Places', on: true },
  { kind: 'organization', label: 'Organizations', on: false },
  { kind: 'card', label: 'Card numbers', on: true },
  { kind: 'bank', label: 'Bank accounts', on: true },
  { kind: 'id', label: 'ID numbers', on: true },
  { kind: 'ip', label: 'IP addresses', on: true },
  { kind: 'secret', label: 'Keys and passwords', on: true },
  { kind: 'birth', label: 'Dates of birth', on: true },
];
export const LABEL: Record<Kind, string> = {
  name: 'NAME', email: 'EMAIL', phone: 'PHONE', address: 'ADDRESS', place: 'PLACE', organization: 'ORGANIZATION',
  card: 'CARD', bank: 'BANK ACCOUNT', id: 'ID NUMBER', ip: 'IP ADDRESS', secret: 'SECRET', birth: 'DATE OF BIRTH',
};

export interface Finding {
  start: number;
  end: number;
  kind: Kind;
  /** 'pattern' (a strict format) or 'model' (the named-entity model). */
  by: 'pattern' | 'model';
  /** What it is, more exactly, e.g. "Card number (passes the checksum)". */
  note: string;
}

// ---- Checksums ----------------------------------------------------------------------------

const digitsOf = (s: string) => s.replace(/\D/g, '');

/** Luhn (card numbers, Canadian SINs). */
export function luhn(num: string): boolean {
  const d = digitsOf(num);
  let sum = 0;
  for (let i = 0; i < d.length; i++) {
    let v = +d[d.length - 1 - i];
    if (i % 2) { v *= 2; if (v > 9) v -= 9; }
    sum += v;
  }
  return d.length > 1 && sum % 10 === 0;
}

/** IBAN: move the first four characters to the end, letters to numbers, mod 97 must be 1. */
export function ibanValid(s: string): boolean {
  const v = s.replace(/\s/g, '').toUpperCase();
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(v)) return false;
  const r = v.slice(4) + v.slice(0, 4);
  let m = 0;
  for (const ch of r) {
    const n = /\d/.test(ch) ? ch : String(ch.charCodeAt(0) - 55);
    for (const c of n) m = (m * 10 + +c) % 97;
  }
  return m === 1;
}

/** US bank routing (ABA) number checksum: 3·(d1+d4+d7) + 7·(d2+d5+d8) + (d3+d6+d9) ≡ 0 mod 10. */
export function abaValid(s: string): boolean {
  const d = digitsOf(s);
  if (d.length !== 9) return false;
  const n = [...d].map(Number);
  return (3 * (n[0] + n[3] + n[6]) + 7 * (n[1] + n[4] + n[7]) + (n[2] + n[5] + n[8])) % 10 === 0;
}

const VD = [[0, 1, 2, 3, 4, 5, 6, 7, 8, 9], [1, 2, 3, 4, 0, 6, 7, 8, 9, 5], [2, 3, 4, 0, 1, 7, 8, 9, 5, 6], [3, 4, 0, 1, 2, 8, 9, 5, 6, 7], [4, 0, 1, 2, 3, 9, 5, 6, 7, 8], [5, 9, 8, 7, 6, 0, 4, 3, 2, 1], [6, 5, 9, 8, 7, 1, 0, 4, 3, 2], [7, 6, 5, 9, 8, 2, 1, 0, 4, 3], [8, 7, 6, 5, 9, 3, 2, 1, 0, 4], [9, 8, 7, 6, 5, 4, 3, 2, 1, 0]];
const VP = [[0, 1, 2, 3, 4, 5, 6, 7, 8, 9], [1, 5, 7, 6, 2, 8, 3, 0, 9, 4], [5, 8, 0, 3, 7, 9, 6, 1, 4, 2], [8, 9, 1, 6, 0, 4, 3, 5, 2, 7], [9, 4, 5, 3, 1, 2, 6, 8, 7, 0], [4, 2, 8, 6, 5, 7, 3, 9, 0, 1], [2, 7, 9, 3, 8, 0, 6, 4, 1, 5], [7, 0, 4, 6, 9, 1, 3, 2, 5, 8]];
/** Verhoeff checksum (India's 12-digit Aadhaar numbers). */
export function verhoeff(s: string): boolean {
  const d = digitsOf(s);
  let c = 0;
  for (let i = 0; i < d.length; i++) c = VD[c][VP[i % 8][+d[d.length - 1 - i]]];
  return d.length > 1 && c === 0;
}

// ---- Patterns -----------------------------------------------------------------------------

type Rule = {
  kind: Kind; re: RegExp; note: string; check?: (m: RegExpExecArray) => boolean; group?: number;
  /** For names and passwords: `re` matches what comes before, and this reads the name or password itself. */
  read?: (text: string, at: number) => [number, number] | null;
};

const near = (text: string, at: number, words: RegExp, before = 40) => words.test(text.slice(Math.max(0, at - before), at));

/** Words that make "Word:" a form field or header rather than someone speaking. */
const FIELD_WORDS = /(?<![\p{L}\p{M}])(?:subject|from|to|cc|bcc|date|time|phone|mobile|tel|fax|email|e-mail|address|name|patient|dob|ssn|note|notes|re|fwd|total|subtotal|invoice|host|port|token|user|username|password|account|card|amount|reference|ref|id|title|status|summary|description|location|city|country|state|zip|postcode|company|organization|department|role|position|website|url|question|answer|step|warning|error|info|example)(?![\p{L}\p{M}])|^[qa]$/iu;

/** Words a greeting or a label can have instead of a name: "Dear customer", "Hi all". */
const GENERIC = /^(?:customers?|clients?|patients?|sirs?|madam|team|all|everyone|everybody|there|folks|friends?|colleagues?|guests?|members?|users?|hiring|manager|support|service|sales|valued|applicants?|candidates?|subscribers?|parents?|neighbou?rs?|or|and|both|again)$/i;

const TITLE = '(?:Mr|Mrs|Ms|Mx|Miss|Dr|Prof|Professor|Sir|Madam|Herr|Frau|Sr|Sra|Mme)';
/** Small words inside a surname: "van Beethoven", "de la Cruz". */
const PARTICLE = 'van|von|der|den|de|del|della|di|da|dos|das|du|la|le|el|al|bin|bint|ibn|ben|ter|ten|zu|y|e';
const PARTICLES = new RegExp(`^(?:${PARTICLE})$`);
/** One capitalized word of a name, or initials: "O'Brien", "McDonald", "Jean-Luc", "J.R." */
const CAP = "(?:\\p{Lu}\\.(?:[ -]?\\p{Lu}\\.)*|\\p{Lu}[\\p{L}\\p{M}]*(?:['’‘-][\\p{L}\\p{M}]+)*)";
const SPACE = '[ \\t\\u00a0]';

const NAME_WORD = /(["“‘'(]?)(\p{L}[\p{L}\p{M}]*(?:['’‘.-][\p{L}\p{M}]+)*)(\.?)["”’')]?/uy;
const upper = (w: string) => /^\p{Lu}/u.test(w);
/** Words followed by ":", "=", a number or an email address: the next field on the same line. */
const FIELD_NEXT = /^(?:[\p{L}\p{M}/-]+[ \t]+){0,3}[\p{L}\p{M}/-]*\.?[ \t]*(?:[:#=(+\d]|\S+@)/u;

/**
 * Reads the whole name that starts at `at`, or null if there isn't one. Taking too much is better
 * here than leaving part of a name behind. Normally each word must be capitalized, with small
 * words ("van", "de", "and") only between capitalized ones. After a label (`label`), the first
 * four words can be in any case ("name: emily tanaka"), and "Smith, John" is one name.
 * `stop` ends the name before a word.
 */
function readName(text: string, at: number, label = false, stop?: (w: string) => boolean): [number, number] | null {
  let start = -1, end = -1, pos = at;
  const words: string[] = [];
  // Small words that only count if a capitalized word follows.
  let small = 0;
  while (words.length < 9) {
    NAME_WORD.lastIndex = pos;
    const m = NAME_WORD.exec(text);
    if (!m) break;
    const w = m[2], after = pos + m[0].length;
    if (/[@_]/.test(text[after] ?? '')) break;
    if (w.length > 1 && FIELD_WORDS.test(w) && FIELD_NEXT.test(text.slice(pos, pos + 120))) break;
    // "A" and "I" are initials before a full stop or another capitalized word.
    if (stop?.(w) && !(w.length === 1 && (m[3] || /^[ \t\u00a0]+\p{Lu}/u.test(text.slice(after, after + 9))))) break;
    if (upper(w) || (label && words.length < 4)) {
      if (start < 0) start = pos + m[1].length;
      words.push(w);
      small = 0;
      // A full stop ends the sentence, unless it belongs to an initial or a short form ("J.", "St.").
      const stops = m[3] && !/^(?:\p{L}{1,2}|\p{L}(?:[.-]\p{L})+)$/u.test(w);
      end = m[1] ? after : pos + w.length + (m[3] && !stops ? 1 : 0);
      // A number stuck to the name ("Smith2", a footnote mark) goes with it.
      const digits = /^\d+/.exec(text.slice(after, after + 12));
      if (digits) end = after + digits[0].length;
      if (stops || digits) break;
    } else if (words.length && small < 3 && (PARTICLES.test(w) || w === 'and')) small++;
    else break;
    // A name goes on to the next line only if this line is long enough to have been wrapped.
    const wrapped = after - text.lastIndexOf('\n', after - 1) > 40;
    const gap = wrapped ? /[ \t\u00a0]+(?:&[ \t\u00a0]+)?(?:\r?\n[ \t\u00a0]*)?|\r?\n[ \t\u00a0]*/y : /[ \t\u00a0]+(?:&[ \t\u00a0]+)?/y;
    gap.lastIndex = after;
    const g = gap.exec(text);
    if (!g) break;
    pos = after + g[0].length;
  }
  if (!words.length || words.every((w) => GENERIC.test(w))) return null;
  if (label && words.length <= 2) {
    const comma = /,[ \t\u00a0]+/y;
    comma.lastIndex = end;
    const c = comma.exec(text);
    const rest = c && readName(text, end + c[0].length, false, stop);
    if (rest) end = rest[1];
  }
  return [start, end];
}

const CLOSING: Record<string, string> = { '"': '"', "'": "'", '“': '”', '‘': '’' };
/**
 * Reads the key or password that starts at `at`, or null if there isn't one. In quotes, it is all
 * that is in them. A passphrase goes on to the end of its sentence or line, and so does a password
 * that starts with plain words ("password: correct horse battery staple"): taking too much is
 * better here than leaving part of it behind.
 */
function readSecret(text: string, at: number, type: 'key' | 'password' | 'phrase'): [number, number] | null {
  const close = CLOSING[text[at]];
  if (close) {
    const line = text.slice(at + 1).split('\n', 1)[0];
    let end = line.indexOf(close);
    while (end > 0 && line[end - 1] === '\\') end = line.indexOf(close, end + 1); // \" inside it
    if (end >= 0) return end ? [at + 1, at + 1 + end] : null;
    at++;
  }
  const rest = text.slice(at).split('\n', 1)[0];
  let end = (type === 'key' ? /^[^\s"',;]*/ : /^[^\s"]*/).exec(rest)![0].length;
  if (type === 'phrase' || (type === 'password' && /^\p{L}+$/u.test(rest.slice(0, end)))) {
    const stop = rest.search(/[.;!?]\s/);
    end = stop < 0 ? rest.length : stop;
  }
  while (end > 0 && /[.,;:)\s]/.test(rest[end - 1])) end--;
  return end >= (type === 'key' ? 6 : 3) ? [at, at + end] : null;
}

const STREET = 'Street|St|Avenue|Ave|Road|Rd|Boulevard|Blvd|Lane|Ln|Drive|Dr|Court|Ct|Way|Place|Pl|Terrace|Close|Crescent|Highway|Hwy|Parkway|Pkwy|Square|Sq|Circle|Cir|Trail|Marg|Nagar';
const RULES: Rule[] = [
  { kind: 'email', note: 'Email address', re: /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/g },
  // Keys and tokens in common published formats, and anything assigned to key, secret,
  // token or password.
  { kind: 'secret', note: 'Private key', re: /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g },
  { kind: 'secret', note: 'Access token', re: /\b(?:sk|pk|rk)[-_](?:live|test|proj|ant)?[-_]?[A-Za-z0-9_-]{20,}\b|\bgh[pousr]_[A-Za-z0-9]{30,}\b|\bgithub_pat_[A-Za-z0-9_]{30,}\b|\bglpat-[A-Za-z0-9_-]{20,}\b|\bxox[abprs]-[A-Za-z0-9-]{10,}\b|\bAKIA[0-9A-Z]{16}\b|\bAIza[0-9A-Za-z_-]{35}\b/g },
  { kind: 'secret', note: 'Signed web token', re: /\beyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/g },
  { kind: 'secret', note: 'Key or password', read: (t, at) => readSecret(t, at, 'key'), re: /(?<![A-Za-z])(?:api[_ -]?key|secret(?:[_ -]?key)?|access[_ -]?token|auth[_ -]?token|token)["']?\s*(?:is\s|[:=])\s*/gi },
  { kind: 'secret', note: 'Key or password', read: (t, at) => readSecret(t, at, 'password'), re: /(?<![A-Za-z])(?:password|passwd|pwd|pass[_ -]?code)["']?\s*[:=]\s*/gi },
  { kind: 'secret', note: 'Key or password', read: (t, at) => readSecret(t, at, 'key'), re: /(?<![A-Za-z])(?:password|passwd|pwd|pass[_ -]?code)\s*is\s+/gi },
  { kind: 'secret', note: 'Key or password', read: (t, at) => readSecret(t, at, 'phrase'), re: /(?<![A-Za-z])pass[_ -]?phrase["']?\s*(?:is\s|[:=])\s*/gi },
  { kind: 'card', note: 'Card number (passes the checksum)', re: /(?<![\d-])[2-6]\d{3}(?:[ -]?\d{3,4}){2,4}(?![\d-])/g, check: (m) => { const n = digitsOf(m[0]).length; return n >= 13 && n <= 19 && luhn(m[0]); } },
  { kind: 'bank', note: 'IBAN (passes the checksum)', re: /\b[A-Z]{2}\d{2}(?: ?[A-Z0-9]{4}){2,7}(?: ?[A-Z0-9]{1,4})?\b/g, check: (m) => ibanValid(m[0]) },
  { kind: 'bank', note: 'Routing number (passes the checksum)', re: /(?<!\d)\d{9}(?!\d)/g, check: (m) => abaValid(m[0]) && near(m.input, m.index, /rout|aba|transit/i) },
  { kind: 'bank', note: 'Account number', group: 1, re: /\b(?:account|acct|a\/c)(?:\s*(?:number|no\.?|#))?\s*[:#]?\s*(\d[\d -]{4,20}\d)\b/gi },
  { kind: 'id', note: 'US Social Security number', re: /(?<![\d-])(?!000|666|9\d\d)\d{3}[- ](?!00)\d{2}[- ](?!0000)\d{4}(?![\d-])/g },
  { kind: 'id', note: 'US Social Security number', re: /(?<!\d)(?!000|666|9\d\d)\d{3}(?!00)\d{2}(?!0000)\d{4}(?!\d)/g, check: (m) => near(m.input, m.index, /ssn|social security/i) },
  { kind: 'id', note: 'UK National Insurance number', re: /\b(?!BG|GB|KN|NK|NT|TN|ZZ)[A-CEGHJ-PR-TW-Z][A-CEGHJ-NPR-TW-Z] ?\d{2} ?\d{2} ?\d{2} ?[A-D]\b/g },
  { kind: 'id', note: 'Aadhaar number (passes the checksum)', re: /(?<![\d-])[2-9]\d{3} ?\d{4} ?\d{4}(?![\d-])/g, check: (m) => verhoeff(m[0]) },
  { kind: 'id', note: 'PAN (Indian tax ID)', re: /\b[A-Z]{3}[ABCFGHLJPT][A-Z]\d{4}[A-Z]\b/g },
  { kind: 'id', note: 'Canadian SIN (passes the checksum)', re: /(?<![\d-])\d{3}[- ]\d{3}[- ]\d{3}(?![\d-])/g, check: (m) => luhn(m[0]) },
  { kind: 'id', note: 'Passport or license number', group: 1, re: /\b(?:passport|driver'?s? licen[cs]e|licen[cs]e)(?:\s*(?:number|no\.?|#))?\s*[:#]?\s*([A-Z0-9]{6,12})\b/gi },
  { kind: 'ip', note: 'IPv4 address', re: /(?<![\d.])(?:(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)\.){3}(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)(?![\d.])/g },
  { kind: 'ip', note: 'IPv6 address', re: /(?<![\w:])(?:[0-9a-fA-F]{1,4}:){7}[0-9a-fA-F]{1,4}(?![\w:])|(?<![\w:])(?:[0-9a-fA-F]{1,4}:){1,6}:(?:[0-9a-fA-F]{1,4}(?::[0-9a-fA-F]{1,4}){0,5})?(?![\w:])/g, check: (m) => /[0-9a-f]{3}/i.test(m[0]) },
  { kind: 'birth', note: 'Date of birth', group: 1, re: /\b(?:DOB|D\.O\.B\.?|date of birth|birth ?date|born(?: on)?)\s*[:,-]?\s*(\d{1,4}[-/.]\d{1,2}[-/.]\d{1,4}|\d{1,2} [A-Z][a-z]+ \d{4}|[A-Z][a-z]+ \d{1,2},? \d{4})/gi },
  { kind: 'phone', note: 'Phone number', re: /(?<![\w+])(?:\+\d{1,3}[\s.-]?)?(?:\(\d{1,4}\)[\s.-]?)?\d{2,5}(?:[\s.-]\d{2,5}){1,4}(?![\w])|(?<![\w+])\+\d{8,14}(?!\w)|(?<!\w)\d{10}(?!\w)/g, check: (m) => {
    const d = digitsOf(m[0]);
    if (d.length < 7 || d.length > 15) return false;
    if (d.length < 10 && !/^\+|\(/.test(m[0]) && !near(m.input, m.index, /phone|tel|mobile|cell|call|fax|whatsapp/i)) return false;
    return !/^\d{4}[-/.]\d{1,2}[-/.]\d{1,2}$/.test(m[0]) && !/^\d{1,2}[-/.]\d{1,2}[-/.]\d{2,4}$/.test(m[0]);
  } },
  // A street address: number, a few capitalized words and a street type, then optionally a
  // unit, city, region and postal code.
  { kind: 'address', note: 'Street address', re: new RegExp(`\\b\\d{1,6}[A-Z]?,?\\s+(?:[A-Z][A-Za-z.'’-]*\\s+){0,4}(?:${STREET})\\b\\.?(?:,?\\s*(?:Apt|Apartment|Suite|Ste|Unit|Flat|#)\\.?\\s*[\\w-]+)?(?:,\\s*[A-Z][A-Za-z.'’-]*(?: [A-Z][A-Za-z.'’-]*(?![\\dA-Za-z])){0,3}){0,2}(?:,?\\s*[A-Z]{2}(?![A-Za-z\\d]))?(?:\\s+\\d{5}(?:-\\d{4})?|\\s+[A-Z]{1,2}\\d[A-Z\\d]? ?\\d[A-Z]{2}|\\s+\\d{6})?`, 'g') },
  { kind: 'address', note: 'Postal code', re: /\b(?:GIR ?0AA|[A-PR-UWYZ][A-HK-Y]?\d[A-Z\d]? ?\d[ABD-HJLNP-UW-Z]{2})\b/g },
  // Names after a label ("Name:", "Patient:", "Dear …"), which also catches names the model
  // misses because they aren't capitalized. readName takes the name from there.
  { kind: 'name', note: 'Name (after a label)', read: (t, at) => readName(t, at, true), re: new RegExp(`(?<![\\p{L}\\p{M}])(?:(?:full |first |last |patient |employee |customer |client |applicant |account |contact |emergency contact )?name|patient|employee|customer|client|applicant|attn|signed|signature)\\s*[:\\-]\\s*(?:${TITLE}\\.?${SPACE}+)*`, 'giu') },
  { kind: 'name', note: 'Name (a speaker in a chat or transcript)', group: 2, re: new RegExp(`^(\\[[\\d:. ]+(?:[AP]M)?\\]\\s*|\\d{1,2}:\\d{2}(?::\\d{2})?\\s+)?(${CAP}(?:${SPACE}+(?:(?:${PARTICLE})${SPACE}+){0,3}${CAP}){0,3}):[ \\t]`, 'gmu'),
    // One word after a timestamp ("[10:02] Priya:"), two or more without one ("Priya Shah:").
    check: (m) => !FIELD_WORDS.test(m[2]) && (!!m[1] || /\s/.test(m[2])) },
  { kind: 'name', note: 'Name (after a greeting)', read: readName, re: new RegExp(`(?<![\\p{L}\\p{M}])(?:Dear|Hi|Hello|Hey)${SPACE}+(?:${TITLE}\\.?${SPACE}+)*`, 'gu') },
  { kind: 'name', note: 'Name (after a title)', read: (t, at) => readName(t, at, false, stopsName), re: new RegExp(`(?<![\\p{L}\\p{M}])(?:Mr|Mrs|Ms|Mx|Miss|Dr|Prof|Professor)\\.?${SPACE}+(?=\\p{Lu})`, 'gu') },
];

/** Every pattern match in `text`, without looking for a found name elsewhere. */
function matchRules(text: string): Finding[] {
  const out: Finding[] = [];
  for (const r of RULES) {
    r.re.lastIndex = 0;
    for (let m = r.re.exec(text); m; m = r.re.exec(text)) {
      if (m[0] === '') { r.re.lastIndex++; continue; }
      if (r.check && !r.check(m)) continue;
      if (r.read) {
        const span = r.read(text, m.index + m[0].length);
        if (span) out.push({ start: span[0], end: span[1], kind: r.kind, by: 'pattern', note: r.note });
        continue;
      }
      let start = m.index, end = m.index + m[0].length;
      if (r.group) {
        const g = m[r.group];
        if (!g) continue;
        start = m.index + m[0].lastIndexOf(g); end = start + g.length;
      }
      // Trim trailing punctuation a pattern may have taken.
      while (end > start && /[.,;:)\s]/.test(text[end - 1])) end--;
      out.push({ start, end, kind: r.kind, by: 'pattern', note: r.note });
    }
  }
  return out;
}

/**
 * Pattern matches in each of `texts` (a document's pages). A name found once, say in "Dear Sarah",
 * is then found everywhere else in the document, with the capitalized words next to it
 * ("Sarah Connor").
 */
export function findPatternsIn(texts: string[]): Finding[][] {
  const found = texts.map(matchRules);
  const words = new Set<string>(), phrases = new Set<string>();
  found.forEach((list, i) => {
    for (const f of list) {
      if (f.kind !== 'name') continue;
      const name = texts[i].slice(f.start, f.end);
      const parts = name.match(/\p{L}[\p{L}\p{M}]*(?:['’‘-][\p{L}\p{M}]+)*/gu) ?? [];
      if (parts.length > 1 && parts.length < 5) phrases.add(name);
      for (const w of parts) if (w.length > 1 && upper(w) && !COMMON.has(w.toLowerCase()) && !GENERIC.test(w) && !FIELD_WORDS.test(w)) words.add(w);
    }
  });
  if (!words.size && !phrases.size) return found;
  const any = (set: Set<string>) => [...set].sort((a, b) => b.length - a.length).map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+')).join('|');
  const re = new RegExp(`(?<![\\p{L}\\p{M}])(?:${[any(phrases), any(words)].filter(Boolean).join('|')})(?![\\p{L}\\p{M}])`, 'giu');
  const before = new RegExp(`(?<![\\p{L}\\p{M}])(${CAP})${SPACE}+(?:(?:${PARTICLE})${SPACE}+){0,3}$`, 'u');
  return found.map((list, i) => {
    const text = texts[i], more: Finding[] = [];
    for (const m of text.matchAll(re)) {
      // A single word must be capitalized: "Grace", not "grace".
      if (!upper(m[0]) && !/\s/.test(m[0])) continue;
      let start = m.index, end = m.index + m[0].length;
      if (upper(m[0])) end = Math.max(end, readName(text, start, false, stopsName)?.[1] ?? 0);
      for (let k = 0; k < 3; k++) {
        const from = Math.max(0, start - 60);
        const b = before.exec(text.slice(from, start));
        if (!b || (b[1].length > 1 && stopsName(b[1])) || new RegExp(`^${TITLE}$`).test(b[1])) break;
        start = from + b.index;
      }
      if (!list.some((f) => f.kind === 'name' && f.start <= start && f.end >= end)) more.push({ start, end, kind: 'name', by: 'pattern', note: 'Name (also found elsewhere)' });
    }
    return [...list, ...more];
  });
}

/** Every pattern match in `text`. */
export const findPatterns = (text: string): Finding[] => findPatternsIn([text])[0];

// ---- The named-entity model ---------------------------------------------------------------

export const NER_LABELS = ['O', 'B-PER', 'I-PER', 'B-ORG', 'I-ORG', 'B-LOC', 'I-LOC', 'B-MISC', 'I-MISC'];
const NER_KIND: Record<string, Kind | undefined> = { PER: 'name', ORG: 'organization', LOC: 'place' };

/**
 * Spans from the model's logits [n, labels] for tokens with character `offsets` ([0, 0] for
 * special tokens). Word pieces continue a span; a span ends at an O or a different type.
 */
export function entities(logits: Float32Array, offsets: [number, number][], text: string, labels = NER_LABELS, base = 0): Finding[] {
  const L = labels.length, out: Finding[] = [];
  let cur: (Finding & { type: string }) | null = null;
  for (let i = 0; i < offsets.length; i++) {
    const [s, e] = offsets[i];
    if (s === e) { cur = null; continue; }
    let best = 0;
    for (let k = 1; k < L; k++) if (logits[i * L + k] > logits[i * L + best]) best = k;
    const lab = labels[best];
    // A word piece (no space before it) belongs to its word's span, whatever its own label.
    if (cur && s === cur.end - base && /\w/.test(text[s - 1] ?? '')) { cur.end = base + e; continue; }
    if (lab === 'O') { cur = null; continue; }
    const [bi, type] = lab.split('-');
    const kind = NER_KIND[type];
    if (!kind) { cur = null; continue; }
    if (cur && cur.type === type && bi === 'I') { cur.end = base + e; continue; }
    cur = { start: base + s, end: base + e, kind, by: 'model', note: kind === 'name' ? 'Name' : kind === 'place' ? 'Place' : 'Organization', type };
    out.push(cur);
  }
  return out
    .map(({ start, end, kind, by, note }) => {
      // Trim punctuation the word pieces brought along.
      while (end > start && /[^\p{L}\p{N}]/u.test(text[end - 1 - base] ?? '')) end--;
      while (start < end && /[^\p{L}\p{N}]/u.test(text[start - base] ?? '')) start++;
      return { start, end, kind, by, note };
    })
    .filter((f) => f.end - f.start >= 2 && !NOT_ENTITIES.test(text.slice(f.start - base, f.end - base)));
}

/** Words the model sometimes takes for names or places in forms and greetings. */
const NOT_ENTITIES = /^(?:hi|hello|dear|thanks|regards|iban|ssn|dob|pin|id|ip|n|na|tbd|re|fwd|cc|bcc|subject|from|to)$/i;

/**
 * Pieces of `text` for the model, each at most `max` characters, split at line or sentence
 * ends where possible. Returns [start, end) pairs.
 */
export function windows(text: string, max = 1200): [number, number][] {
  const out: [number, number][] = [];
  let s = 0;
  while (s < text.length) {
    let e = Math.min(text.length, s + max);
    if (e < text.length) {
      const cut = Math.max(text.lastIndexOf('\n', e), text.lastIndexOf('. ', e) + 1, text.lastIndexOf(' ', e));
      if (cut > s + max / 3) e = cut;
    }
    out.push([s, e]);
    s = e;
  }
  return out;
}

/** Common words left lowercase by `capitalized`, so only likely names get a capital. */
const COMMON = new Set(('a an the and or but if then so for to of in on at by with from into onto over under about after before ' +
  'is are was were be been being am do does did have has had will would can could should may might must shall ' +
  'i you he she it we they me him her us them my your his its our their this that these those there here ' +
  'not no yes please thank thanks hi hello dear regards best kind sincerely ok okay all any some each every ' +
  'invoice bill billed billing card phone email mail ship shipped shipping address call text send sent paid pay payment ' +
  'order account number total due date today tomorrow yesterday week month year day time new old next last first ' +
  'meeting call note notes see seen let know get got go going went come came make made need needs want wants ' +
  'just also very much more most less only even still again once up down out off now soon later via per re fwd').split(' '));

/** Common words that are also names, so they can be part of one: "Will Smith", "Theresa May". */
const ALSO_NAMES = /^(?:will|may|best|day|bill|call|do|an|all|month|order|still|more|just|major|see|long)$/i;
/** A capitalized word next to a known name that is ordinary text ("Sarah Please"), not a name. */
const stopsName = (w: string) => w === 'I' || (COMMON.has(w.toLowerCase()) && !ALSO_NAMES.test(w)) || GENERIC.test(w);

/**
 * Text with lowercase words capitalized unless they are common words, for a second model pass
 * that finds names written without capitals ("invoice for emily tanaka").
 */
export function capitalized(text: string): string {
  return text.replace(/\b([a-z])([a-z'’\u00C0-\u024F]*)/g, (w: string, a: string, b: string) => (COMMON.has(w) ? w : a.toUpperCase() + b));
}

/**
 * Names from the capitalized pass that were written in lowercase: at least two words, so a
 * stray capitalized word isn't taken for a name.
 */
export const lowercaseNames = (found: Finding[], text: string) =>
  found.filter((f) => f.kind === 'name' && /^[a-z]/.test(text[f.start]) && /\S\s+\S/.test(text.slice(f.start, f.end)));

// ---- Merging and redaction ----------------------------------------------------------------

const RANK: Record<Kind, number> = { secret: 0, card: 1, bank: 2, id: 3, email: 4, ip: 5, birth: 6, phone: 7, address: 8, name: 9, organization: 10, place: 11 };

/**
 * One finding per stretch of text: patterns win over the model, then the more specific kind,
 * then the longer match. Overlapping model spans of the same kind are joined.
 */
export function merge(all: Finding[]): Finding[] {
  const sorted = [...all].filter((f) => f.end > f.start).sort((a, b) =>
    (a.by === b.by ? 0 : a.by === 'pattern' ? -1 : 1) || RANK[a.kind] - RANK[b.kind] || (b.end - b.start) - (a.end - a.start));
  const kept: Finding[] = [];
  for (const f of sorted) {
    if (kept.some((k) => f.start < k.end && k.start < f.end)) {
      // A place inside an address is part of the address; a name overlapping a name extends it.
      const same = kept.find((k) => f.start < k.end && k.start < f.end && k.kind === f.kind && (f.kind === 'name' || f.kind === 'place'));
      if (same) { same.start = Math.min(same.start, f.start); same.end = Math.max(same.end, f.end); }
      continue;
    }
    kept.push({ ...f });
  }
  return kept.sort((a, b) => a.start - b.start);
}

export type Style = 'label' | 'block';

/** `text` with each finding replaced by [LABEL] or by a block of the same length. */
export function redactText(text: string, findings: Finding[], style: Style = 'label'): string {
  let out = '', at = 0;
  for (const f of [...findings].sort((a, b) => a.start - b.start)) {
    if (f.start < at) continue;
    out += text.slice(at, f.start) + (style === 'label' ? `[${LABEL[f.kind]}]` : text.slice(f.start, f.end).replace(/\S/gu, '█'));
    at = f.end;
  }
  return out + text.slice(at);
}
