// Where does this JSON break? Browsers' JSON.parse messages don't always say,
// so scan for the first error ourselves (only called after JSON.parse failed).

import { toolsConfig } from '../config';
import { messages } from '../i18n';
import en from '../i18n/en/json-error';

const t = messages('json-error', en);

export interface JsonErrorAt { pos: number; line: number; col: number; reason: string }

export function jsonErrorAt(s: string): JsonErrorAt | null {
  let p = 0;
  const fail = (reason: string): never => { throw Object.assign(new Error(reason), { at: p }); };
  const ws = () => { while (p < s.length && ' \t\n\r'.includes(s[p])) p++; };
  const lit = (w: string) => { if (s.startsWith(w, p)) p += w.length; else fail(t('unexpectedChar')); };
  const str = () => {
    p++;
    for (;;) {
      if (p >= s.length) fail(t('openString'));
      const c = s[p];
      if (c === '"') { p++; return; }
      if (c < ' ') fail(c === '\n' ? t('lineBreak') : t('controlChar'));
      if (c === '\\') {
        const e = s[p + 1];
        if (e === 'u') { if (!/^[0-9a-fA-F]{4}$/.test(s.slice(p + 2, p + 6))) { p++; fail(t('badUnicode')); } p += 6; continue; }
        if (!e || !'"\\/bfnrt'.includes(e)) { p++; fail(t('badEscape')); }
        p += 2; continue;
      }
      p++;
    }
  };
  const num = () => {
    const m = /^-?(0|[1-9]\d*)(\.\d+)?([eE][+-]?\d+)?/.exec(s.slice(p));
    if (!m || !m[0] || m[0] === '-') fail(t('badNumber'));
    p += m![0].length;
  };
  const value = (): void => {
    ws();
    const c = s[p];
    if (c === undefined) fail(t('unexpectedEnd'));
    if (c === '{') {
      p++; ws();
      if (s[p] === '}') { p++; return; }
      for (;;) {
        ws();
        if (s[p] !== '"') fail(s[p] === '}' ? t('trailingComma') : s[p] === "'" ? t('quoteNames') : t('expectedName'));
        str(); ws();
        if (s[p] !== ':') fail(t('expectedColon'));
        p++; value(); ws();
        if (s[p] === ',') { p++; continue; }
        if (s[p] === '}') { p++; return; }
        fail(p >= s.length ? t('unexpectedEnd') : t('expectedCommaBrace'));
      }
    }
    if (c === '[') {
      p++; ws();
      if (s[p] === ']') { p++; return; }
      for (;;) {
        ws();
        if (s[p] === ']') fail(t('trailingComma'));
        value(); ws();
        if (s[p] === ',') { p++; continue; }
        if (s[p] === ']') { p++; return; }
        fail(p >= s.length ? t('unexpectedEnd') : t('expectedCommaBracket'));
      }
    }
    if (c === '"') return str();
    if (c === "'") fail(t('quoteStrings'));
    if (c === '-' || (c >= '0' && c <= '9')) return num();
    if (c === 't') return lit('true');
    if (c === 'f') return lit('false');
    if (c === 'n') return lit('null');
    fail(t('unexpectedChar'));
  };
  try {
    value(); ws();
    if (p < s.length) fail(t('textAfter'));
    return null;
  } catch (e) {
    const pos = (e as { at: number }).at;
    const before = s.slice(0, pos);
    return { pos, line: before.split('\n').length, col: pos - before.lastIndexOf('\n'), reason: (e as Error).message };
  }
}

/** The same as a sentence: "Trailing comma (line 3, column 9)". */
export const jsonErrorText = (at: JsonErrorAt) => t('at', { reason: at.reason, line: String(at.line), column: String(at.col) });

/** What to say about JSON that JSON.parse refused. Its own message is in English, so other pages get ours. */
export function jsonProblem(text: string, message: string): string {
  const at = toolsConfig().language === 'en' ? null : jsonErrorAt(text);
  return at ? jsonErrorText(at) : message;
}
