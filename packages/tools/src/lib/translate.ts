// Translate (TOOL-114): on-device translation with one small encoder-decoder model per language
// pair (Marian / OPUS-MT, exported to ONNX with a merged decoder), plus what's around it:
// language detection, splitting text into sentences, and keeping subtitles and Markdown intact.
// Generation takes the ONNX Runtime module as a parameter, so it runs in the browser worker and
// in Node (where it was checked against the reference implementation).
import type * as Ort from 'onnxruntime-web';

type OrtLike = Pick<typeof Ort, 'Tensor'>;
type Session = Pick<Ort.InferenceSession, 'run'>;

export type Lang = 'en' | 'es' | 'fr' | 'de' | 'hi' | 'ja';

/** Their names come from the browser (languageName in ../i18n). */
export const LANGS: Lang[] = ['en', 'es', 'fr', 'de', 'hi', 'ja'];

/** The pairs with a model. Others go through English. */
export const PAIRS = ['en-es', 'es-en', 'en-fr', 'fr-en', 'en-de', 'de-en', 'en-hi', 'hi-en', 'ja-en'] as const;
export type Pair = (typeof PAIRS)[number];
export const modelId = (p: Pair) => `mt-${p}-v1`;

/** The models to run, in order, to go from one language to another (null if there's no way). */
export function route(from: Lang, to: Lang): Pair[] | null {
  if (from === to) return [];
  const direct = `${from}-${to}` as Pair;
  if (PAIRS.includes(direct)) return [direct];
  const a = `${from}-en` as Pair, b = `en-${to}` as Pair;
  return PAIRS.includes(a) && PAIRS.includes(b) ? [a, b] : null;
}

/* ---------- Language detection ---------- */

/** Languages without a model that would be taken for one of ours: Portuguese for Spanish, Chinese for Japanese, Marathi for Hindi, Korean for English. */
export type NoModel = 'pt' | 'zh' | 'mr' | 'ko';


const STOP: Record<'en' | 'es' | 'fr' | 'de' | 'pt', string[]> = {
  en: ['the', 'and', 'is', 'are', 'of', 'to', 'in', 'that', 'it', 'you', 'with', 'for', 'this', 'was', 'have', 'on', 'not', 'be', 'we', 'they', 'as', 'do'],
  es: ['el', 'la', 'los', 'las', 'de', 'que', 'y', 'en', 'un', 'una', 'es', 'por', 'con', 'para', 'del', 'se', 'no', 'lo', 'como', 'pero', 'está'],
  fr: ['le', 'la', 'les', 'de', 'des', 'et', 'est', 'un', 'une', 'que', 'qui', 'dans', 'pour', 'pas', 'sur', 'avec', 'ce', 'il', 'nous', 'vous', 'du', 'au'],
  de: ['der', 'die', 'das', 'und', 'ist', 'nicht', 'ein', 'eine', 'zu', 'mit', 'den', 'von', 'sie', 'wir', 'ich', 'auf', 'für', 'dem', 'auch', 'es', 'sind'],
  pt: ['o', 'os', 'as', 'de', 'que', 'e', 'em', 'um', 'uma', 'é', 'por', 'com', 'para', 'do', 'da', 'dos', 'das', 'na', 'não', 'se', 'ao', 'mais', 'como', 'mas', 'está', 'são', 'você'],
};

const HINDI = new Set('है हैं और का की के को में से नहीं यह वह था थी थे कि पर हो एक'.split(' '));
const MARATHI = new Set('आहे आहेत आणि नाही नाहीत हा ही हे तो ती ते त्या होता होती होते मी आम्ही तुम्ही तुमचा तुमची तुमचे साठी मध्ये पण किंवा असे काय झाले'.split(' '));

/** The language of a text, from its script, then its most common little words. */
export function detect(text: string): Lang | NoModel | null {
  const sample = text.slice(0, 4000);
  const count = (re: RegExp) => (sample.match(re) ?? []).length;
  const letters = count(/\p{L}/gu);
  if (!letters) return null;
  const kana = count(/[぀-ヿ]/g), han = count(/[一-鿿]/g);
  // Japanese has kana in nearly every sentence. A few in a Chinese text are a name.
  if (kana > 0 && kana / (kana + han) > 0.05) return 'ja';
  if (han / letters > 0.3) return 'zh';
  if (count(/[가-힣]/g) / letters > 0.3) return 'ko';
  if (count(/[ऀ-ॿ]/g) / letters > 0.3) {
    const words = sample.match(/[\p{L}\p{M}]+/gu) ?? [];
    const of = (set: Set<string>) => words.filter((w) => set.has(w)).length;
    return of(MARATHI) + count(/ळ/g) > of(HINDI) ? 'mr' : 'hi';
  }
  const words = sample.toLowerCase().match(/\p{L}+/gu) ?? [];
  const score = (Object.keys(STOP) as (keyof typeof STOP)[]).map((l) => {
    const set = new Set(STOP[l]);
    return [l, words.filter((w) => set.has(w)).length] as const;
  });
  // Letters that only some of these languages use tip close calls.
  const bonus: Record<string, number> = { es: count(/[ñ¿¡]/g) * 3, fr: count(/[çœèêëàâîôû]/g), de: count(/[äöüß]/g) * 2, pt: count(/[ãõ]/g) * 3 + count(/[çâêô]/g), en: 0 };
  score.sort((a, b) => b[1] + bonus[b[0]] - (a[1] + bonus[a[0]]));
  return score[0][1] + bonus[score[0][0]] > 0 ? score[0][0] : 'en';
}

/* ---------- Splitting ---------- */

/**
 * Sentences (with the spaces after them), so each is translated on its own: the models are
 * trained on sentences and do badly on long passages. Short sentences are kept together.
 */
export function sentences(text: string, maxChars = 400): string[] {
  const raw = text.match(/[^.!?。！？\n]+(?:[.!?。！？]+["'”’)\]]*|\n|$)\s*/g) ?? [text];
  const out: string[] = [];
  for (const s of raw) {
    if (!s) continue;
    if (s.length > maxChars) {
      // A run-on sentence: cut at commas or spaces.
      let rest = s;
      while (rest.length > maxChars) {
        // After a comma if there's one far enough in, else after a space, else anywhere.
        const comma = rest.lastIndexOf(', ', maxChars - 2) + 2, space = rest.lastIndexOf(' ', maxChars - 1) + 1;
        const at = comma > maxChars / 2 ? comma : space > maxChars / 2 ? space : maxChars;
        out.push(rest.slice(0, at)); rest = rest.slice(at);
      }
      if (rest) out.push(rest);
    } else out.push(s);
  }
  return out;
}

/* ---------- Documents ---------- */

/** A document as pieces: text to translate, and text to keep as it is (code, markup, timing). */
export interface Piece { keep: boolean; text: string }

/** Plain text: every line's text is translated; line breaks and blank lines are kept. */
export function plainPieces(text: string): Piece[] {
  const out: Piece[] = [];
  for (const part of text.split(/(\n+)/)) {
    if (!part) continue;
    if (/^\n+$/.test(part)) { out.push({ keep: true, text: part }); continue; }
    const lead = part.match(/^\s*/)![0], trail = part.slice(part.trimEnd().length);
    if (lead) out.push({ keep: true, text: lead });
    if (part.trim()) out.push({ keep: false, text: part.trim() });
    if (trail && part.trim()) out.push({ keep: true, text: trail });
  }
  return out;
}

/**
 * Markdown: code blocks, inline code, link targets, HTML tags and line markers (headings, lists,
 * quotes, table pipes) are kept; the words are translated.
 */
export function markdownPieces(md: string): Piece[] {
  const out: Piece[] = [];
  const keep = (t: string) => { if (t) out.push({ keep: true, text: t }); };
  const lines = md.split('\n');
  let fence: string | null = null;
  lines.forEach((line, i) => {
    const nl = i < lines.length - 1 ? '\n' : '';
    const f = line.match(/^\s*(```+|~~~+)/);
    if (fence) { keep(line + nl); if (f && f[1][0] === fence[0] && f[1].length >= fence.length) fence = null; return; }
    if (f) { fence = f[1]; keep(line + nl); return; }
    if (/^\s*$/.test(line) || /^\s*([-*_]\s*){3,}$/.test(line) || /^\s*\|?[\s:|-]+\|[\s:|-]*$/.test(line) || /^ {4,}|^\t/.test(line)) { keep(line + nl); return; }
    const marker = line.match(/^(\s*(?:#{1,6}\s+|>\s?|[-*+]\s+(?:\[[ xX]\]\s+)?|\d+[.)]\s+)*)/)![0];
    keep(marker);
    // Inline: code spans, link and image targets, autolinks, HTML tags and table pipes are kept.
    const body = line.slice(marker.length);
    const re = /(`+[^`]*`+|\]\([^)]*\)|<[^>\s]+>|!\[|\[|\s*\|\s*)/g;
    let last = 0;
    for (const m of body.matchAll(re)) {
      const t = body.slice(last, m.index);
      if (t.trim()) out.push({ keep: false, text: t }); else keep(t);
      keep(m[0]);
      last = m.index! + m[0].length;
    }
    const t = body.slice(last);
    if (t.trim()) out.push({ keep: false, text: t }); else keep(t);
    keep(nl);
  });
  return out;
}

export interface Cue { head: string; text: string }

/**
 * Subtitles (.srt or .vtt): the cue numbers, timings, settings and header are kept exactly; each
 * cue's text is translated (its lines joined, then split again at about the same place).
 */
export function parseSubtitles(src: string): { cues: Cue[]; tail: string; eol: string } {
  const eol = src.includes('\r\n') ? '\r\n' : '\n';
  // Line breaks at the very end aren't part of the last cue (buildSubtitles puts them back).
  const blocks = src.replace(/\r\n/g, '\n').replace(/\n+$/, '').split(/\n{2,}/);
  const cues: Cue[] = [];
  let pending = '';
  for (const b of blocks) {
    const lines = b.split('\n');
    const t = lines.findIndex((l) => /-->/.test(l));
    if (t < 0) { pending += b + '\n\n'; continue; } // header, NOTE or STYLE blocks
    cues.push({ head: pending + lines.slice(0, t + 1).join('\n'), text: lines.slice(t + 1).join('\n') });
    pending = '';
  }
  return { cues, tail: pending.replace(/\n\n$/, ''), eol };
}

export function buildSubtitles(cues: Cue[], tail: string, eol: string, original: string): string {
  let s = cues.map((c) => (c.text ? `${c.head}\n${c.text}` : c.head)).join('\n\n');
  if (tail) s += `\n\n${tail}`;
  s += original.replace(/\r\n/g, '\n').match(/\n*$/)![0];
  return eol === '\n' ? s : s.replace(/\n/g, eol);
}

/** Splits a translated cue into as many lines as the original had, at spaces near the middle. */
export function relines(text: string, lines: number): string {
  if (lines <= 1 || !text.includes(' ')) return text;
  const words = text.split(' ');
  const per = text.length / lines;
  const out: string[] = [];
  let cur = '';
  for (const w of words) {
    if (cur && (cur.length + w.length / 2 > per) && out.length < lines - 1) { out.push(cur); cur = w; } else cur = cur ? `${cur} ${w}` : w;
  }
  out.push(cur);
  return out.join('\n');
}

/* ---------- Generation ---------- */

export interface MtConfig { layers: number; heads: number; headDim: number; start: number; eos: number; pad: number; vocab: number }

export function mtConfig(c: { decoder_layers: number; decoder_attention_heads: number; d_model: number; decoder_start_token_id: number; eos_token_id: number; pad_token_id: number; vocab_size: number }): MtConfig {
  return { layers: c.decoder_layers, heads: c.decoder_attention_heads, headDim: c.d_model / c.decoder_attention_heads, start: c.decoder_start_token_id, eos: c.eos_token_id, pad: c.pad_token_id, vocab: c.vocab_size };
}

const int64 = (ort: OrtLike, a: number[], dims: number[]) => new ort.Tensor('int64', BigInt64Array.from(a, (v) => BigInt(v)), dims);

/**
 * Translates one sentence's token ids (greedy: the most likely next token every step).
 * Returns the output token ids, without the start and end tokens.
 */
export async function translateIds(ort: OrtLike, encoder: Session, decoder: Session, cfg: MtConfig, ids: number[], opts: { maxNew?: number; onToken?: (id: number) => boolean | void | Promise<boolean | void> } = {}): Promise<number[]> {
  const n = ids.length;
  const mask = int64(ort, ids.map(() => 1), [1, n]);
  const enc = await encoder.run({ input_ids: int64(ort, ids, [1, n]), attention_mask: mask });
  const hidden = enc.last_hidden_state;
  const empty = () => new ort.Tensor('float32', new Float32Array(0), [1, cfg.heads, 0, cfg.headDim]);
  const past: Record<string, Ort.Tensor> = {};
  for (let l = 0; l < cfg.layers; l++) for (const w of ['decoder', 'encoder']) for (const kv of ['key', 'value']) past[`past_key_values.${l}.${w}.${kv}`] = empty();
  const out: number[] = [];
  // Translations are rarely much longer than the source; this stops a model that loops.
  const maxNew = opts.maxNew ?? Math.min(512, Math.round(n * 2.5) + 10);
  let token = cfg.start;
  for (let step = 0; step < maxNew; step++) {
    const r = await decoder.run({
      input_ids: int64(ort, [token], [1, 1]),
      encoder_hidden_states: hidden,
      encoder_attention_mask: mask,
      use_cache_branch: new ort.Tensor('bool', Uint8Array.of(step > 0 ? 1 : 0), [1]),
      ...past,
    });
    const logits = r.logits.data as Float32Array;
    const off = logits.length - cfg.vocab;
    let best = 0, bestV = -Infinity;
    for (let i = 0; i < cfg.vocab; i++) {
      if (i === cfg.pad) continue; // never generated
      const v = logits[off + i];
      if (v > bestV) { bestV = v; best = i; }
    }
    for (let l = 0; l < cfg.layers; l++) {
      for (const kv of ['key', 'value']) {
        past[`past_key_values.${l}.decoder.${kv}`] = r[`present.${l}.decoder.${kv}`];
        // The encoder's part of the cache is made on the first step and stays the same.
        if (step === 0) past[`past_key_values.${l}.encoder.${kv}`] = r[`present.${l}.encoder.${kv}`];
      }
    }
    if (best === cfg.eos) break;
    out.push(best);
    if ((await opts.onToken?.(best)) === false) break;
    token = best;
  }
  return out;
}
