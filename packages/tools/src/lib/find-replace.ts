// Ordered find-and-replace rules over a string.

export interface Rule { find: string; replace: string; regex: boolean; matchCase: boolean; wholeWord: boolean }

export const newRule = (): Rule => ({ find: '', replace: '', regex: false, matchCase: false, wholeWord: false });

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Turn \n, \t and \\ typed in a box into the characters. */
export const unescape = (s: string) => s.replace(/\\(n|t|r|\\)/g, (_, c: string) => ({ n: '\n', t: '\t', r: '\r', '\\': '\\' })[c]!);

/** The RegExp for a rule (global). Throws with the engine's message on a bad pattern. */
export function compile(rule: Rule, escapes: boolean): RegExp {
  const find = !rule.regex && escapes ? unescape(rule.find) : rule.find;
  let src = rule.regex ? find : escapeRe(find);
  let flags = 'g' + (rule.matchCase ? '' : 'i');
  if (rule.wholeWord) {
    // Word = letters with their marks, digits and underscore in any script, so "café", "naïve" and "हिंदी" work.
    src = `(?<![\\p{L}\\p{M}\\p{N}_])(?:${src})(?![\\p{L}\\p{M}\\p{N}_])`;
    flags += 'u';
  } else if (rule.regex) {
    flags += 'u';
  }
  return new RegExp(src, flags);
}

export interface Step { count: number; error?: string; input: string }

/**
 * Apply the rules in order. Each step records the text it saw (for highlighting)
 * and how many matches it replaced. A rule with an error is skipped.
 */
export function applyRules(text: string, rules: Rule[], escapes: boolean): { output: string; steps: Step[] } {
  let t = text;
  const steps: Step[] = [];
  for (const rule of rules) {
    if (!rule.find) { steps.push({ count: 0, input: t }); continue; }
    let re: RegExp;
    try { re = compile(rule, escapes); } catch (e) { steps.push({ count: 0, input: t, error: (e as Error).message }); continue; }
    const repl = escapes ? unescape(rule.replace) : rule.replace;
    const input = t;
    const count = [...t.matchAll(re)].length;
    // Regex rules use the native replacement syntax ($1, $<name>, $&, $$); plain rules insert the text as is.
    t = rule.regex ? t.replace(re, repl) : t.replace(re, () => repl);
    steps.push({ count, input });
  }
  return { output: t, steps };
}

/** Match ranges of a rule in a text, capped for display. */
export function matchRanges(text: string, rule: Rule, escapes: boolean, cap = 2000): [number, number][] {
  if (!rule.find) return [];
  let re: RegExp;
  try { re = compile(rule, escapes); } catch { return []; }
  const out: [number, number][] = [];
  for (const m of text.matchAll(re)) {
    out.push([m.index!, m.index! + m[0].length]);
    if (out.length >= cap) break;
  }
  return out;
}
