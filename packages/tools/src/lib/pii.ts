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

type Rule = { kind: Kind; re: RegExp; note: string; check?: (m: RegExpExecArray) => boolean; group?: number };

const near = (text: string, at: number, words: RegExp, before = 40) => words.test(text.slice(Math.max(0, at - before), at));

/** Words that make "Word:" a form field or header rather than someone speaking. */
const FIELD_WORDS = /\b(?:subject|from|to|cc|bcc|date|time|phone|mobile|tel|fax|email|e-mail|address|name|patient|dob|ssn|note|notes|re|fwd|total|subtotal|invoice|host|port|token|user|username|password|account|card|amount|reference|ref|id|title|status|summary|description|location|city|country|state|zip|postcode|company|organization|department|role|position|website|url|question|answer|step|warning|error|info|example|q|a)\b/i;

/** A name after a label, cut before the next field ("Ann Smith Email: …" → "Ann Smith"). */
function labelName(name: string, text: string, end: number): string {
  const words = name.split(/([ \t]+)/);
  const keep: string[] = [];
  for (let i = 0; i < words.length; i += 2) {
    const w = words[i];
    const last = i === words.length - 1;
    if (FIELD_WORDS.test(w) || (last && text[end] === ':')) break;
    keep.push(w);
  }
  return keep.join(' ');
}

const STREET = 'Street|St|Avenue|Ave|Road|Rd|Boulevard|Blvd|Lane|Ln|Drive|Dr|Court|Ct|Way|Place|Pl|Terrace|Close|Crescent|Highway|Hwy|Parkway|Pkwy|Square|Sq|Circle|Cir|Trail|Marg|Nagar';
const RULES: Rule[] = [
  { kind: 'email', note: 'Email address', re: /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/g },
  // Keys and tokens in common published formats, and anything assigned to key, secret,
  // token or password.
  { kind: 'secret', note: 'Private key', re: /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g },
  { kind: 'secret', note: 'Access token', re: /\b(?:sk|pk|rk)[-_](?:live|test|proj|ant)?[-_]?[A-Za-z0-9_-]{20,}\b|\bgh[pousr]_[A-Za-z0-9]{30,}\b|\bgithub_pat_[A-Za-z0-9_]{30,}\b|\bglpat-[A-Za-z0-9_-]{20,}\b|\bxox[abprs]-[A-Za-z0-9-]{10,}\b|\bAKIA[0-9A-Z]{16}\b|\bAIza[0-9A-Za-z_-]{35}\b/g },
  { kind: 'secret', note: 'Signed web token', re: /\beyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/g },
  { kind: 'secret', note: 'Key or password', group: 1, re: /(?<![A-Za-z])(?:api[_ -]?key|secret(?:[_ -]?key)?|access[_ -]?token|auth[_ -]?token|token|password|passwd|pwd|pass ?phrase)\s*(?:is|[:=])\s*["']?([^\s"',;]{6,})/gi },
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
  // misses because they aren't capitalized.
  { kind: 'name', note: 'Name (after a label)', group: 1, check: (m) => { m[1] = labelName(m[1], m.input, m.index + m[0].length); return !!m[1]; }, re: /\b(?:(?:full |first |last |patient |employee |customer |client |applicant |account |contact |emergency contact )?name|patient|employee|customer|client|applicant|attn|signed|signature)\s*[:\-]\s*([A-Za-z][A-Za-z'’.-]+(?:[ \t]+[A-Za-z][A-Za-z'’.-]+){0,3})/gi },
  { kind: 'name', note: 'Name (a speaker in a chat or transcript)', re: /^(\[[\d:. ]+(?:[AP]M)?\]\s*|\d{1,2}:\d{2}(?::\d{2})?\s+)?([A-Z][a-z'’-]+(?:[ \t]+[A-Z][a-z'’-]+){0,2}):[ \t]/gm, group: 2,
    // One word after a timestamp ("[10:02] Priya:"), two or three without one ("Priya Shah:").
    check: (m) => !FIELD_WORDS.test(m[2]) && (!!m[1] || /\s/.test(m[2])) },
  { kind: 'name', note: 'Name (after a greeting)', group: 1, re: /\b(?:Dear|Hi|Hello)\s+(?:(?:Mr|Mrs|Ms|Mx|Dr|Prof)\.?\s+)?([A-Z][a-z'’-]+(?:\s+[A-Z][a-z'’-]+){0,2})/g },
];

/** Every pattern match in `text`. */
export function findPatterns(text: string): Finding[] {
  const out: Finding[] = [];
  for (const r of RULES) {
    r.re.lastIndex = 0;
    for (let m = r.re.exec(text); m; m = r.re.exec(text)) {
      if (m[0] === '') { r.re.lastIndex++; continue; }
      if (r.check && !r.check(m)) continue;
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
