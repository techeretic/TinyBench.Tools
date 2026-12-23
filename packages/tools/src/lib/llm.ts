// A small on-device language model (TOOL-112): text generation with a key/value cache, for
// decoder-only models exported with the usual inputs (input_ids, attention_mask, position_ids,
// past_key_values.N.key/value) and outputs (logits, present.N.key/value).
// Takes the ONNX Runtime module as a parameter, so the same code runs in the browser worker
// and in Node (where it was checked against the real model).
import type * as Ort from 'onnxruntime-web';

type OrtLike = Pick<typeof Ort, 'Tensor'>;
type Session = Pick<Ort.InferenceSession, 'run'>;

export interface LlmConfig { layers: number; kvHeads: number; headDim: number; kvType: 'float32' | 'float16'; eos: number[] }

/** Model shape from its config.json; the cache type is float16 for half-precision exports. */
export function llmConfig(config: { num_hidden_layers: number; num_key_value_heads: number; hidden_size: number; num_attention_heads: number; head_dim?: number }, eos: number[], kvType: LlmConfig['kvType']): LlmConfig {
  return { layers: config.num_hidden_layers, kvHeads: config.num_key_value_heads, headDim: config.head_dim ?? config.hidden_size / config.num_attention_heads, kvType, eos };
}

export interface GenerateOptions {
  maxNew?: number;
  /** Penalty for repeating tokens already in the answer (1 = none). */
  repetition?: number;
  /** Called with every new token id. Return false to stop. */
  onToken?: (id: number) => boolean | void | Promise<boolean | void>;
  /** Tokens fed per step while reading the prompt: bounds the logits buffer. */
  chunk?: number;
}

const int64 = (ort: OrtLike, a: number[], dims: number[]) => new ort.Tensor('int64', BigInt64Array.from(a, (v) => BigInt(v)), dims);

/** Index of the largest logit in the last row, after the repetition penalty. */
function pick(logits: Float32Array | Uint16Array, vocab: number, row: number, seen: Set<number>, penalty: number): number {
  const off = row * vocab;
  const half = logits instanceof Uint16Array;
  let best = 0, bestV = -Infinity;
  for (let i = 0; i < vocab; i++) {
    let v = half ? f16(logits[off + i]) : logits[off + i];
    if (penalty !== 1 && seen.has(i)) v = v > 0 ? v / penalty : v * penalty;
    if (v > bestV) { bestV = v; best = i; }
  }
  return best;
}

/** A half-precision number (as its 16 bits) to a float. */
export function f16(h: number): number {
  const s = h & 0x8000 ? -1 : 1, e = (h >> 10) & 0x1f, m = h & 0x3ff;
  if (e === 0) return s * 2 ** -14 * (m / 1024);
  if (e === 31) return m ? NaN : s * Infinity;
  return s * 2 ** (e - 15) * (1 + m / 1024);
}

/**
 * Greedy generation (the model's most likely next token every step: steady, factual answers).
 * Returns the new token ids. Disposes the cache tensors it creates.
 */
export async function generate(ort: OrtLike, session: Session, cfg: LlmConfig, prompt: number[], opts: GenerateOptions = {}): Promise<number[]> {
  const maxNew = opts.maxNew ?? 512, chunk = opts.chunk ?? 128, penalty = opts.repetition ?? 1.1;
  const emptyData = () => (cfg.kvType === 'float16' ? new Uint16Array(0) : new Float32Array(0));
  let past: Record<string, Ort.Tensor> = {};
  for (let l = 0; l < cfg.layers; l++) {
    for (const kv of ['key', 'value']) past[`past_key_values.${l}.${kv}`] = new ort.Tensor(cfg.kvType, emptyData(), [1, cfg.kvHeads, 0, cfg.headDim]);
  }
  const dispose = (r: Record<string, Ort.Tensor>) => { for (const t of Object.values(r)) (t as { dispose?: () => void }).dispose?.(); };

  let pos = 0;
  const out: number[] = [];
  const seen = new Set<number>();
  let pending = prompt;
  try {
    for (;;) {
      // Feed the prompt in chunks, then one token at a time.
      const feed = pending.slice(0, chunk);
      pending = pending.slice(feed.length);
      const n = feed.length;
      const feeds: Record<string, Ort.Tensor> = {
        input_ids: int64(ort, feed, [1, n]),
        attention_mask: int64(ort, new Array(pos + n).fill(1), [1, pos + n]),
        position_ids: int64(ort, feed.map((_, i) => pos + i), [1, n]),
        ...past,
      };
      const res = await session.run(feeds);
      pos += n;
      const next: Record<string, Ort.Tensor> = {};
      for (let l = 0; l < cfg.layers; l++) {
        next[`past_key_values.${l}.key`] = res[`present.${l}.key`];
        next[`past_key_values.${l}.value`] = res[`present.${l}.value`];
      }
      dispose(past);
      past = next;
      if (pending.length) { (res.logits as { dispose?: () => void }).dispose?.(); continue; }

      const logits = res.logits;
      const data = (logits.location === 'cpu' ? logits.data : await logits.getData()) as Float32Array | Uint16Array;
      const vocab = logits.dims[2];
      const id = pick(data, vocab, logits.dims[1] - 1, seen, penalty);
      (logits as { dispose?: () => void }).dispose?.();
      if (cfg.eos.includes(id)) break;
      out.push(id);
      seen.add(id);
      if ((await opts.onToken?.(id)) === false || out.length >= maxNew) break;
      pending = [id];
    }
  } finally {
    dispose(past);
  }
  return out;
}

/** The chat prompt the model was trained on (system, then user, then the assistant's turn). */
export const chatPrompt = (system: string, user: string) =>
  `<|im_start|>system\n${system}<|im_end|>\n<|im_start|>user\n${user}<|im_end|>\n<|im_start|>assistant\n`;
