// Speech to text (TOOL-108): the pieces around an encoder-decoder speech-recognition model
// (80 log-mel bins, 30-second windows, byte-level tokens with timestamp tokens). Pure code, no
// DOM: it runs in speech.worker.ts, and in Node for checks. The ONNX Runtime module and the two
// sessions are passed in.

export const RATE = 16000;
export const WINDOW = 30 * RATE; // samples per window
const N_FFT = 400, HOP = 160, N_MELS = 80, FRAMES = 3000, BINS = N_FFT / 2 + 1;

// ---- Features: log-mel spectrogram ----------------------------------------------------------

const melOf = (hz: number) => (hz < 1000 ? (3 * hz) / 200 : 15 + (27 * Math.log(hz / 1000)) / Math.log(6.4));
const hzOf = (mel: number) => (mel < 15 ? (200 * mel) / 3 : 1000 * Math.exp(((mel - 15) * Math.log(6.4)) / 27));

let tables: { filters: Float32Array; cos: Float32Array; sin: Float32Array; win: Float32Array } | null = null;

function setup() {
  if (tables) return tables;
  // Mel filters (Slaney scale and area normalization), 0–8000 Hz.
  const filters = new Float32Array(N_MELS * BINS);
  const top = melOf(RATE / 2);
  const hz = Array.from({ length: N_MELS + 2 }, (_, i) => hzOf((top * i) / (N_MELS + 1)));
  for (let m = 0; m < N_MELS; m++) {
    const norm = 2 / (hz[m + 2] - hz[m]);
    for (let b = 0; b < BINS; b++) {
      const f = (b * RATE) / N_FFT;
      const w = Math.max(0, Math.min((f - hz[m]) / (hz[m + 1] - hz[m]), (hz[m + 2] - f) / (hz[m + 2] - hz[m + 1])));
      filters[m * BINS + b] = w * norm;
    }
  }
  const cos = new Float32Array(BINS * N_FFT), sin = new Float32Array(BINS * N_FFT);
  for (let k = 0; k < BINS; k++) for (let n = 0; n < N_FFT; n++) {
    const a = (2 * Math.PI * k * n) / N_FFT;
    cos[k * N_FFT + n] = Math.cos(a); sin[k * N_FFT + n] = Math.sin(a);
  }
  const win = Float32Array.from({ length: N_FFT }, (_, n) => 0.5 - 0.5 * Math.cos((2 * Math.PI * n) / N_FFT));
  return (tables = { filters, cos, sin, win });
}

/** 30 s of 16 kHz audio (shorter is padded with silence) → [80 × 3000] log-mel features. */
export function logMel(audio: Float32Array): Float32Array {
  const { filters, cos, sin, win } = setup();
  const x = new Float32Array(WINDOW + N_FFT);
  const src = audio.subarray(0, WINDOW);
  x.set(src, N_FFT / 2);
  // Reflect padding at both ends (the window is centered on each frame).
  for (let i = 1; i <= N_FFT / 2; i++) {
    x[N_FFT / 2 - i] = src[i] ?? 0;
    x[N_FFT / 2 + WINDOW - 1 + i] = WINDOW - 1 - i >= 0 && WINDOW - 1 - i < src.length ? src[WINDOW - 1 - i] : 0;
  }
  const out = new Float32Array(N_MELS * FRAMES);
  const frame = new Float32Array(N_FFT), power = new Float32Array(BINS);
  let max = -Infinity;
  for (let t = 0; t < FRAMES; t++) {
    const o = t * HOP;
    for (let n = 0; n < N_FFT; n++) frame[n] = x[o + n] * win[n];
    for (let k = 0; k < BINS; k++) {
      let re = 0, im = 0;
      const r = k * N_FFT;
      for (let n = 0; n < N_FFT; n++) { re += frame[n] * cos[r + n]; im -= frame[n] * sin[r + n]; }
      power[k] = re * re + im * im;
    }
    for (let m = 0; m < N_MELS; m++) {
      let s = 0;
      const r = m * BINS;
      for (let k = 0; k < BINS; k++) s += filters[r + k] * power[k];
      const v = Math.log10(Math.max(s, 1e-10));
      out[m * FRAMES + t] = v;
      if (v > max) max = v;
    }
  }
  for (let i = 0; i < out.length; i++) out[i] = (Math.max(out[i], max - 8) + 4) / 4;
  return out;
}

// ---- Tokens ---------------------------------------------------------------------------------

export interface Vocab {
  /** id → token text (byte-level characters). */
  tokens: string[];
  eot: number;
  sot: number;
  noTimestamps: number;
  timestampBegin: number;
  translate: number;
  transcribe: number;
  /** Language code (e.g. "en") → token id. */
  languages: Map<string, number>;
  /** The "no speech" token, when the vocabulary has one. */
  noSpeech: number;
  suppress: number[];
  beginSuppress: number[];
  maxInitialTimestamp: number;
}

/** From the model's tokenizer.json and generation_config.json. */
export function makeVocab(tokenizer: { model: { vocab: Record<string, number> }; added_tokens: { id: number; content: string }[] }, gen: Record<string, unknown>): Vocab {
  const tokens: string[] = [];
  for (const [t, id] of Object.entries(tokenizer.model.vocab)) tokens[id] = t;
  for (const a of tokenizer.added_tokens) tokens[a.id] = a.content;
  const langs = new Map<string, number>();
  for (const [t, id] of Object.entries(gen.lang_to_id as Record<string, number>)) langs.set(t.slice(2, -2), id);
  const task = gen.task_to_id as Record<string, number>;
  const noTimestamps = gen.no_timestamps_token_id as number;
  return {
    tokens,
    eot: gen.eos_token_id as number,
    sot: gen.decoder_start_token_id as number,
    noTimestamps,
    timestampBegin: noTimestamps + 1,
    translate: task.translate,
    transcribe: task.transcribe,
    languages: langs,
    noSpeech: Math.max(tokens.indexOf('<|nospeech|>'), tokens.indexOf('<|nocaptions|>')),
    suppress: (gen.suppress_tokens as number[]) ?? [],
    beginSuppress: (gen.begin_suppress_tokens as number[]) ?? [],
    maxInitialTimestamp: (gen.max_initial_timestamp_index as number) ?? 50,
  };
}

let byteOf: Map<string, number> | null = null;
/** Byte-level tokens map each byte to a printable character; this undoes that. */
function byteDecoder() {
  if (byteOf) return byteOf;
  const bs: number[] = [];
  for (let b = 33; b <= 126; b++) bs.push(b);
  for (let b = 161; b <= 172; b++) bs.push(b);
  for (let b = 174; b <= 255; b++) bs.push(b);
  const cs = [...bs];
  let n = 0;
  for (let b = 0; b < 256; b++) if (!bs.includes(b)) { bs.push(b); cs.push(256 + n++); }
  byteOf = new Map(bs.map((b, i) => [String.fromCharCode(cs[i]), b]));
  return byteOf;
}

const utf8 = new TextDecoder();

/** Text tokens → text. Special and timestamp tokens are skipped. */
export function decodeText(v: Vocab, ids: number[]): string {
  const map = byteDecoder();
  const bytes: number[] = [];
  for (const id of ids) {
    if (id >= v.eot) continue;
    for (const ch of v.tokens[id] ?? '') { const b = map.get(ch); if (b !== undefined) bytes.push(b); }
  }
  return utf8.decode(new Uint8Array(bytes));
}

// ---- Decoding -------------------------------------------------------------------------------

/** The bits of ONNX Runtime this code uses (so tests can run it with the Node build). */
export interface OrtLike {
  Tensor: new (type: string, data: unknown, dims: number[]) => { data: unknown; dims: readonly number[] };
}
export interface SessionLike {
  inputNames: readonly string[];
  outputNames: readonly string[];
  run(feeds: Record<string, unknown>): Promise<Record<string, { data: unknown; dims: readonly number[] }>>;
}

export interface Segment { start: number; end: number; text: string }

export interface Options {
  /** Language code, or undefined to detect it. */
  language?: string;
  task: 'transcribe' | 'translate';
}

export class SpeechModel {
  private layers: number;
  private heads: number;
  private headDim: number;
  private ort: OrtLike;
  private encoder: SessionLike;
  private decoder: SessionLike;
  readonly vocab: Vocab;
  constructor(ort: OrtLike, encoder: SessionLike, decoder: SessionLike, vocab: Vocab, dims: { layers: number; heads: number; dModel: number }) {
    this.ort = ort; this.encoder = encoder; this.decoder = decoder; this.vocab = vocab;
    this.layers = dims.layers;
    this.heads = dims.heads;
    this.headDim = dims.dModel / dims.heads;
  }

  private async encode(audio: Float32Array) {
    const mel = logMel(audio);
    const out = await this.encoder.run({ [this.encoder.inputNames[0]]: new this.ort.Tensor('float32', mel, [1, N_MELS, FRAMES]) });
    return out[this.encoder.outputNames[0]];
  }

  private emptyPast() {
    const feeds: Record<string, unknown> = {};
    for (let i = 0; i < this.layers; i++) for (const a of ['decoder', 'encoder']) for (const b of ['key', 'value']) {
      feeds[`past_key_values.${i}.${a}.${b}`] = new this.ort.Tensor('float32', new Float32Array(0), [1, this.heads, 0, this.headDim]);
    }
    return feeds;
  }

  /** Runs the decoder on `ids` with the cache in `past`; returns the last position's logits and the new cache. */
  private async step(hidden: unknown, ids: number[], past: Record<string, unknown>, first: boolean) {
    const feeds: Record<string, unknown> = {
      input_ids: new this.ort.Tensor('int64', BigInt64Array.from(ids.map(BigInt)), [1, ids.length]),
      encoder_hidden_states: hidden,
      ...past,
    };
    if (this.decoder.inputNames.includes('use_cache_branch')) feeds.use_cache_branch = new this.ort.Tensor('bool', [!first], [1]);
    const out = await this.decoder.run(feeds);
    const logits = out.logits;
    const V = logits.dims[2];
    const all = logits.data as Float32Array;
    const last = all.slice((ids.length - 1) * V, ids.length * V);
    const head = first ? all.slice(0, V) : null; // logits right after the start token
    const next: Record<string, unknown> = {};
    for (let i = 0; i < this.layers; i++) for (const b of ['key', 'value']) {
      next[`past_key_values.${i}.decoder.${b}`] = out[`present.${i}.decoder.${b}`];
      // The cross-attention cache is computed on the first step only; later steps pass it back.
      next[`past_key_values.${i}.encoder.${b}`] = first ? out[`present.${i}.encoder.${b}`] : past[`past_key_values.${i}.encoder.${b}`];
    }
    return { logits: last, head, past: next };
  }

  /** The most likely language of 30 s of audio, as a code like "en". */
  async detectLanguage(audio: Float32Array): Promise<string> {
    const hidden = await this.encode(audio);
    const { logits } = await this.step(hidden, [this.vocab.sot], this.emptyPast(), true);
    let best = '', bestScore = -Infinity;
    for (const [code, id] of this.vocab.languages) if (logits[id] > bestScore) { bestScore = logits[id]; best = code; }
    return best;
  }

  /**
   * One window: decodes up to 30 s of audio starting at `offset` seconds into timed segments.
   * Returns where the next window should start (after the last complete segment).
   */
  async window(audio: Float32Array, offset: number, opts: Options & { language: string }): Promise<{ segments: Segment[]; consumed: number }> {
    const v = this.vocab;
    const length0 = Math.min(audio.length, WINDOW) / RATE;
    // Near-silence (below about -54 dBFS): nothing to hear, and these models tend to invent a
    // "thank you" for silence. Skip it without running the model.
    if (rms(audio.subarray(0, WINDOW)) < 0.002) return { segments: [], consumed: length0 };
    const hidden = await this.encode(audio);
    const lang = v.languages.get(opts.language) ?? v.languages.get('en')!;
    const prompt = [v.sot, lang, opts.task === 'translate' ? v.translate : v.transcribe];
    const tokens: number[] = [];
    const length = Math.min(audio.length, WINDOW) / RATE;
    let { logits, head, past } = await this.step(hidden, prompt, this.emptyPast(), true);
    const noSpeech = v.noSpeech >= 0 && head ? Math.exp(logSoftmax(head)[v.noSpeech]) : 0;
    let logprob = 0;
    const maxTokens = 224;
    for (let i = 0; i < maxTokens; i++) {
      this.applyRules(logits, tokens, i === 0, audio.length);
      const id = argmax(logits);
      logprob += logSoftmax(logits)[id];
      if (id === v.eot) break;
      tokens.push(id);
      ({ logits, past } = await this.step(hidden, [id], past, false));
    }
    // Silence, music or applause: the model is unsure and says there's no speech. Skip the window.
    const avg = logprob / (tokens.length + 1);
    if (noSpeech > 0.6 && avg < -1) return { segments: [], consumed: length };
    const r = this.toSegments(tokens, offset, length);
    // A window that repeats itself is a loop, not speech: keep one copy and move a whole window on.
    const texts = r.segments.map((x) => x.text.toLowerCase());
    const repeats = texts.length - new Set(texts).size;
    if (repeats >= 2 && repeats >= texts.length / 2) {
      const seen = new Set<string>();
      return { segments: r.segments.filter((x) => !seen.has(x.text.toLowerCase()) && seen.add(x.text.toLowerCase())), consumed: length };
    }
    return r;
  }

  /** Token rules for timestamped decoding (they keep timestamps paired and in order). */
  private applyRules(logits: Float32Array, tokens: number[], first: boolean, samples: number) {
    const v = this.vocab;
    const tb = v.timestampBegin;
    for (const id of v.suppress) logits[id] = -Infinity;
    logits[v.noTimestamps] = -Infinity;
    if (first) for (const id of v.beginSuppress) logits[id] = -Infinity;
    const lastTs = tokens.length >= 1 && tokens[tokens.length - 1] >= tb;
    const penultTs = tokens.length < 2 || tokens[tokens.length - 2] >= tb;
    if (lastTs) {
      if (penultTs) for (let i = tb; i < logits.length; i++) logits[i] = -Infinity; // a pair just closed: text next
      else for (let i = 0; i < v.eot; i++) logits[i] = -Infinity; // an open timestamp: another timestamp (or end) next
    }
    const stamps = tokens.filter((t) => t >= tb);
    if (stamps.length) {
      // Timestamps never go backwards (and a closing one must move forward).
      const floor = lastTs && !penultTs ? stamps[stamps.length - 1] : stamps[stamps.length - 1] + 1;
      for (let i = tb; i < Math.min(floor, logits.length); i++) logits[i] = -Infinity;
    }
    if (first) {
      for (let i = 0; i < tb; i++) logits[i] = -Infinity; // start with a timestamp
      for (let i = tb + v.maxInitialTimestamp + 1; i < logits.length; i++) logits[i] = -Infinity;
    }
    // No timestamps past the end of the audio in this window.
    const lastAllowed = tb + Math.ceil(Math.min(samples, WINDOW) / RATE / 0.02);
    for (let i = lastAllowed + 1; i < logits.length; i++) logits[i] = -Infinity;
    // If timestamps together are likelier than any single text token, pick a timestamp.
    const lp = logSoftmax(logits);
    let tsSum = -Infinity, textMax = -Infinity;
    for (let i = 0; i < lp.length; i++) {
      if (i >= tb) tsSum = logAdd(tsSum, lp[i]);
      else if (lp[i] > textMax) textMax = lp[i];
    }
    if (tsSum > textMax) for (let i = 0; i < tb; i++) logits[i] = -Infinity;
  }

  private toSegments(tokens: number[], offset: number, length: number): { segments: Segment[]; consumed: number } {
    const tb = this.vocab.timestampBegin;
    const t = (id: number) => (id - tb) * 0.02;
    const segments: Segment[] = [];
    let start: number | null = null;
    let text: number[] = [];
    let lastEnd = 0;
    for (const id of tokens) {
      if (id >= tb) {
        if (start === null) { start = t(id); text = []; }
        else {
          const s = decodeText(this.vocab, text).trim();
          if (s) segments.push({ start: offset + start, end: offset + t(id), text: s });
          lastEnd = t(id);
          start = null;
        }
      } else if (start !== null) text.push(id);
    }
    // A segment left open at the window's end: either the speech runs on (start the next window
    // at its start), or the model marked a single final timestamp (the window is done).
    const singleEnd = tokens.length >= 1 && tokens[tokens.length - 1] >= tb && (tokens.length < 2 || tokens[tokens.length - 2] < tb);
    let consumed = length;
    if (start !== null && !singleEnd && lastEnd > 0) consumed = lastEnd;
    else if (start !== null && text.length && !singleEnd) {
      // No complete segment at all: keep what was heard so nothing is lost.
      const s = decodeText(this.vocab, text).trim();
      if (s) segments.push({ start: offset + start, end: offset + length, text: s });
    }
    if (consumed < 1) consumed = length; // always move forward
    return { segments, consumed };
  }
}

function rms(a: Float32Array) { let s = 0; for (const x of a) s += x * x; return Math.sqrt(s / Math.max(1, a.length)); }
const argmax = (a: Float32Array) => { let b = 0; for (let i = 1; i < a.length; i++) if (a[i] > a[b]) b = i; return b; };
function logSoftmax(a: Float32Array) {
  let m = -Infinity; for (const x of a) if (x > m) m = x;
  let s = 0; for (const x of a) s += Math.exp(x - m);
  const l = Math.log(s) + m;
  return a.map((x) => x - l);
}
const logAdd = (a: number, b: number) => (a === -Infinity ? b : b === -Infinity ? a : Math.max(a, b) + Math.log1p(Math.exp(-Math.abs(a - b))));

// ---- Output formats -------------------------------------------------------------------------

const pad = (n: number, w = 2) => String(Math.floor(n)).padStart(w, '0');
/** 3725.5 → "01:02:05.500" (sep "." for VTT, "," for SRT). */
export function clock(s: number, sep = '.', hours = true): string {
  const ms = Math.round(s * 1000);
  const h = Math.floor(ms / 3_600_000), m = Math.floor((ms / 60_000) % 60), sec = Math.floor((ms / 1000) % 60);
  return `${hours || h ? pad(h) + ':' : ''}${pad(m)}:${pad(sec)}${sep}${pad(ms % 1000, 3)}`;
}
const short = (s: number) => { const t = Math.floor(s); const h = Math.floor(t / 3600); return `${h ? h + ':' + pad((t / 60) % 60) : Math.floor(t / 60)}:${pad(t % 60)}`; };

export const toText = (segs: Segment[]) => segs.map((s) => s.text).join(' ').replace(/\s+/g, ' ').trim() + '\n';
export const toMarkdown = (segs: Segment[], title = 'Transcript') => `# ${title}\n\n` + segs.map((s) => `**[${short(s.start)}]** ${s.text}`).join('\n\n') + '\n';
export const toSrt = (segs: Segment[]) => segs.map((s, i) => `${i + 1}\n${clock(s.start, ',')} --> ${clock(s.end, ',')}\n${s.text}\n`).join('\n');
export const toVtt = (segs: Segment[]) => 'WEBVTT\n\n' + segs.map((s) => `${clock(s.start)} --> ${clock(s.end)}\n${s.text}\n`).join('\n');
export { short as shortTime };

/** Languages the models know, by code, most-spoken first (the models' own order). */
export const LANGUAGES = ['en', 'zh', 'de', 'es', 'ru', 'ko', 'fr', 'ja', 'pt', 'tr', 'pl', 'ca', 'nl', 'ar', 'sv', 'it', 'id', 'hi', 'fi', 'vi', 'he', 'uk', 'el', 'ms', 'cs', 'ro', 'da', 'hu', 'ta', 'no', 'th', 'ur', 'hr', 'bg', 'lt', 'la', 'mi', 'ml', 'cy', 'sk', 'te', 'fa', 'lv', 'bn', 'sr', 'az', 'sl', 'kn', 'et', 'mk', 'br', 'eu', 'is', 'hy', 'ne', 'mn', 'bs', 'kk', 'sq', 'sw', 'gl', 'mr', 'pa', 'si', 'km', 'sn', 'yo', 'so', 'af', 'oc', 'ka', 'be', 'tg', 'sd', 'gu', 'am', 'yi', 'lo', 'uz', 'fo', 'ht', 'ps', 'tk', 'nn', 'mt', 'sa', 'lb', 'my', 'bo', 'tl', 'mg', 'as', 'tt', 'haw', 'ln', 'ha', 'ba', 'jw', 'su'];

/** A language code's name in English ("jw" is the models' code for Javanese). */
export function languageName(code: string): string {
  try { return new Intl.DisplayNames(['en'], { type: 'language' }).of(code === 'jw' ? 'jv' : code) ?? code; } catch { return code; }
}
