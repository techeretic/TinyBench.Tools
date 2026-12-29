// Text step primitives (#53): what Text Cleaner and Case Converter do to a text, without their
// pages, so Make your own flow can run them on files. The tools import from here too, so a fix
// lands in both places. Pure functions, with no DOM.
import { stripTags } from './strip-tags';

/** What cleaning can do, in the order it is done. `dedupeCase` only counts with `dedupe`. */
export const CLEAN_OPS = ['html', 'quotes', 'spaces', 'trim', 'empty', 'dedupe', 'dedupeCase', 'sort', 'sortDesc', 'reverse'] as const;
export type CleanOp = (typeof CLEAN_OPS)[number];

const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });

/** The lines of `text` after the chosen clean-ups. Line ends become \n. */
export function cleanLines(text: string, on: ReadonlySet<string>): string[] {
  let whole = text.replace(/\r\n?/g, '\n');
  if (on.has('html')) whole = stripTags(whole);
  if (on.has('quotes')) whole = whole.replace(/[‘’‚‛]/g, "'").replace(/[“”„‟]/g, '"');
  let lines = whole.split('\n');
  if (on.has('spaces')) lines = lines.map((l) => l.replace(/[ \t]{2,}/g, ' '));
  if (on.has('trim')) lines = lines.map((l) => l.trim());
  if (on.has('empty')) lines = lines.filter((l) => l.trim());
  if (on.has('dedupe')) {
    const seen = new Set<string>();
    lines = lines.filter((l) => { const k = on.has('dedupeCase') ? l.toLowerCase() : l; if (seen.has(k) && l.trim()) return false; seen.add(k); return true; });
  }
  if (on.has('sort')) lines.sort(collator.compare);
  if (on.has('sortDesc')) lines.sort((a, b) => collator.compare(b, a));
  if (on.has('reverse')) lines.reverse();
  return lines;
}

export const sentenceCase = (s: string) => s.toLowerCase().replace(/(^\s*|[.!?]\s+)(\p{L})/gu, (_m, p, c) => p + c.toUpperCase());

export const CASES = ['upper', 'lower', 'sentence'] as const;
export type Case = (typeof CASES)[number];
export const changeCase = (text: string, to: Case) => (to === 'upper' ? text.toUpperCase() : to === 'lower' ? text.toLowerCase() : sentenceCase(text));
