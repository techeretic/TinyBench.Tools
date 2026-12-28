// Ask Your Documents (TOOL-112): splitting documents into passages, embedding them with a small
// sentence model, and finding the passages that match a question. Everything stays in memory.
// The pure parts (chunking, scoring, prompts) have no browser APIs and are unit-tested in Node.
import type { ModelSession } from './ai-runtime';
import type { WordPiece } from './tokenizers';
import { spans, wordsOf } from './words';

export interface Passage {
  doc: number;
  /** 1-based page for PDFs; for text files, the first line. */
  page?: number;
  line?: number;
  text: string;
}
export interface Hit { passage: Passage; score: number }

const WORDS = 120, OVERLAP = 30;

/**
 * Passages of about 120 words, overlapping by 30 so an answer that straddles two passages
 * is whole in one of them. Breaks are moved to the nearest sentence end when one is close.
 */
export function chunk(text: string, where: Omit<Passage, 'text'>, lineOffsets?: number[]): Passage[] {
  const words = spans(text);
  if (!words.length) return [];
  const out: Passage[] = [];
  let start = 0;
  while (start < words.length) {
    let end = Math.min(words.length, start + WORDS);
    if (end < words.length) {
      for (let k = end; k > end - 25 && k > start + 40; k--) if (/[.!?:;。！？：；।]["'”’」)\]]?$/.test(words[k - 1].text)) { end = k; break; }
    }
    const from = words[start].index, to = words[end - 1].index + words[end - 1].text.length;
    const p: Passage = { ...where, text: text.slice(from, to).replace(/\s+/g, ' ') };
    if (lineOffsets) p.line = lineAt(lineOffsets, from);
    out.push(p);
    if (end >= words.length) break;
    start = Math.max(start + 1, end - OVERLAP);
  }
  return out;
}

/** Start offsets of each line, for "line N" in text-file sources. */
export const lineStarts = (text: string) => [0, ...[...text.matchAll(/\n/g)].map((m) => m.index! + 1)];
function lineAt(starts: number[], offset: number) {
  let lo = 0, hi = starts.length - 1;
  while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (starts[mid] <= offset) lo = mid; else hi = mid - 1; }
  return lo + 1;
}

// ---- Scoring -------------------------------------------------------------------------------

const STOP = new Set('a an and are as at be but by can do does for from has have how i if in is it its of on or so than that the their there this to was were what when where which who why will with you your'.split(' '));
export const terms = (s: string) => [...new Set(wordsOf(s.toLowerCase()).map((w) => w.replace(/^['’-]+/, '')).filter((w) => !STOP.has(w) && w.length > 1))];

/**
 * Best passages for a question: cosine similarity of the embeddings, plus a small bonus for
 * the question's own words (names and numbers that embeddings blur), then the top `k`.
 */
export function rank(q: Float32Array, qText: string, passages: Passage[], vecs: Float32Array[], k = 5): Hit[] {
  const qt = terms(qText);
  const scored = passages.map((passage, i) => {
    const v = vecs[i];
    let dot = 0;
    for (let d = 0; d < q.length; d++) dot += q[d] * v[d];
    const lower = passage.text.toLowerCase();
    const words = qt.length ? qt.filter((t) => lower.includes(t)).length / qt.length : 0;
    return { passage, score: dot + 0.15 * words };
  });
  return scored.sort((a, b) => b.score - a.score).slice(0, k);
}

/** Splits text into plain and matched parts, for highlighting the question's words. */
export function highlight(text: string, query: string): { text: string; hit: boolean }[] {
  const t = terms(query).filter((w) => w.length > 2 || /[\p{Script=Han}\p{Script=Hangul}]/u.test(w)).map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  if (!t.length) return [{ text, hit: false }];
  // split() with a capture group puts the matches at the odd indexes.
  return text.split(new RegExp(`(${t.join('|')})`, 'giu')).map((part, i) => ({ text: part, hit: i % 2 === 1 })).filter((p) => p.text);
}

// ---- Prompts -------------------------------------------------------------------------------

export const SYSTEM = 'Answer the question using only the passages from the user’s documents. Be brief. If the passages do not contain the answer, reply: I couldn’t find that in your documents.';

/** Where a passage is from, for the model (the page says it in its own language). */
export const placeOf = (p: Passage, name: string) => `${name}${p.page ? `, page ${p.page}` : p.line ? `, line ${p.line}` : ''}`;

export function userPrompt(question: string, hits: Hit[], names: string[]) {
  const list = hits.map((h) => `- (${placeOf(h.passage, names[h.passage.doc])}) ${h.passage.text}`).join('\n');
  return `Passages:\n${list}\n\nQuestion: ${question}`;
}

// ---- Embedding (browser) -------------------------------------------------------------------

/** Mean-pooled, normalized sentence embeddings, in batches. */
export async function embed(session: ModelSession, tok: WordPiece, texts: string[], onProgress?: (done: number) => void, batch = 8): Promise<Float32Array[]> {
  const out: Float32Array[] = [];
  for (let i = 0; i < texts.length; i += batch) {
    const ids = texts.slice(i, i + batch).map((t) => tok.encode(t, 256));
    const B = ids.length, L = Math.max(...ids.map((x) => x.length));
    const inp = new BigInt64Array(B * L), mask = new BigInt64Array(B * L);
    ids.forEach((row, b) => row.forEach((id, j) => { inp[b * L + j] = BigInt(id); mask[b * L + j] = 1n; }));
    for (let j = 0; j < B * L; j++) if (!mask[j]) inp[j] = BigInt(tok.pad);
    const res = await session.run({
      input_ids: { type: 'int64', dims: [B, L], data: inp },
      attention_mask: { type: 'int64', dims: [B, L], data: mask },
      token_type_ids: { type: 'int64', dims: [B, L], data: new BigInt64Array(B * L) },
    });
    const h = res[session.outputs[0]].data as Float32Array, D = h.length / (B * L);
    ids.forEach((row, b) => {
      const v = new Float32Array(D);
      for (let j = 0; j < row.length; j++) for (let d = 0; d < D; d++) v[d] += h[(b * L + j) * D + d];
      let n = 0;
      for (let d = 0; d < D; d++) n += v[d] * v[d];
      n = Math.sqrt(n) || 1;
      for (let d = 0; d < D; d++) v[d] /= n;
      out.push(v);
    });
    onProgress?.(out.length);
  }
  return out;
}
