// Token Counter (TOOL-121): counts tokens off the main thread. Holds one tokenizer per family once
// its files are sent; each request counts plain text or chat messages for every loaded family,
// and returns token pieces (for coloring) for the one being shown.
import { Bpe } from './tokenizers';
import { chatTemplate, estimateChat, pieces, type Message } from './token-count';

type Loaded = { bpe: Bpe; template: ((m: Message[]) => string) | null };
const loaded = new Map<string, Loaded>();

export type Request =
  | { type: 'load'; id: string; tokenizer: string; config?: string }
  | { type: 'count'; seq: number; text?: string; messages?: Message[]; show?: string; limit: number };

export interface Count { id: string; tokens: number; estimated: boolean }
export type Reply =
  | { type: 'loaded'; id: string }
  | { type: 'counted'; seq: number; counts: Count[]; pieces: { text: string; ids: number[] }[]; shown: number }
  | { type: 'error'; id?: string; seq?: number; message: string };

self.onmessage = (e: MessageEvent<Request>) => {
  const r = e.data;
  try {
    if (r.type === 'load') {
      const bpe = new Bpe(JSON.parse(r.tokenizer));
      loaded.set(r.id, { bpe, template: r.config ? chatTemplate(JSON.parse(r.config)) : null });
      post({ type: 'loaded', id: r.id });
      return;
    }
    const counts: Count[] = [];
    let shownIds: number[] = [];
    let shownBpe: Bpe | null = null;
    for (const [id, t] of loaded) {
      let ids: number[] | null = null, tokens: number, estimated = false;
      if (r.messages) {
        if (t.template) { ids = t.bpe.encode(t.template(r.messages)); tokens = ids.length; } else { tokens = estimateChat(r.messages, (s) => t.bpe.count(s)); estimated = true; }
      } else { ids = t.bpe.encodeText(r.text ?? ''); tokens = ids.length; }
      counts.push({ id, tokens, estimated });
      if (id === r.show) {
        shownBpe = t.bpe;
        // Without a template, show the message texts' tokens one after another.
        shownIds = ids ?? (r.messages ?? []).flatMap((m) => t.bpe.encodeText(m.content));
      }
    }
    const cut = shownIds.slice(0, r.limit);
    post({ type: 'counted', seq: r.seq, counts, pieces: shownBpe ? pieces(cut, (i) => shownBpe!.tokenBytes(i)) : [], shown: cut.length });
  } catch (err) {
    post({ type: 'error', ...(r.type === 'load' ? { id: r.id } : { seq: r.seq }), message: (err as Error).message });
  }
};

function post(m: Reply) { (self as unknown as Worker).postMessage(m); }
