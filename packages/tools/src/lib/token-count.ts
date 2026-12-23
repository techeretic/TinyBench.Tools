// Token Counter (TOOL-121): which tokenizers, chat messages, context windows and cost. The
// tokenizers themselves are tokenizers.ts's byte-level BPE, run in token-count.worker.ts.
// No browser APIs: unit-tested.
import { Template } from '@huggingface/jinja';

export interface Family {
  /** Its generic name is a message of the tool (the exact published tokenizer is named by the model notice). */
  id: 'tok-200k-v1' | 'tok-100k-v1' | 'tok-152k-v1' | 'tok-131k-v1' | 'tok-128k-v1';
  /** How chat messages are wrapped: by the tokenizer's own chat template, or estimated. */
  chat: 'template' | 'estimate';
}

export const FAMILIES: Family[] = [
  { id: 'tok-200k-v1', chat: 'estimate' },
  { id: 'tok-100k-v1', chat: 'estimate' },
  { id: 'tok-152k-v1', chat: 'template' },
  { id: 'tok-131k-v1', chat: 'template' },
  { id: 'tok-128k-v1', chat: 'template' },
];

export const WINDOWS = [8_000, 32_000, 128_000, 200_000, 1_000_000];
export const windowLabel = (n: number) => (n >= 1_000_000 ? `${n / 1_000_000}M` : `${n / 1000}k`);

// ---- Chat messages ------------------------------------------------------------------------

export interface Message { role: string; content: string; name?: string }

/** What is wrong with the messages: a message of the tool. `number` is the place in the list. */
export class BadMessages extends Error {
  constructor(readonly key: 'notJson' | 'notList' | 'noRole' | 'badContent', readonly number = 0) { super(key); }
}

/**
 * Messages from JSON: an array of { role, content }, or an object with a `messages` array.
 * Content may be a string or a list of parts; text parts are joined, other parts are skipped
 * and counted in `skipped`.
 */
export function parseMessages(json: string): { messages: Message[]; skipped: number } {
  let data: unknown;
  try { data = JSON.parse(json); } catch { throw new BadMessages('notJson'); }
  const list = Array.isArray(data) ? data : (data as { messages?: unknown })?.messages;
  if (!Array.isArray(list)) throw new BadMessages('notList');
  let skipped = 0;
  const messages = list.map((m, i) => {
    if (!m || typeof m !== 'object' || typeof (m as Message).role !== 'string') throw new BadMessages('noRole', i + 1);
    const raw = (m as { content?: unknown }).content;
    let content = '';
    if (typeof raw === 'string') content = raw;
    else if (Array.isArray(raw)) {
      content = raw.map((p: unknown) => {
        if (typeof p === 'string') return p;
        const part = p as { type?: string; text?: unknown };
        if (typeof part?.text === 'string') return part.text;
        skipped++;
        return '';
      }).join('');
    } else if (raw != null) throw new BadMessages('badContent', i + 1);
    const name = (m as Message).name;
    return { role: (m as Message).role, content, ...(typeof name === 'string' ? { name } : {}) };
  });
  return { messages, skipped };
}

/** The chat template from a tokenizer_config.json, if it has one. */
export function chatTemplate(config: { chat_template?: string | { name: string; template: string }[]; bos_token?: unknown; eos_token?: unknown }) {
  const t = config.chat_template;
  const src = typeof t === 'string' ? t : t?.find((x) => x.name === 'default')?.template;
  if (!src) return null;
  const tok = (v: unknown) => (typeof v === 'string' ? v : (v as { content?: string } | undefined)?.content ?? '');
  const template = new Template(src);
  return (messages: Message[]) => template.render({
    messages, add_generation_prompt: true, bos_token: tok(config.bos_token), eos_token: tok(config.eos_token),
  });
}

/**
 * Tokens for messages where no chat template is published: each message's text, plus 3 for its
 * wrapper (1 more with a name), plus 3 that start the reply. The common published estimate.
 */
export function estimateChat(messages: Message[], count: (s: string) => number): number {
  return messages.reduce((n, m) => n + 3 + count(m.role) + count(m.content) + (m.name ? 1 + count(m.name) : 0), 3);
}

// ---- Showing tokens -----------------------------------------------------------------------

/**
 * Text pieces for tokens, for coloring: consecutive tokens whose bytes only make whole
 * characters together (one emoji split over several tokens) become one piece with their count.
 */
export function pieces(ids: number[], bytes: (id: number) => Uint8Array): { text: string; ids: number[] }[] {
  const out: { text: string; ids: number[] }[] = [];
  const dec = new TextDecoder('utf-8', { fatal: true });
  let buf: number[] = [], pending: number[] = [];
  for (const id of ids) {
    buf.push(...bytes(id)); pending.push(id);
    try {
      const text = dec.decode(new Uint8Array(buf));
      out.push({ text, ids: pending });
      buf = []; pending = [];
    } catch { /* an incomplete character: wait for the next token */ }
  }
  if (pending.length) out.push({ text: new TextDecoder().decode(new Uint8Array(buf)), ids: pending });
  return out;
}

// ---- Cost ---------------------------------------------------------------------------------

export interface Price { label: string; perMillion: number }

/** Cost of `tokens` at a price per million tokens. */
export const cost = (tokens: number, perMillion: number) => (tokens * perMillion) / 1_000_000;

/** With a point as the decimal sign: the page puts its own there. */
export function formatMoney(v: number): string {
  if (!Number.isFinite(v)) return '';
  if (v === 0) return '0';
  if (v < 0.01) return v.toPrecision(2);
  return v.toFixed(v < 1 ? 4 : 2);
}
