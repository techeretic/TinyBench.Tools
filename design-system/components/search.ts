/** What search finds, and in which order. The list is search.json (src/pages/[...lang]/search.json.ts). */
import type { ToolName } from './catalog';

/** One tool in search.json (src/pages/[...lang]/search.json.ts). */
export interface SearchItem extends ToolName {
  summary: string;
  keywords: string[];
  /** The English name, when the page's language has its own. */
  english?: string;
}

/** search.json: the tools, and the language's words for searchWords(). */
export interface SearchList { items: SearchItem[]; skip: string; same: string }
/** Everyday words of a language, from its `searchSkip` and `searchSame` messages (src/i18n/en/search.ts). */
export interface SearchWords {
  /** Words that say nothing about the tool: "make", "my", "to". */
  skip: Set<string>;
  /** Words that mean the same here: "smaller", "shrink", "reduce". */
  same: string[][];
}

/**
 * Text made simple for search: lower case, without Latin accents, so "contrasena" finds "contraseña",
 * and with one kind of apostrophe, so "d’un" finds "d'un".
 * Only U+0300–U+036F: removing every mark would break Hindi words.
 */
export const fold = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').normalize('NFC').replace(/’/g, "'").toLowerCase();

/** `skip` is words with spaces between them; `same` is groups of words, with a comma between the groups. */
export const searchWords = (skip: string, same: string): SearchWords => ({
  skip: new Set(fold(skip).split(/\s+/).filter(Boolean)),
  same: same.split(',').map((g) => fold(g).split(/\s+/).filter(Boolean)).filter((g) => g.length > 1),
});
const NONE: SearchWords = { skip: new Set(), same: [] };

const HAN = /\p{Script=Han}/u;
/** Korean, Hindi and Marathi put endings on words: "사진을" and "फोटोचे" are forms of "사진" and "फोटो". */
const ENDINGS = /[\p{Script=Hangul}\p{Script=Devanagari}]/u;
const formOf = (word: string, text: string) => ENDINGS.test(text) && text.length > (/\p{Script=Hangul}/u.test(text) ? 1 : 2) && word.startsWith(text);
/** The words of a text. Marks count as letters: Hindi vowel signs are marks. */
const split = (s: string) => fold(s).match(/[\p{L}\p{N}\p{M}]+/gu) ?? [];

/** The words of a query. Chinese has no spaces: the known words are cut out, and what is between them stays whole. */
function queryWords(q: string, words: SearchWords): string[] {
  const known = [...words.skip, ...words.same.flat()].filter((w) => HAN.test(w)).sort((a, b) => b.length - a.length);
  const all = split(q).flatMap((w) => {
    if (!HAN.test(w)) return [w];
    const out: string[] = [];
    for (const part of w.match(/\p{Script=Han}+|[^\p{Script=Han}]+/gu) ?? []) {
      let rest = '';
      for (let i = 0; i < part.length;) {
        const hit = known.find((k) => part.startsWith(k, i));
        if (!hit) { rest += part[i++]; continue; }
        if (rest) out.push(rest);
        rest = '';
        out.push(hit);
        i += hit.length;
      }
      if (rest) out.push(rest);
    }
    return out;
  });
  const useful = [...new Set(all)].filter((w) => !words.skip.has(w));
  return useful.length ? useful : all;
}

/** Does `word`, typed by someone, stand for `text`, a word of a tool? Starts count, so "compr" finds "compress". */
function stands(word: string, text: string): boolean {
  if (HAN.test(word)) return text.includes(word);
  if (text.startsWith(word)) return true;
  if (formOf(word, text)) return true;
  // "photos" finds "photo".
  return word.length > 3 && word.endsWith('s') && text === word.slice(0, -1);
}

/** Word by word, for "make pdf smaller": every word has to fit the tool. 0 when one doesn't. */
function byWord(t: SearchItem, groups: string[][]): number {
  const name = split(`${t.name} ${t.english ?? ''}`), keywords = split(t.keywords.join(' ')), summary = split(t.summary);
  const fits = (w: string) => (name.some((x) => stands(w, x)) ? 4 : keywords.some((x) => stands(w, x)) ? 3 : summary.some((x) => stands(w, x)) ? 1 : 0);
  let sum = 0;
  for (const [own, ...others] of groups) {
    // The word itself counts a little more than one that means the same.
    const best = Math.max(fits(own), ...others.map((w) => fits(w) * 0.9));
    if (!best) return 0;
    sum += best;
  }
  return sum;
}

/**
 * Rank tools for a query. The whole query first: name starts with it > name contains it (the English
 * name too) > search word > summary. Then tools that fit it word by word, the best fit first.
 * Empty query = popular first.
 */
export function searchTools(tools: SearchItem[], q: string, popular: string[] = [], words: SearchWords = NONE): SearchItem[] {
  const s = fold(q.trim());
  if (!s) return popular.map((slug) => tools.find((t) => t.slug === slug)).filter((t) => !!t);
  const groups = queryWords(q, words).map((w) => [w, ...words.same.filter((g) => g.some((x) => x === w || formOf(w, x))).flat().filter((x) => x !== w)]);
  const score = (t: SearchItem) => {
    const n = fold(t.name);
    if (n.startsWith(s)) return 0;
    if (n.includes(s) || (t.english && fold(t.english).includes(s))) return 1;
    if (t.keywords.some((k) => fold(k).startsWith(s))) return 2;
    if (fold(t.summary).includes(s)) return 3;
    const sum = groups.length ? byWord(t, groups) : 0;
    return sum ? 4 + 1 / sum : 9;
  };
  return tools.map((t) => [score(t), t] as const).filter(([sc]) => sc < 9).sort((a, b) => a[0] - b[0]).map(([, t]) => t).slice(0, 8);
}
