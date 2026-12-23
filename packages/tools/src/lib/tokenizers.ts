// Tokenizers for Ask Your Documents (TOOL-112), read from a model's tokenizer.json.
// - WordPiece (BERT-style, uncased) for the sentence-embedding model.
// - Byte-level BPE (GPT-2 style, with a split regex and special tokens) for the language model.
// No browser APIs: unit-tested in Node against the reference tokenizer's output.

interface TokenizerJson {
  model: { type: string; vocab: Record<string, number>; merges?: (string | [string, string])[]; unk_token?: string; continuing_subword_prefix?: string; max_input_chars_per_word?: number; ignore_merges?: boolean };
  added_tokens?: { id: number; content: string; special: boolean }[];
  pre_tokenizer?: { type?: string; pretokenizers?: { type: string; pattern?: { Regex?: string }; behavior?: string; invert?: boolean }[] };
  normalizer?: { type?: string; lowercase?: boolean; normalizers?: { type?: string }[] } | null;
}

// ---- WordPiece ------------------------------------------------------------------------------

const isPunct = (cp: number) =>
  (cp >= 33 && cp <= 47) || (cp >= 58 && cp <= 64) || (cp >= 91 && cp <= 96) || (cp >= 123 && cp <= 126) || /\p{P}/u.test(String.fromCodePoint(cp));
const isCjk = (cp: number) =>
  (cp >= 0x4e00 && cp <= 0x9fff) || (cp >= 0x3400 && cp <= 0x4dbf) || (cp >= 0x20000 && cp <= 0x2a6df) || (cp >= 0x2a700 && cp <= 0x2b73f) ||
  (cp >= 0x2b740 && cp <= 0x2b81f) || (cp >= 0x2b820 && cp <= 0x2ceaf) || (cp >= 0xf900 && cp <= 0xfaff) || (cp >= 0x2f800 && cp <= 0x2fa1f);

export class WordPiece {
  private vocab: Map<string, number>;
  readonly cls: number; readonly sep: number; readonly pad: number; readonly unk: number;
  private prefix: string; private maxChars: number; private lower: boolean;

  constructor(json: TokenizerJson) {
    this.vocab = new Map(Object.entries(json.model.vocab));
    this.prefix = json.model.continuing_subword_prefix ?? '##';
    this.maxChars = json.model.max_input_chars_per_word ?? 100;
    this.lower = json.normalizer?.lowercase ?? true;
    const id = (t: string) => { const v = this.vocab.get(t); if (v === undefined) throw new Error(`Tokenizer has no ${t}`); return v; }; // text-ok: for developers, a tokenizer file that isn't the right one
    this.cls = id('[CLS]'); this.sep = id('[SEP]'); this.pad = id('[PAD]'); this.unk = id(json.model.unk_token ?? '[UNK]');
  }

  /** BERT normalization: lowercase and strip accents, unless the tokenizer is cased. */
  private norm(ch: string) {
    return this.lower ? ch.toLowerCase().normalize('NFD').replace(/\p{Mn}/gu, '') : ch;
  }

  /**
   * BERT pre-tokenization: drop control characters, split on spaces, and make each punctuation
   * mark and CJK character a word of its own. Each word keeps its place in `text` (UTF-16 offsets).
   */
  private words(text: string): { w: string; start: number; end: number }[] {
    const out: { w: string; start: number; end: number }[] = [];
    let cur = '', cs = 0, ce = 0, i = 0;
    const flush = () => { if (cur) out.push({ w: cur, start: cs, end: ce }); cur = ''; };
    for (const ch of text) {
      const cp = ch.codePointAt(0)!, len = ch.length;
      if (cp === 0 || cp === 0xfffd || (/\p{C}/u.test(ch) && !/[\t\n\r]/.test(ch))) { i += len; continue; }
      if (/\s/u.test(ch)) flush();
      else if (isCjk(cp) || isPunct(cp)) { flush(); const n = this.norm(ch); if (n) out.push({ w: n, start: i, end: i + len }); }
      else { const n = this.norm(ch); if (n) { if (!cur) cs = i; cur += n; ce = i + len; } }
      i += len;
    }
    flush();
    return out;
  }

  /** Word pieces of one word: [id, offset in the word, length] each, or null if it can't be split. */
  private pieces(w: string): [number, number, number][] | null {
    if ([...w].length > this.maxChars) return null;
    const out: [number, number, number][] = [];
    let start = 0;
    while (start < w.length) {
      let end = w.length, found = -1;
      while (start < end) {
        const v = this.vocab.get((start > 0 ? this.prefix : '') + w.slice(start, end));
        if (v !== undefined) { found = v; break; }
        end--;
      }
      if (found < 0) return null;
      out.push([found, start, end - start]);
      start = end;
    }
    return out;
  }

  /** Token ids for `text`, wrapped in [CLS] … [SEP], at most `max` long. */
  encode(text: string, max = 256): number[] {
    return this.encodeWithOffsets(text, max).ids;
  }

  /**
   * Token ids with each token's [start, end) in `text` ([CLS] and [SEP] get [0, 0]), at most
   * `max` long, so a model's per-token answers can be mapped back onto the text.
   */
  encodeWithOffsets(text: string, max = 256): { ids: number[]; offsets: [number, number][] } {
    const ids = [this.cls], offsets: [number, number][] = [[0, 0]];
    for (const { w, start, end } of this.words(text)) {
      const ps = this.pieces(w);
      if (!ps) { ids.push(this.unk); offsets.push([start, end]); }
      else for (const [id, o, n] of ps) { ids.push(id); offsets.push(this.lower ? [Math.min(end, start + o), Math.min(end, start + o + n)] : [start + o, start + o + n]); }
      if (ids.length >= max - 1) break;
    }
    return { ids: [...ids.slice(0, max - 1), this.sep], offsets: [...offsets.slice(0, max - 1), [0, 0]] };
  }
}

// ---- Byte-level BPE -------------------------------------------------------------------------

/** GPT-2's map from bytes to printable characters, and back. */
function byteMaps() {
  const bs: number[] = [];
  for (let i = 33; i <= 126; i++) bs.push(i);
  for (let i = 161; i <= 172; i++) bs.push(i);
  for (let i = 174; i <= 255; i++) bs.push(i);
  const cs = [...bs];
  let n = 0;
  for (let b = 0; b < 256; b++) if (!bs.includes(b)) { bs.push(b); cs.push(256 + n++); }
  const enc: string[] = new Array(256), dec = new Map<string, number>();
  bs.forEach((b, i) => { enc[b] = String.fromCharCode(cs[i]); dec.set(String.fromCharCode(cs[i]), b); });
  return { enc, dec };
}

export class Bpe {
  private vocab: Map<string, number>;
  private byId: string[] = [];
  private ranks = new Map<string, number>();
  /** The split patterns, applied in turn: each cuts the pieces the one before made. */
  private splits: { re: RegExp; keepGaps: boolean }[];
  private ignoreMerges: boolean;
  private nfc: boolean;
  private special: Map<string, number>;
  private specialRe: RegExp;
  private bytes = byteMaps();
  private cache = new Map<string, number[]>();

  constructor(json: TokenizerJson) {
    this.vocab = new Map(Object.entries(json.model.vocab));
    for (const [k, v] of this.vocab) this.byId[v] = k;
    (json.model.merges ?? []).forEach((m, i) => this.ranks.set(Array.isArray(m) ? m.join(' ') : m, i));
    this.special = new Map((json.added_tokens ?? []).map((t) => [t.content, t.id]));
    for (const [k, v] of this.special) this.byId[v] = k;
    // A byte-level pre-tokenizer on its own (Alt Text's model) uses the standard GPT-2 pattern.
    const stages = (json.pre_tokenizer?.pretokenizers ?? []).filter((p) => p.type === 'Split' && p.pattern?.Regex);
    if (!stages.length && json.pre_tokenizer?.type === 'ByteLevel') stages.push({ type: 'Split', pattern: { Regex: "'s|'t|'re|'ve|'m|'ll|'d| ?\\p{L}+| ?\\p{N}+| ?[^\\s\\p{L}\\p{N}]+|\\s+(?!\\S)|\\s+" }, behavior: 'Removed', invert: true });
    if (!stages.length) throw new Error('Tokenizer has no split pattern.'); // text-ok: for developers, a tokenizer file that isn't the right one
    // Patterns may use a scoped flag group, (?i:…), which JavaScript writes differently.
    this.splits = stages.map((p) => ({
      re: new RegExp(p.pattern!.Regex!.replaceAll("(?i:'s|'t|'re|'ve|'m|'ll|'d)", "(?:'[sS]|'[tT]|'[rR][eE]|'[vV][eE]|'[mM]|'[lL][lL]|'[dD])"), 'gu'),
      // "Isolated" keeps the text between matches as pieces too; "Removed" + invert keeps only matches.
      keepGaps: p.behavior !== 'Removed',
    }));
    this.ignoreMerges = !!json.model.ignore_merges;
    const norm = json.normalizer;
    this.nfc = norm?.type === 'NFC' || !!norm?.normalizers?.some((n) => n.type === 'NFC');
    const esc = [...this.special.keys()].sort((a, b) => b.length - a.length).map((s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
    this.specialRe = new RegExp(`(${esc.join('|')})`);
  }

  id(token: string): number {
    const v = this.special.get(token) ?? this.vocab.get(token);
    if (v === undefined) throw new Error(`Tokenizer has no ${token}`); // text-ok: for developers, a tokenizer file that isn't the right one
    return v;
  }

  private bpe(word: string): number[] {
    const hit = this.cache.get(word);
    if (hit) return hit;
    if (this.ignoreMerges) { const whole = this.vocab.get(word); if (whole !== undefined) return [whole]; }
    let parts = [...word];
    for (;;) {
      let best = -1, rank = Infinity;
      for (let i = 0; i < parts.length - 1; i++) {
        const r = this.ranks.get(parts[i] + ' ' + parts[i + 1]);
        if (r !== undefined && r < rank) { rank = r; best = i; }
      }
      if (best < 0) break;
      const a = parts[best], b = parts[best + 1];
      const next: string[] = [];
      for (let i = 0; i < parts.length; i++) {
        if (i < parts.length - 1 && parts[i] === a && parts[i + 1] === b) { next.push(a + b); i++; } else next.push(parts[i]);
      }
      parts = next;
    }
    const ids = parts.map((p) => this.vocab.get(p) ?? 0);
    if (this.cache.size < 50_000) this.cache.set(word, ids);
    return ids;
  }

  /** Token ids. Special tokens written in the text (like <|im_start|>) become their ids. */
  encode(text: string): number[] {
    const ids: number[] = [];
    const utf8 = new TextEncoder();
    for (const part of (this.nfc ? text.normalize('NFC') : text).split(this.specialRe)) {
      if (!part) continue;
      const sp = this.special.get(part);
      if (sp !== undefined) { ids.push(sp); continue; }
      for (const w of this.words(part)) {
        const mapped = Array.from(utf8.encode(w), (b) => this.bytes.enc[b]).join('');
        ids.push(...this.bpe(mapped));
      }
    }
    return ids;
  }

  /** Token count for text, special-token markers counted as plain text. */
  count(text: string): number {
    return this.encodeText(text).length;
  }

  /** Ids for text with any special-token markers in it treated as plain text (a token counter's view). */
  encodeText(text: string): number[] {
    const ids: number[] = [];
    const utf8 = new TextEncoder();
    for (const w of this.words(this.nfc ? text.normalize('NFC') : text)) ids.push(...this.bpe(Array.from(utf8.encode(w), (b) => this.bytes.enc[b]).join('')));
    return ids;
  }

  /** The bytes a token stands for. */
  tokenBytes(id: number): Uint8Array {
    const t = this.byId[id];
    if (t === undefined) return new Uint8Array();
    if (this.special.has(t)) return new TextEncoder().encode(t);
    return Uint8Array.from([...t], (ch) => this.bytes.dec.get(ch) ?? 32);
  }

  /** Vocabulary size, special tokens included. */
  get size() { return this.byId.length; }

  /** The pre-tokenizer's pieces, each split pattern cutting the pieces of the one before. */
  private words(text: string): string[] {
    let pieces = [text];
    for (const { re, keepGaps } of this.splits) {
      const next: string[] = [];
      for (const p of pieces) {
        let at = 0;
        for (const m of p.matchAll(re)) {
          if (!m[0]) continue;
          if (keepGaps && m.index > at) next.push(p.slice(at, m.index));
          next.push(m[0]);
          at = m.index + m[0].length;
        }
        if (keepGaps && at < p.length) next.push(p.slice(at));
      }
      pieces = next;
    }
    return pieces;
  }

  /** Text for ids; special tokens are left out unless `keepSpecial`. Incomplete UTF-8 at the end is held back. */
  decode(ids: number[], keepSpecial = false): string {
    const bytes: number[] = [];
    for (const id of ids) {
      const t = this.byId[id];
      if (t === undefined) continue;
      if (this.special.has(t)) { if (keepSpecial) bytes.push(...new TextEncoder().encode(t)); continue; }
      for (const ch of t) bytes.push(this.bytes.dec.get(ch) ?? 32);
    }
    return new TextDecoder().decode(new Uint8Array(bytes));
  }
}

// ---- SentencePiece Unigram (Translate, TOOL-114) ----------------------------------------------
// The translation models' tokenizer: text split on whitespace, each word prefixed with "▁", then
// cut into the vocabulary pieces with the highest total score (Viterbi). Characters the
// vocabulary lacks become the unknown token. Their normalizer is empty, so none is applied.

interface UnigramJson {
  model: { type: string; vocab: [string, number][]; unk_id: number | null };
  added_tokens?: { id: number; content: string; special: boolean }[];
}

export class Unigram {
  private ids = new Map<string, number>();
  private scores: number[];
  private pieces: string[];
  private maxLen = 0;
  readonly unk: number;
  readonly eos: number;
  private special: Set<number>;

  constructor(json: UnigramJson) {
    if (json.model.type !== 'Unigram') throw new Error(`Expected a Unigram tokenizer, got ${json.model.type}`); // text-ok: for developers, a tokenizer file that isn't the right one
    this.pieces = json.model.vocab.map((v) => v[0]);
    this.scores = json.model.vocab.map((v) => v[1]);
    this.pieces.forEach((p, i) => { if (!this.ids.has(p)) this.ids.set(p, i); this.maxLen = Math.max(this.maxLen, [...p].length); });
    // The <unk> piece itself: some exported files give a wrong unk_id (the comma, in the translation
    // models), which would turn every unknown character into a comma.
    this.unk = this.ids.get('<unk>') ?? json.model.unk_id ?? 1;
    this.eos = this.ids.get('</s>') ?? 0;
    this.special = new Set((json.added_tokens ?? []).filter((t) => t.special).map((t) => t.id));
    // Below every real piece, so a known piece always wins; as in the reference implementation.
    // (A loop: spreading 65,000 scores into Math.min overflows the call stack in browsers.)
    let min = 0;
    for (const v of this.scores) if (v < min) min = v;
    this.unkScore = min - 10;
  }
  private unkScore: number;

  /** One "▁word": the best-scoring split into pieces. */
  private word(w: string): number[] {
    const chars = [...w];
    const n = chars.length;
    const best = new Float64Array(n + 1).fill(-Infinity);
    const from = new Int32Array(n + 1).fill(-1);
    const via = new Int32Array(n + 1).fill(-1);
    best[0] = 0;
    for (let i = 0; i < n; i++) {
      if (best[i] === -Infinity) continue;
      let s = '';
      let matched = false;
      for (let j = i; j < Math.min(n, i + this.maxLen); j++) {
        s += chars[j];
        const id = this.ids.get(s);
        if (id === undefined || this.special.has(id)) continue;
        if (j === i) matched = true;
        const score = best[i] + this.scores[id];
        if (score > best[j + 1]) { best[j + 1] = score; from[j + 1] = i; via[j + 1] = id; }
      }
      // A character the vocabulary doesn't have: one unknown token.
      if (!matched) {
        const score = best[i] + this.unkScore;
        if (score > best[i + 1]) { best[i + 1] = score; from[i + 1] = i; via[i + 1] = this.unk; }
      }
    }
    const out: number[] = [];
    for (let k = n; k > 0; k = from[k]) out.push(via[k]);
    out.reverse();
    // Neighbouring unknowns merge into one, as in the reference.
    return out.filter((id, i) => !(id === this.unk && out[i - 1] === this.unk));
  }

  /** Token ids for a text, ending with the end-of-sentence token. */
  encode(text: string): number[] {
    const ids: number[] = [];
    for (const w of text.split(/[\s\u200b-\u200d\u2060\ufeff]+/).filter(Boolean)) ids.push(...this.word(`▁${w}`));
    ids.push(this.eos);
    return ids;
  }

  decode(ids: number[]): string {
    return ids.filter((id) => !this.special.has(id) && id !== this.unk).map((id) => this.pieces[id] ?? '').join('').replace(/▁/g, ' ')
      .replace(/ +([.,!?;:%)\]}»”])/g, '$1').replace(/ {2,}/g, ' ').trim();
  }
}
