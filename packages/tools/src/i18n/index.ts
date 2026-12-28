// Text, numbers, dates and lists in the page's language (docs/i18n.md, #61).
//
//   const t = messages('slug-generator', en);       // en: src/i18n/en/slug-generator.ts
//   t('lowercase')                                  // plain text
//   t('saved', { name })                            // "Saved as {name}"
//   t('pages', { n })                               // { one: '{n} page', other: '{n} pages' }
//   t.rich('locked', { link: (c) => <a …>{c}</a> }) // "Remove it with <link>Unlock PDF</link>."
//
// English is the fallback for any message a language doesn't have. The language comes from
// toolsConfig(), which workers can't see: they send codes instead (./errors).
import { createElement, Fragment, type ReactNode } from 'react';
import { toolsConfig } from '../config';

/** `other` is required; languages add the forms they need (one, few, many…). The count is `{n}`. */
export type Plural = { other: string } & Partial<Record<Intl.LDMLPluralRule, string>>;
export type Message = string | Plural;
export type Catalog = Record<string, Message>;

type Text<M> = M extends string ? M : M extends { other: infer O extends string } ? O : never;
type Names<S> = S extends `${string}{${infer N}}${infer R}` ? N | Names<R> : never;
type Tags<S> = S extends `${string}</${infer N}>${infer R}` ? N | Tags<R> : never;
type Values<M> = { [K in Names<Text<M>>]: K extends 'n' ? (M extends string ? string | number : number) : string | number } & (M extends string ? unknown : { n: number });
type Args<M> = keyof Values<M> extends never ? [] : [values: Values<M>];
type Plain<C> = { [K in keyof C & string]: [Tags<Text<C[K]>>] extends [never] ? K : never }[keyof C & string];
type Rich<C> = Exclude<keyof C & string, Plain<C>>;

/** A piece of a message: plain text, or the text inside a tag. */
export interface Part { tag?: string; text: string }

export interface Translate<C extends Catalog> {
  /** Not there at run time: lets helpers infer the messages. */
  readonly catalog?: C;
  /** Any message as pieces, for renderers of their own (the site's html()). */
  parts(key: keyof C & string, values?: Record<string, string | number>): Part[];
  <K extends Plain<C>>(key: K, ...values: Args<C[K]>): string;
  /** A message with tags in it: each tag's text goes through the function of the same name. */
  rich<K extends Rich<C>>(key: K, tags: Record<Tags<Text<C[K]>>, (text: string) => ReactNode>, ...values: Args<C[K]>): ReactNode;
}

const lang = () => toolsConfig().language;

// ---------- Translations ----------

const loaded = new Map<string, Catalog>();
/** Every message file the page's code has asked for so far. load.ts reads this. */
export const wanted = new Set<string>();
export const addMessages = (language: string, id: string, texts: Catalog) => loaded.set(`${language}/${id}`, texts);

/** The test language (./test-language) sets this; it is never set on the live site. */
let disguise: ((m: Message) => Message) | undefined;
export const setDisguise = (f: typeof disguise) => { disguise = f; };

type Given = Record<string, string | number>;
const fill = (text: string, v: Given) =>
  text.replace(/\{(\w+)\}/g, (all, k: string) => (!(k in v) ? all : typeof v[k] === 'number' ? number(v[k]) : v[k]));

const rules = new Map<string, Intl.PluralRules>();
function plural(language: string, n: number) {
  let r = rules.get(language);
  if (!r) rules.set(language, (r = new Intl.PluralRules(language)));
  return r.select(n);
}

export function messages<const C extends Catalog>(id: string, en: C): Translate<C> {
  wanted.add(id);
  const pick = (key: string, v: Given) => {
    const own = loaded.get(`${lang()}/${id}`)?.[key];
    const m = own ?? (disguise ? disguise(en[key]) : en[key]);
    return typeof m === 'string' ? m : m[plural(own ? lang() : 'en', v.n as number)] ?? m.other;
  };
  const t = (key: string, v: Given = {}) => fill(pick(key, v), v);
  // Split before filling in values, so a value (a file name, say) is never read as a tag.
  const parts = (key: string, v: Given = {}): Part[] =>
    pick(key, v).split(/(<\w+>.*?<\/\w+>)/).filter(Boolean).map((part) => {
      const m = /^<(\w+)>(.*)<\/\1>$/.exec(part);
      return m ? { tag: m[1], text: fill(m[2], v) } : { text: fill(part, v) };
    });
  const rich = (key: string, tags: Record<string, (text: string) => ReactNode>, v?: Given) =>
    createElement(Fragment, null, ...parts(key, v).map((p) => (p.tag && tags[p.tag] ? tags[p.tag](p.text) : p.text)));
  return Object.assign(t, { rich, parts }) as unknown as Translate<C>;
}

// ---------- Numbers, dates and lists ----------

const regions = new Map<string, string>();
/**
 * The page's language, in the browser's own regional version when it has one: an English page in a
 * browser set to en-GB writes 15 December 2026, and one set to German still writes English.
 */
export function locale(): string {
  const l = lang();
  let r = regions.get(l);
  if (!r) {
    const same = (x: string) => {
      try {
        const a = new Intl.Locale(l).maximize(), b = new Intl.Locale(x).maximize();
        return a.language === b.language && a.script === b.script;
      } catch { return false; }
    };
    r = (typeof document === 'undefined' ? undefined : navigator.languages?.find(same)) ?? l;
    // Marathi would get Devanagari digits, next to the 0–9 in the rest of the page and in every file.
    if (new Intl.NumberFormat(r).resolvedOptions().numberingSystem !== 'latn') r = new Intl.Locale(r, { numberingSystem: 'latn' }).toString();
    regions.set(l, r);
  }
  return r;
}

const formats = new Map<string, unknown>();
/** One formatter per language and format: each takes a lot of memory that the browser is slow to free. */
function format<F, O>(Kind: new (locale: string, options?: O) => F, options?: O): F {
  const key = `${Kind.name} ${locale()} ${JSON.stringify(options)}`;
  let f = formats.get(key) as F | undefined;
  if (!f) formats.set(key, (f = new Kind(locale(), options)));
  return f;
}

export const number = (n: number, options?: Intl.NumberFormatOptions) => format(Intl.NumberFormat, options).format(n);
/** Every digit and no thousands separators: a number in a text field, or to copy. */
export const plainNumber = (n: number) => number(n, { useGrouping: false, maximumFractionDigits: 20 });
/** "." or ",", as the page writes 1.5. */
export const decimalSign = () => format(Intl.NumberFormat).formatToParts(1.5).find((p) => p.type === 'decimal')?.value ?? '.';
/**
 * A number a person typed, with either decimal sign: "1.5" and "1,5" are the same number on every
 * page. Only "1.234" and "1,234" can mean two things, and there the page's language decides. NaN
 * for what isn't clearly a number, so nothing is ever read as another number without a sign of it.
 */
export function parseNumber(text: string): number {
  const s = text.trim().replace(/\s/g, ' ').replace(/’/g, "'").replace(/^\u2212/, '-');
  const m = /^([+-]?)([\d., ']+)(e[+-]?\d+)?$/i.exec(s);
  if (!m || !/\d/.test(m[2])) return NaN;
  const [, sign, body, exponent = ''] = m;
  const signs = body.match(/[.,]/g) ?? [];
  const last = signs[signs.length - 1] ?? '';
  const at = body.lastIndexOf(last);
  let point = signs.length > 0;
  if (signs.length > 1 && signs.every((x) => x === last)) point = false; // 1,234,567
  else if (signs.length === 1 && last !== decimalSign() && /^[1-9]\d{0,2}.\d{3}$/.test(body)) { // 1,234
    if (exponent && last === ',') return NaN; // 1,234e3 is 1234000 where a comma groups and 1234 where it is the point: not guessed
    if (!exponent) point = false;
  }
  const whole = point ? body.slice(0, at) : body, fraction = point ? body.slice(at + 1) : '';
  // Thousands, or the Indian 12,34,567, all with the same separator.
  const grouped = /^\d{1,3}(?:([., '])\d{3}(?:\1\d{3})*)?$/.test(whole) || /^\d{1,2}([., '])(?:\d{2}\1)*\d{3}$/.test(whole);
  if (!(grouped || /^\d*$/.test(whole)) || !/^\d*$/.test(fraction)) return NaN;
  return Number(`${sign}${whole.replace(/\D/g, '') || '0'}.${fraction || '0'}${exponent}`);
}
/** Without options: the short date. */
export const date = (d: Date | number, options?: Intl.DateTimeFormatOptions) => format(Intl.DateTimeFormat, options).format(d);
/** The short date and the time, to the second. */
export const dateTime = (d: Date) => d.toLocaleString(locale());
/** "in 3 days", "yesterday". */
export const relativeTime = (n: number, unit: Intl.RelativeTimeFormatUnit) => new Intl.RelativeTimeFormat(locale(), { numeric: 'auto' }).format(n, unit);
/** "a, b and c". */
export const list = (items: string[]) => format(Intl.ListFormat).format(items);
/** "A, B, C" without the "and", for lists that go on or are only names. */
export const commas = (items: (string | number)[]) => items.join(toolsConfig().language === 'zh-Hans' ? '、' : ', ');
/** A language's name, in the page's language. */
export function languageName(code: string): string {
  try { return new Intl.DisplayNames([locale()], { type: 'language' }).of(code) ?? code; } catch { return code; }
}
/** A country's name, in the page's language. `code` is like "GB". */
export function countryName(code: string): string {
  try { return new Intl.DisplayNames([locale()], { type: 'region' }).of(code) ?? code; } catch { return code; }
}
