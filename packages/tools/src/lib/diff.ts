// Diffs (Diff Checker; Summarize & Rewrite's view of a change). LCS over lines or words.

import { spans } from './words';

export type Op = { t: ' ' | '+' | '-'; line: string; a?: number; b?: number };

/** Longest-common-subsequence diff of two lists. Null when they are too long together (more than about 5,000 each). */
export function diffLines(a: string[], b: string[]): Op[] | null {
  const n = a.length, m = b.length;
  if (n * m > 25_000_000) return null;
  const dp = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
  const ops: Op[] = [];
  let i = 0, j = 0;
  while (i < n && j < m) {
    if (a[i] === b[j]) { ops.push({ t: ' ', line: a[i], a: i + 1, b: j + 1 }); i++; j++; }
    else if (dp[i + 1][j] >= dp[i][j + 1]) { ops.push({ t: '-', line: a[i], a: i + 1 }); i++; }
    else { ops.push({ t: '+', line: b[j], b: j + 1 }); j++; }
  }
  while (i < n) { ops.push({ t: '-', line: a[i], a: i + 1 }); i++; }
  while (j < m) { ops.push({ t: '+', line: b[j], b: j + 1 }); j++; }
  return ops;
}

export interface Piece { t: ' ' | '+' | '-'; text: string }

/** Word diff: words and the spaces after them, with neighbouring changes merged. */
export function diffWords(before: string, after: string): Piece[] {
  const split = (s: string) => {
    const words = spans(s);
    if (!words.length) return s ? [s] : [];
    return [s.slice(0, words[0].index), ...words.map((w, i) => s.slice(w.index, words[i + 1]?.index))].filter(Boolean);
  };
  const a = split(before), b = split(after);
  const key = (w: string) => w.trimEnd();
  const ops = diffLines(a.map(key), b.map(key))?.map((o) => ({ ...o, line: o.t === '-' ? a[o.a! - 1] : b[o.b! - 1] })) // unchanged words keep the new text's spacing
    ?? [...a.map((w) => ({ t: '-' as const, line: w })), ...b.map((w) => ({ t: '+' as const, line: w }))];
  const out: Piece[] = [];
  for (const o of ops) {
    const last = out[out.length - 1];
    if (last && last.t === o.t) last.text += o.line; else out.push({ t: o.t, text: o.line });
  }
  return out;
}
