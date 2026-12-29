// Flows in every language: the words a ready-made flow starts with (its name, "CONFIDENTIAL",
// "-merged" after a file's name) are written in the page's language, but saved, exported and shared
// in English with an id. So a flow made on a Spanish page opens in German with German words, and
// one from before the ids, or with words a person typed, keeps exactly what is in it.
import { messages } from '../i18n';
import en from '../i18n/en/flow-builder';

export const tf = messages('flow-builder', en);

/** Ready-made words by id: how they are saved, and how the page's language writes them. */
export type Words = Record<string, { en: string; own: () => string }>;

/** Ready-made words as a page that only lists flows needs them: how each is saved, and how this language writes it. */
export const readyWords = (words: Words): Record<string, { en: string; own: string }> =>
  Object.fromEntries(Object.entries(words).map(([id, w]) => [id, { en: w.en, own: w.own() }]));

/** The words as saved: in English with their id when they are ready-made, else as they are. */
export function saveWords(words: Words, text: string): { text: string; id?: string } {
  const id = Object.keys(words).find((k) => words[k].own() === text);
  return id ? { text: words[id].en, id } : { text };
}

/** Saved words in the page's language. An id counts only with its own text: someone may have edited the file. */
export const openWords = (words: Words, text: string, id: unknown): string =>
  typeof id === 'string' && Object.hasOwn(words, id) && words[id].en === text ? words[id].own() : text;

/**
 * Saved flows, checked by `parse`; what isn't one is left out. A name is what tells them apart, so
 * a ready-made one stays in English when another flow has its translation as a name.
 */
export function openSaved<R extends { name: string }>(list: unknown, parse: (raw: unknown) => R): R[] {
  if (!Array.isArray(list)) return [];
  const flows = list.flatMap((raw) => { try { return [{ raw, r: parse(raw) }]; } catch { return []; } });
  const count = (name: string) => flows.filter((f) => f.r.name.toLowerCase() === name.toLowerCase()).length;
  return flows.map(({ raw, r }) => (raw.nameId && typeof raw.name === 'string' && count(r.name) > 1 ? { ...r, name: raw.name.slice(0, 80) } : r));
}

/** A flow's name as the name of a file, or '' when it has no letters or numbers. */
export const fileSlug = (name: string) =>
  name.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').normalize('NFC').replace(/[^\p{L}\p{M}\p{N}_-]+/gu, '-').replace(/^-+|-+$/g, '').toLowerCase();

/** `#open=<name>`: a link from the Flows page to a flow saved in this browser. Only the name is in it. */
export const openLink = (name: string) => `open=${encodeURIComponent(name)}`;

/** The saved flow's name in a URL fragment, or null if there is none. */
export function namedInLink(hash: string): string | null {
  const m = hash.replace(/^#/, '').match(/(?:^|&)open=([^&]+)/);
  if (!m) return null;
  // A name that can't be read is still a name asked for: the page says it isn't saved.
  try { return decodeURIComponent(m[1]); } catch { return m[1]; }
}
