// Text to Speech (TOOL-115): English text to the phonemes the voice model reads, then to its
// token ids. Pronunciations come from an open dictionary (about 180,000 words, Apache-2.0), with
// the same rules the model's own tools use for plurals, past tenses, "-ing", "the" and "to"
// before vowels, and stress. Numbers, money, percentages and times are spelled out first.
// Words the dictionary lacks are read with simple spelling rules. No browser APIs: unit-tested
// in Node.

/** A pronunciation dictionary: a word's phonemes, or several by part of speech. */
export type Dict = Record<string, string | Record<string, string | null>>;

const STRESSES = 'ˌˈ';
const PRIMARY = 'ˈ', SECONDARY = 'ˌ';
const VOWELS = new Set('AIOQWYaiuæɑɒɔəɛɜɪʊʌᵻ');
const US_TAUS = new Set('AIOWYiuæɑəɛɪɹʊʌ');

/** Moves each stress mark to just before the vowel it stresses (as the model expects). */
function restress(ps: string): string {
  const chars = [...ps].map((c, i) => ({ c, k: i as number }));
  chars.forEach((x, i) => {
    if (!STRESSES.includes(x.c)) return;
    const j = chars.findIndex((y, n) => n > i && VOWELS.has(y.c));
    if (j >= 0) x.k = j - 0.5;
  });
  return chars.sort((a, b) => a.k - b.k).map((x) => x.c).join('');
}

/** Adds or weakens stress: <-1 none, -1 secondary only, 0..1 at least secondary, >1 primary. */
export function applyStress(ps: string, stress: number | null): string {
  if (stress === null) return ps;
  const has = (s: string) => ps.includes(s);
  const noStress = !has(PRIMARY) && !has(SECONDARY);
  const anyVowel = [...ps].some((c) => VOWELS.has(c));
  if (stress < -1) return ps.replace(/[ˈˌ]/g, '');
  if (stress === -1 || ((stress === 0 || stress === -0.5) && has(PRIMARY))) return ps.replace(/ˌ/g, '').replace(/ˈ/g, SECONDARY);
  if ((stress === 0 || stress === 0.5 || stress === 1) && noStress) return anyVowel ? restress(SECONDARY + ps) : ps;
  if (stress >= 1 && !has(PRIMARY) && has(SECONDARY)) return ps.replace(/ˌ/g, PRIMARY);
  if (stress > 1 && noStress) return anyVowel ? restress(PRIMARY + ps) : ps;
  return ps;
}

const isAlpha = (w: string) => /^[A-Za-z]+$/.test(w);
const cap = (w: string) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase();

/** Lower-case words also answer when capitalised, and capitalised ones in lower case. */
function grow(d: Dict): Map<string, Dict[string]> {
  const m = new Map<string, Dict[string]>();
  for (const [k, v] of Object.entries(d)) {
    if (k.length < 2) continue;
    if (k === k.toLowerCase()) { if (k !== cap(k)) m.set(cap(k), v); } else if (k === cap(k)) m.set(k.toLowerCase(), v);
  }
  for (const [k, v] of Object.entries(d)) m.set(k, v);
  return m;
}

export interface Ctx { futureVowel: boolean | null; futureTo: boolean }

export class Lexicon {
  private gold: Map<string, Dict[string]>;
  private silver: Map<string, Dict[string]>;
  readonly british: boolean;
  constructor(gold: Dict, silver: Dict, british = false) {
    this.british = british;
    this.gold = grow(gold);
    this.silver = grow(silver);
  }

  /** Spelled letter by letter (initialisms like "NASA" are looked up first). */
  letters(word: string): string | null {
    const ps: string[] = [];
    for (const c of word) {
      if (!/[A-Za-z]/.test(c)) continue;
      const p = this.gold.get(c.toUpperCase());
      if (typeof p !== 'string') return null;
      ps.push(p);
    }
    if (!ps.length) return null;
    const s = applyStress(ps.join(''), 0);
    const at = s.lastIndexOf(SECONDARY);
    return at < 0 ? s : s.slice(0, at) + PRIMARY + s.slice(at + 1);
  }

  private special(word: string, ctx: Ctx): string | null {
    const g = (w: string) => this.gold.get(w) as string;
    if (word === 'a' || word === 'A') return word === 'A' && ctx.futureVowel === null ? 'ˈA' : 'ɐ';
    if (word === 'an' || word === 'An') return 'ɐn';
    if (word === 'I') return `${SECONDARY}I`;
    if (word === 'to' || word === 'To') return ctx.futureVowel === null ? g('to') : ctx.futureVowel ? 'tʊ' : 'tə';
    if (word === 'the' || word === 'The') return ctx.futureVowel ? 'ði' : 'ðə';
    if (word === 'in' || word === 'In') return (ctx.futureVowel === null ? PRIMARY : '') + 'ɪn';
    if (/^vs\.?$/i.test(word)) return this.lookup('versus', null);
    if (/^(used|Used)$/.test(word)) { const u = this.gold.get('used') as Record<string, string>; return ctx.futureTo ? u.VBD : u.DEFAULT; }
    // Initialisms with dots: "U.S.", "e.g."
    if (/^([A-Za-z]\.){2,}$/.test(word)) return this.letters(word);
    return null;
  }

  private known(word: string): boolean {
    if (this.gold.has(word) || this.silver.has(word)) return true;
    if (!isAlpha(word)) return false;
    if (word.length === 1) return true;
    return word === word.toUpperCase() && this.gold.has(word.toLowerCase());
  }

  lookup(word: string, stress: number | null, ctx?: Ctx): string | null {
    let w = word;
    let allCaps = false;
    if (w === w.toUpperCase() && !this.gold.has(w) && /[A-Z]/.test(w)) { w = w.toLowerCase(); allCaps = true; }
    let ps = this.gold.get(w) ?? (allCaps ? undefined : this.silver.get(w)) ?? (allCaps ? this.silver.get(w) : undefined);
    if (ps && typeof ps === 'object') {
      const d = ps;
      ps = (ctx && ctx.futureVowel === null && 'None' in d ? d.None : d.DEFAULT) ?? d.DEFAULT ?? undefined;
    }
    if (typeof ps !== 'string') return w.length === 1 || allCaps ? this.letters(word) : null;
    return applyStress(ps, stress);
  }

  private s(stem: string | null) {
    if (!stem) return null;
    const last = stem.slice(-1);
    if ('ptkfθ'.includes(last)) return stem + 's';
    if ('szʃʒʧʤ'.includes(last)) return stem + (this.british ? 'ɪ' : 'ᵻ') + 'z';
    return stem + 'z';
  }
  private stemS(word: string, stress: number | null) {
    if (word.length < 3 || !word.endsWith('s')) return null;
    let stem: string;
    if (!word.endsWith('ss') && this.known(word.slice(0, -1))) stem = word.slice(0, -1);
    else if ((word.endsWith("'s") || (word.length > 4 && word.endsWith('es') && !word.endsWith('ies'))) && this.known(word.slice(0, -2))) stem = word.slice(0, -2);
    else if (word.length > 4 && word.endsWith('ies') && this.known(word.slice(0, -3) + 'y')) stem = word.slice(0, -3) + 'y';
    else return null;
    return this.s(this.lookup(stem, stress));
  }
  private ed(stem: string | null) {
    if (!stem) return null;
    const last = stem.slice(-1);
    if ('pkfθʃsʧ'.includes(last)) return stem + 't';
    if (last === 'd') return stem + (this.british ? 'ɪ' : 'ᵻ') + 'd';
    if (last !== 't') return stem + 'd';
    if (this.british || stem.length < 2) return stem + 'ɪd';
    if (US_TAUS.has(stem.slice(-2, -1))) return stem.slice(0, -1) + 'ɾᵻd';
    return stem + 'ᵻd';
  }
  private stemEd(word: string, stress: number | null) {
    if (word.length < 4 || !word.endsWith('d')) return null;
    let stem: string;
    if (!word.endsWith('dd') && this.known(word.slice(0, -1))) stem = word.slice(0, -1);
    else if (word.length > 4 && word.endsWith('ed') && !word.endsWith('eed') && this.known(word.slice(0, -2))) stem = word.slice(0, -2);
    else return null;
    return this.ed(this.lookup(stem, stress));
  }
  private ing(stem: string | null) {
    if (!stem) return null;
    if (this.british) { if ('əː'.includes(stem.slice(-1))) return null; }
    else if (stem.length > 1 && stem.endsWith('t') && US_TAUS.has(stem.slice(-2, -1))) return stem.slice(0, -1) + 'ɾɪŋ';
    return stem + 'ɪŋ';
  }
  private stemIng(word: string, stress: number | null) {
    if (word.length < 5 || !word.endsWith('ing')) return null;
    let stem: string;
    if (word.length > 5 && this.known(word.slice(0, -3))) stem = word.slice(0, -3);
    else if (this.known(word.slice(0, -3) + 'e')) stem = word.slice(0, -3) + 'e';
    else if (word.length > 5 && /([bcdgklmnprstvxz])\1ing$|cking$/.test(word) && this.known(word.slice(0, -4))) stem = word.slice(0, -4);
    else return null;
    return this.ing(this.lookup(stem, stress));
  }

  /** A word's phonemes, or null if the dictionary and its rules don't know it. */
  word(word: string, ctx: Ctx, stress: number | null = null): string | null {
    const sp = this.special(word, ctx);
    if (sp !== null) return sp;
    let w = word;
    const wl = w.toLowerCase();
    if (w.length > 1 && isAlpha(w.replace(/'/g, '')) && w !== wl && !this.gold.has(w) && !this.silver.has(w) && (w === w.toUpperCase() ? w.length > 4 : w.slice(1) === w.slice(1).toLowerCase())
      && (this.gold.has(wl) || this.silver.has(wl) || this.stemS(wl, stress) || this.stemEd(wl, stress) || this.stemIng(wl, stress))) w = wl;
    if (this.known(w)) return this.lookup(w, stress, ctx);
    if (w.endsWith("s'") && this.known(w.slice(0, -2) + "'s")) return this.lookup(w.slice(0, -2) + "'s", stress, ctx);
    if (w.endsWith("'") && this.known(w.slice(0, -1))) return this.lookup(w.slice(0, -1), stress, ctx);
    return this.stemS(w, stress) ?? this.stemEd(w, stress) ?? this.stemIng(w, stress ?? 0.5);
  }

  /** Two known words written as one ("waterproofing", "notebook"), else null. */
  compound(word: string, ctx: Ctx): string | null {
    const w = word.toLowerCase();
    for (let i = w.length - 3; i >= 3; i--) {
      const a = this.word(w.slice(0, i), ctx), b = a && this.word(w.slice(i), ctx);
      if (a && b) return applyStress(a, 2) + applyStress(b, -1);
    }
    return null;
  }
}

/* ---------- Spelling rules, for words the dictionary doesn't have ---------- */

// Longest first. Phonemes as the model writes them (A = "ay", I = "eye", O = "oh", W = "ow").
const RULES: [RegExp, string][] = [
  [/^tion/, 'ʃən'], [/^sion/, 'ʒən'], [/^ture/, 'ʧəɹ'], [/^ough/, 'O'], [/^augh/, 'ɔ'], [/^eigh/, 'A'], [/^igh/, 'I'],
  [/^tch/, 'ʧ'], [/^dge/, 'ʤ'], [/^sch/, 'sk'], [/^ch/, 'ʧ'], [/^sh/, 'ʃ'], [/^th/, 'θ'], [/^ph/, 'f'], [/^gh/, 'ɡ'], [/^ng/, 'ŋ'], [/^ck/, 'k'],
  [/^qu/, 'kw'], [/^wh/, 'w'], [/^wr/, 'ɹ'], [/^kn/, 'n'],
  [/^ee/, 'i'], [/^ea/, 'i'], [/^ie$/, 'i'], [/^ei/, 'A'], [/^oo/, 'u'], [/^ou/, 'W'], [/^ow$/, 'O'], [/^ow/, 'W'], [/^ai/, 'A'], [/^ay/, 'A'],
  [/^oi/, 'Y'], [/^oy/, 'Y'], [/^au/, 'ɔ'], [/^aw/, 'ɔ'], [/^oa/, 'O'], [/^ue$/, 'u'], [/^ew/, 'u'],
  [/^er/, 'əɹ'], [/^ir/, 'ɜɹ'], [/^ur/, 'ɜɹ'], [/^ar/, 'ɑɹ'], [/^or/, 'ɔɹ'],
  [/^c(?=[eiy])/, 's'], [/^c/, 'k'], [/^g(?=[eiy][^aeiou]?$)/, 'ʤ'], [/^g/, 'ɡ'], [/^j/, 'ʤ'], [/^x/, 'ks'], [/^q/, 'k'], [/^r/, 'ɹ'],
  [/^y(?=[aeiou])/, 'j'], [/^y$/, 'i'], [/^y/, 'ɪ'],
  [/^e$/, ''],
];
const SHORT: Record<string, string> = { a: 'æ', e: 'ɛ', i: 'ɪ', o: 'ɑ', u: 'ʌ' };
const LONG: Record<string, string> = { a: 'A', e: 'i', i: 'I', o: 'O', u: 'u' };

/** A rough reading of an unknown word from its spelling, stressed on its first vowel. */
export function spell(word: string): string {
  const w = word.toLowerCase().replace(/[^a-z]/g, '');
  let out = '';
  let i = 0;
  while (i < w.length) {
    const rest = w.slice(i);
    const rule = RULES.find(([re]) => re.test(rest));
    if (rule) { const m = rest.match(rule[0])!; out += rule[1]; i += m[0].length || 1; continue; }
    const c = w[i];
    if (c in SHORT) {
      // A vowel, one consonant, then a final "e" (or "e" + "s"/"d"): the long sound.
      out += /^[aeiou][^aeiouwy]e[sd]?$/.test(rest) ? LONG[c] : SHORT[c];
    } else if (c !== w[i - 1] || !/[bcdfgklmnprstvz]/.test(c)) out += c; // no doubled consonants
    i++;
  }
  return applyStress(out, 2);
}

/* ---------- Numbers ---------- */

const ONES = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
const TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];
const SCALES: [number, string][] = [[1e12, 'trillion'], [1e9, 'billion'], [1e6, 'million'], [1e3, 'thousand']];

export function cardinal(n: number): string {
  if (n < 0) return `minus ${cardinal(-n)}`;
  if (n < 20) return ONES[n];
  if (n < 100) return TENS[Math.floor(n / 10)] + (n % 10 ? `-${ONES[n % 10]}` : '');
  if (n < 1000) return `${ONES[Math.floor(n / 100)]} hundred${n % 100 ? ` ${cardinal(n % 100)}` : ''}`;
  for (const [v, name] of SCALES) if (n >= v) return `${cardinal(Math.floor(n / v))} ${name}${n % v ? ` ${cardinal(n % v)}` : ''}`;
  return String(n);
}

const ORD_SPECIAL: Record<string, string> = { one: 'first', two: 'second', three: 'third', five: 'fifth', eight: 'eighth', nine: 'ninth', twelve: 'twelfth' };
export function ordinal(n: number): string {
  const c = cardinal(n);
  const m = c.match(/(\w+)$/)!;
  const last = m[1];
  const o = ORD_SPECIAL[last] ?? (last.endsWith('y') ? `${last.slice(0, -1)}ieth` : `${last}th`);
  return c.slice(0, m.index) + o;
}

/** Years read as pairs: 1999 → nineteen ninety-nine, 2005 → two thousand five, 2024 → twenty twenty-four. */
export function year(n: number): string {
  if (n >= 2000 && n < 2010) return cardinal(n);
  const hi = Math.floor(n / 100), lo = n % 100;
  if (lo === 0) return `${cardinal(hi)} hundred`;
  return `${cardinal(hi)} ${lo < 10 ? `oh ${ONES[lo]}` : cardinal(lo)}`;
}

const CURRENCY: Record<string, [string, string, string, string]> = { $: ['dollar', 'dollars', 'cent', 'cents'], '£': ['pound', 'pounds', 'penny', 'pence'], '€': ['euro', 'euros', 'cent', 'cents'] };

/** Spells out numbers, money, percentages, times, ordinals and common symbols. */
export function normalize(text: string): string {
  let t = text.replace(/[‘’]/g, "'").replace(/ /g, ' ');
  t = t.replace(/([$£€])\s?(\d[\d,]*)(?:\.(\d{1,2}))?\b/g, (_, sym: string, whole: string, frac?: string) => {
    const [one, many, sub1, subN] = CURRENCY[sym];
    const n = Number(whole.replace(/,/g, '')), c = frac ? Number(frac.padEnd(2, '0')) : 0;
    const main = `${cardinal(n)} ${n === 1 ? one : many}`;
    return c ? `${main} and ${cardinal(c)} ${c === 1 ? sub1 : subN}` : main;
  });
  t = t.replace(/\b(\d{1,2}):(\d{2})\s?([ap])\.?m\.?\b/gi, (_, h, m, ap) => `${cardinal(+h)}${+m ? ` ${+m < 10 ? `oh ${ONES[+m]}` : cardinal(+m)}` : ''} ${ap.toUpperCase()}.M.`);
  t = t.replace(/\b(\d{1,2})\s?([ap])\.?m\.?\b/gi, (_, h, ap) => `${cardinal(+h)} ${ap.toUpperCase()}.M.`);
  t = t.replace(/\b(\d{1,2}):(\d{2})\b/g, (_, h, m) => `${cardinal(+h)} ${+m === 0 ? "o'clock" : +m < 10 ? `oh ${ONES[+m]}` : cardinal(+m)}`);
  t = t.replace(/\b(\d[\d,]*)(st|nd|rd|th)\b/gi, (_, n) => ordinal(Number(n.replace(/,/g, ''))));
  t = t.replace(/(\d+(?:\.\d+)?)\s?%/g, '$1 percent');
  t = t.replace(/\b(1[1-9]\d{2}|20\d{2})s\b/g, (_, y) => year(+y).replace(/(\w+)$/, (w) => (w.endsWith('y') ? `${w.slice(0, -1)}ies` : `${w}s`)));
  // A year: four digits not part of a longer number ("1999," yes; "1,999" or "1999.5" no).
  t = t.replace(/(^|[^\d,.])(1[1-9]\d{2}|20\d{2})(?!\d|[,.]\d|\s?(?:percent|people|items|words|times))/g, (_, pre, y) => `${pre}${year(+y)}`);
  t = t.replace(/\b\d{1,3}(?:,\d{3})+(?:\.\d+)?\b|\b\d+\.\d+\b|\b\d+\b/g, (m) => {
    const [whole, frac] = m.replace(/,/g, '').split('.');
    const w = cardinal(Number(whole));
    return frac ? `${w} point ${[...frac].map((d) => ONES[+d]).join(' ')}` : w;
  });
  t = t.replace(/\s*&\s*/g, ' and ').replace(/\s\+\s/g, ' plus ').replace(/\s*@\s*/g, ' at ');
  t = t.replace(/\b(Mr|Mrs|Ms|Dr|St|Jr|Sr|Prof|vs|etc|approx)\./g, (_, a: string) => ({ Mr: 'mister', Mrs: 'missus', Ms: 'miz', Dr: 'doctor', St: 'saint', Jr: 'junior', Sr: 'senior', Prof: 'professor', vs: 'versus', etc: 'et cetera', approx: 'approximately' } as Record<string, string>)[a]);
  return t;
}

/* ---------- Sentences and phonemes ---------- */

/** Sentences to say one at a time (each with its position in the text, for highlighting). */
export function sentences(text: string): { text: string; start: number; end: number }[] {
  const out: { text: string; start: number; end: number }[] = [];
  const re = /[^.!?…\n]+(?:[.!?…]+["'”’)\]]*)?/g;
  for (const m of text.matchAll(re)) {
    const s = m[0];
    const lead = s.length - s.trimStart().length;
    if (!s.trim() || !/[\p{L}\p{N}]/u.test(s)) continue;
    // A decimal point or initialism isn't the end of a sentence: join with the next.
    const prev = out[out.length - 1];
    if (prev && /(\d\.|\b[A-Z]\.|\b(?:Mr|Mrs|Ms|Dr|St|Prof|vs|etc|e\.g|i\.e)\.)$/.test(prev.text) && text.slice(prev.end, m.index! + lead).trim() === '') {
      prev.text = text.slice(prev.start, m.index! + s.trimEnd().length); prev.end = m.index! + s.trimEnd().length; continue;
    }
    out.push({ text: s.trim(), start: m.index! + lead, end: m.index! + s.trimEnd().length });
  }
  return out;
}

const PUNCT = new Set(';:,.!?—…"“”()');

/** English text to the model's phoneme string. */
export function phonemize(text: string, lex: Lexicon): string {
  const norm = normalize(text);
  // Words (with inner apostrophes and hyphens), or single punctuation marks.
  // Initialisms with dots ("P.M.", "U.S.") stay whole.
  const tokens = norm.match(/(?:[A-Za-z]\.){2,}|[A-Za-z]+(?:['][A-Za-z]+)*|[;:,.!?—…"“”()]|-{2,}/g) ?? [];
  const words = tokens.map((t) => (t.startsWith('--') ? '—' : t));
  const out: string[] = [];
  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    if (PUNCT.has(w)) { out.push(w); continue; }
    // Context: does the next word start with a vowel sound? Is it "to"?
    let next: string | undefined;
    for (let j = i + 1; j < words.length; j++) { if (!PUNCT.has(words[j])) { next = words[j]; break; } if (/[.!?;:]/.test(words[j])) break; }
    const nextPs = next ? lex.word(next, { futureVowel: null, futureTo: false }) ?? spell(next) : null;
    const ctx: Ctx = { futureVowel: nextPs === null ? null : VOWELS.has([...nextPs.replace(/[ˈˌ]/g, '')][0] ?? ''), futureTo: /^to$/i.test(next ?? '') };
    let ps = lex.word(w, ctx);
    // Short all-capital words the dictionary lacks are initialisms: spell them out.
    if (ps === null && w.length > 1 && w.length <= 5 && w === w.toUpperCase()) ps = lex.letters(w);
    if (ps === null) ps = lex.compound(w, ctx) ?? spell(w);
    out.push(ps);
  }
  // Punctuation sticks to the word before it; opening quotes and brackets to the word after.
  let s = '';
  for (const p of out) {
    if (/^[;:,.!?…”)]$/.test(p)) s += p;
    else if (/^[“(]$/.test(p) || (p === '"' && !(s.split('"').length % 2 === 0))) s += (s ? ' ' : '') + p + '\u0000';
    else if (p === '"') s += p;
    else s += (s && !s.endsWith('\u0000') ? ' ' : '') + p;
  }
  return s.replace(/\u0000/g, '').trim();
}

/** The model's token ids for a phoneme string: 0 at both ends; characters it lacks dropped. */
export function tokenIds(ps: string, vocab: Record<string, number>): number[] {
  const ids = [0];
  for (const c of ps) { const id = vocab[c]; if (id !== undefined) ids.push(id); }
  ids.push(0);
  return ids;
}

/** Most phoneme tokens the model takes at once (its style table has 510 rows). */
export const MAX_TOKENS = 510;

/** Splits a phoneme string that is too long at punctuation, then spaces. */
export function chunkPhonemes(ps: string, max = MAX_TOKENS - 2): string[] {
  if ([...ps].length <= max) return [ps];
  const parts: string[] = [];
  let rest = ps;
  while ([...rest].length > max) {
    const head = [...rest].slice(0, max).join('');
    let cut = Math.max(head.lastIndexOf(', '), head.lastIndexOf('; '), head.lastIndexOf(': '), head.lastIndexOf('— '));
    if (cut < max / 3) cut = head.lastIndexOf(' ');
    if (cut < 1) cut = head.length - 1;
    parts.push(rest.slice(0, cut + 1).trim());
    rest = rest.slice(cut + 1).trim();
  }
  if (rest) parts.push(rest);
  return parts;
}

/* ---------- Audio ---------- */

export const SAMPLE_RATE = 24000;

/** A 16-bit mono WAV file. */
export function wav(samples: Float32Array, rate = SAMPLE_RATE): Uint8Array {
  const buf = new ArrayBuffer(44 + samples.length * 2);
  const v = new DataView(buf);
  const str = (o: number, s: string) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  str(0, 'RIFF'); v.setUint32(4, 36 + samples.length * 2, true); str(8, 'WAVE');
  str(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
  str(36, 'data'); v.setUint32(40, samples.length * 2, true);
  for (let i = 0; i < samples.length; i++) v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, samples[i])) * 0x7fff, true);
  return new Uint8Array(buf);
}
