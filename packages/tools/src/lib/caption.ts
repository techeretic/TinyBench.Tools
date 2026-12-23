// Alt Text (TOOL-116): describes images with a small vision-language model (an image encoder,
// a text encoder and a decoder that writes the answer). One image is encoded once and then
// asked several things: a one-line caption (the alt text), a detailed description, and the
// objects in it (the tags). Also the text clean-up that keeps alt text within its limit.
// No browser APIs: unit-tested in Node, and run natively against the reference implementation.
import { stripTags } from './strip-tags';
import type * as Ort from 'onnxruntime-web';

type OrtLike = Pick<typeof Ort, 'Tensor'>;
type Session = Pick<Ort.InferenceSession, 'run'>;

/** The model's questions for each kind of answer. */
export const TASKS = {
  caption: 'What does the image describe?',
  describe: 'Describe with a paragraph what is shown in the image.',
  objects: 'Locate the objects with category name in the image.',
  text: 'What is the text in the image?', // text-ok: a question for the model, which knows only English
} as const;
export type Task = keyof typeof TASKS;

/** The model sees a 768 × 768 picture. */
export const SIZE = 768;
const MEAN = [0.485, 0.456, 0.406], STD = [0.229, 0.224, 0.225];

/** RGBA pixels (SIZE × SIZE) to the model's input: channels first, normalized. */
export function pixelValues(rgba: Uint8ClampedArray | Uint8Array): Float32Array {
  const n = SIZE * SIZE;
  const out = new Float32Array(3 * n);
  for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) out[c * n + i] = (rgba[i * 4 + c] / 255 - MEAN[c]) / STD[c];
  return out;
}

export interface CaptionConfig { layers: number; heads: number; headDim: number; vocab: number; start: number; bos: number; eos: number; pad: number }

export function captionConfig(c: { text_config: { decoder_layers: number; decoder_attention_heads: number; d_model: number; vocab_size: number } }): CaptionConfig {
  const t = c.text_config;
  return { layers: t.decoder_layers, heads: t.decoder_attention_heads, headDim: t.d_model / t.decoder_attention_heads, vocab: t.vocab_size, start: 2, bos: 0, eos: 2, pad: 1 };
}

const int64 = (ort: OrtLike, a: number[], dims: number[]) => new ort.Tensor('int64', BigInt64Array.from(a, (v) => BigInt(v)), dims);

/** True if adding `next` would repeat a run of `n` tokens already written. */
export function repeatsNgram(out: number[], next: number, n = 3): boolean {
  if (out.length < n - 1) return false;
  const tail = out.slice(out.length - (n - 1));
  for (let i = 0; i + n - 1 < out.length; i++) {
    let same = true;
    for (let k = 0; k < n - 1; k++) if (out[i + k] !== tail[k]) { same = false; break; }
    if (same && out[i + n - 1] === next) return true;
  }
  return false;
}

export class Describer {
  private ort: OrtLike;
  private s: { vision: Session; embed: Session; encoder: Session; decoder: Session };
  /** Prompt text to token ids, with the start and end tokens. */
  private tok: { ids(text: string): number[] };
  private cfg: CaptionConfig;
  constructor(ort: OrtLike, s: Describer['s'], tok: Describer['tok'], cfg: CaptionConfig) {
    this.ort = ort; this.s = s; this.tok = tok; this.cfg = cfg;
  }

  /** The image's features; reuse them for every question about the same image. */
  async see(pixels: Float32Array): Promise<Ort.Tensor> {
    const r = await this.s.vision.run({ pixel_values: new this.ort.Tensor('float32', pixels, [1, 3, SIZE, SIZE]) });
    return r.image_features;
  }

  private async embed(ids: number[]): Promise<Ort.Tensor> {
    return (await this.s.embed.run({ input_ids: int64(this.ort, ids, [1, ids.length]) })).inputs_embeds;
  }

  /** The model's answer to `task` about an image, with its special tokens (for object lists). */
  async ask(image: Ort.Tensor, task: Task, maxNew = 96): Promise<number[]> {
    const { ort, cfg } = this;
    const prompt = await this.embed(this.tok.ids(TASKS[task]));
    const [, ni, d] = image.dims as number[];
    const np = (prompt.dims as number[])[1];
    const all = new Float32Array((ni + np) * d);
    all.set(image.data as Float32Array, 0);
    all.set(prompt.data as Float32Array, ni * d);
    const n = ni + np;
    const mask = int64(ort, new Array(n).fill(1), [1, n]);
    const hidden = (await this.s.encoder.run({ inputs_embeds: new ort.Tensor('float32', all, [1, n, d]), attention_mask: mask })).last_hidden_state;
    const empty = () => new ort.Tensor('float32', new Float32Array(0), [1, cfg.heads, 0, cfg.headDim]);
    const past: Record<string, Ort.Tensor> = {};
    for (let l = 0; l < cfg.layers; l++) for (const w of ['decoder', 'encoder']) for (const kv of ['key', 'value']) past[`past_key_values.${l}.${w}.${kv}`] = empty();
    const out: number[] = [];
    let token = cfg.start;
    for (let step = 0; step < maxNew; step++) {
      const r = await this.s.decoder.run({
        inputs_embeds: await this.embed([token]),
        encoder_hidden_states: hidden,
        encoder_attention_mask: mask,
        use_cache_branch: new ort.Tensor('bool', Uint8Array.of(step > 0 ? 1 : 0), [1]),
        ...past,
      });
      for (let l = 0; l < cfg.layers; l++) {
        for (const kv of ['key', 'value']) {
          past[`past_key_values.${l}.decoder.${kv}`] = r[`present.${l}.decoder.${kv}`];
          if (step === 0) past[`past_key_values.${l}.encoder.${kv}`] = r[`present.${l}.encoder.${kv}`];
        }
      }
      let best: number;
      if (step === 0) best = cfg.bos; // the model always starts its answer with <s>
      else {
        const logits = r.logits.data as Float32Array;
        const off = logits.length - cfg.vocab;
        best = cfg.eos;
        let bestV = -Infinity;
        for (let i = 0; i < cfg.vocab; i++) {
          if (i === cfg.pad || i === cfg.bos) continue;
          const v = logits[off + i];
          if (v > bestV && !repeatsNgram(out, i)) { bestV = v; best = i; }
        }
      }
      if (best === cfg.eos) break;
      if (step > 0) out.push(best);
      token = best;
    }
    return out;
  }
}

/* ---------- Answers to text ---------- */

/** Object names from an object-list answer ("dog<loc_76>…<loc_957>cat<loc_…>…"), deduplicated. */
export function objectNames(text: string): string[] {
  const names = text.split(/(?:<loc_\d+>)+/).map((s) => stripTags(s).trim().toLowerCase()).filter(Boolean);
  return [...new Set(names)];
}

/** Plain answer text: special tokens removed, spacing tidied. */
export const plain = (text: string) => stripTags(text).replace(/\s+/g, ' ').trim();

/** Most characters alt text should have: screen readers read it in one go. */
export const ALT_LIMIT = 125;

/**
 * A caption as alt text: no "an image of" lead-in (screen readers already say "image"), a
 * capital first letter, a full stop, and never more than `limit` characters: cut at a clause or
 * word boundary, not mid-word.
 */
export function altText(caption: string, limit = ALT_LIMIT): string {
  let t = plain(caption)
    .replace(/^(?:this is |there is )?(?:an? )?(?:close-up |close up )?(?:image|picture|photo|photograph|illustration) (?:of|showing|shows|that shows|with)\s+/i, '')
    .replace(/^the image (?:shows|is of|features|depicts)\s+/i, '');
  if (!t) return '';
  t = t[0].toUpperCase() + t.slice(1);
  if (!/[.!?]$/.test(t)) t += '.';
  if (t.length <= limit) return t;
  // The first sentence, if it fits.
  const first = t.match(/^.*?[.!?](?=\s|$)/)?.[0];
  if (first && first.length <= limit) return first;
  // Cut at a comma or before "with"/"and"/"in"/"on", else at a word, within the limit.
  const room = t.slice(0, limit - 1);
  const cuts = [room.lastIndexOf(', '), ...[' with ', ' and ', ' in ', ' on ', ' while ', ' that '].map((w) => room.lastIndexOf(w))].filter((i) => i > limit / 2);
  let cut = cuts.length ? Math.max(...cuts) : room.lastIndexOf(' ');
  if (cut < 1) cut = limit - 1;
  return room.slice(0, cut).replace(/[\s,;:]+$/, '') + '.';
}

const STOP = new Set(('a an the and or of in on at to with without from by for is are was were be been being has have had it its this that these those there here which who whom whose ' +
  'as into onto over under near next behind front top bottom left right side middle center background foreground image picture photo shown shows showing ' +
  'some several many few one two three four five other another each both very also can see seen appears looks looking up down out off while than then they them their his her he she ' +
  'color colored colors light dark white black red green blue yellow brown gray grey orange pink purple tan small large big long short tall little part edge corner area direction ' +
  'directly camera view close up line lines out sticking hanging pointed open closed visible something thing things way ' +
  'standing sitting lying looking walking holding wearing running playing facing smiling posing resting placed made covered filled').split(' '));

/** Simple singular for tag words: "dogs" → "dog", "puppies" → "puppy". */
const singular = (w: string) => (/ies$/.test(w) && w.length > 4 ? w.slice(0, -3) + 'y' : /(ss|us|is)$/.test(w) ? w : /[^s]s$/.test(w) && w.length > 3 ? w.slice(0, -1) : w);

/** Keyword tags: the objects found, then the description's most mentioned nouns-like words. */
export function tags(objects: string[], ...texts: string[]): string[] {
  const out: string[] = [];
  const add = (t: string) => { const v = t.trim().toLowerCase(); if (v && !out.includes(v)) out.push(v); };
  objects.forEach(add);
  const counts = new Map<string, number>();
  for (const raw of texts.join(' ').toLowerCase().replace(/'s\b/g, '').match(/[a-z][a-z-]+/g) ?? []) {
    // The model sometimes runs "the" into the next word ("thedog").
    const w = /^the[a-z]{3,}$/.test(raw) && !/^the(?:re|ir|m|se|ory|me|ater|rapy|rmal)/.test(raw) ? raw.slice(3) : raw;
    if (STOP.has(w) || w.length < 3) continue;
    const s = singular(w);
    counts.set(s, (counts.get(s) ?? 0) + 1);
  }
  [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10).forEach(([w]) => add(w));
  return out.slice(0, 12);
}

/** An <img> tag with the alt text, attribute-escaped. */
export function imgTag(src: string, alt: string): string {
  const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  return `<img src="${esc(src)}" alt="${esc(alt)}">`;
}

/** CSV with a header row; fields quoted when needed. */
export function toCsv(rows: { file: string; alt: string; description: string; tags: string[] }[]): string {
  const q = (s: string) => (/[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
  return ['file,alt,description,tags', ...rows.map((r) => [r.file, r.alt, r.description, r.tags.join('; ')].map(q).join(','))].join('\r\n') + '\r\n';
}
