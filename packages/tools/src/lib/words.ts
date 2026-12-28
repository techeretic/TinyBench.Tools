// Words in any script. Chinese and Japanese are written without spaces, so there the browser finds the words;
// everywhere else a word is what stands between spaces. Hindi and Marathi vowels are marks (\p{M}), part of the word.

const NO_SPACES = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u;
/** Marks that open a bracket or a quotation go with the word after them. */
const OPENS = /^[\p{Ps}\p{Pi}]$/u;

let finder: Intl.Segmenter | undefined;
function segments(run: string): { index: number; segment: string; word: boolean }[] {
  if (typeof Intl.Segmenter === 'function') {
    finder ??= new Intl.Segmenter('zh', { granularity: 'word' });
    return [...finder.segment(run)].map((s) => ({ index: s.index, segment: s.segment, word: !!s.isWordLike }));
  }
  // An older browser: every character is a word.
  return [...run.matchAll(/[\p{L}\p{M}\p{N}]/gu)].map((m) => ({ index: m.index, segment: m[0], word: true }));
}

/** A word with the punctuation around it, and where it starts. */
export interface Span { index: number; text: string }

/** The pieces a text can be cut or wrapped at: what stands between spaces, and the words of Chinese and Japanese. */
export function spans(text: string): Span[] {
  const out: Span[] = [];
  for (const m of text.matchAll(/\S+/g)) {
    if (!NO_SPACES.test(m[0])) { out.push({ index: m.index, text: m[0] }); continue; }
    // Punctuation doesn't start a piece, unless it opens something.
    const cuts: number[] = [];
    let open = -1;
    for (const s of segments(m[0])) {
      if (s.word) { cuts.push(open < 0 ? s.index : open); open = -1; }
      else if (OPENS.test(s.segment)) { if (open < 0) open = s.index; } else open = -1;
    }
    if (!cuts.length) cuts.push(0);
    cuts[0] = 0;
    cuts.forEach((from, i) => out.push({ index: m.index + from, text: m[0].slice(from, cuts[i + 1]) }));
  }
  return out;
}

/** How many words a text has. */
export const countWords = (text: string) => (NO_SPACES.test(text) ? spans(text).length : (text.match(/\S+/g) ?? []).length);

/** The words of a text without the punctuation around them. */
export function wordsOf(text: string): string[] {
  // The joiners are part of some words in Hindi, Marathi and other languages of India.
  const runs = text.match(/[\p{L}\p{M}\p{N}'’‌‍-]+/gu) ?? [];
  return runs.flatMap((run) => (NO_SPACES.test(run) ? segments(run).filter((s) => s.word).map((s) => s.segment) : [run]));
}

/** Greedy lines of at most `width`, as `fits` measures them. A piece that is too long stays whole. */
export function wrapLines(text: string, fits: (line: string) => boolean): string[] {
  const lines: string[] = [];
  let start = 0, end = 0;
  const pieces = spans(text);
  pieces.forEach((p, i) => {
    const next = p.index + p.text.length;
    if (i && !fits(text.slice(start, next).replace(/\s+/g, ' '))) { lines.push(text.slice(start, end).replace(/\s+/g, ' ')); start = p.index; }
    else if (!i) start = p.index;
    end = next;
  });
  lines.push(text.slice(start, end).replace(/\s+/g, ' '));
  return lines;
}
