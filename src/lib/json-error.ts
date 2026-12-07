// Where does this JSON break? Browsers' JSON.parse messages don't always say,
// so scan for the first error ourselves (only called after JSON.parse failed).

export interface JsonErrorAt { pos: number; line: number; col: number; reason: string }

export function jsonErrorAt(s: string): JsonErrorAt | null {
  let p = 0;
  const fail = (reason: string): never => { throw Object.assign(new Error(reason), { at: p }); };
  const ws = () => { while (p < s.length && ' \t\n\r'.includes(s[p])) p++; };
  const lit = (w: string) => { if (s.startsWith(w, p)) p += w.length; else fail('Unexpected character'); };
  const str = () => {
    p++;
    for (;;) {
      if (p >= s.length) fail('Unterminated string');
      const c = s[p];
      if (c === '"') { p++; return; }
      if (c < ' ') fail(c === '\n' ? 'Line break inside a string' : 'Control character inside a string');
      if (c === '\\') {
        const e = s[p + 1];
        if (e === 'u') { if (!/^[0-9a-fA-F]{4}$/.test(s.slice(p + 2, p + 6))) { p++; fail('Bad \\u escape'); } p += 6; continue; }
        if (!e || !'"\\/bfnrt'.includes(e)) { p++; fail('Bad escape'); }
        p += 2; continue;
      }
      p++;
    }
  };
  const num = () => {
    const m = /^-?(0|[1-9]\d*)(\.\d+)?([eE][+-]?\d+)?/.exec(s.slice(p));
    if (!m || !m[0] || m[0] === '-') fail('Bad number');
    p += m![0].length;
  };
  const value = (): void => {
    ws();
    const c = s[p];
    if (c === undefined) fail('Unexpected end of JSON');
    if (c === '{') {
      p++; ws();
      if (s[p] === '}') { p++; return; }
      for (;;) {
        ws();
        if (s[p] !== '"') fail(s[p] === '}' ? 'Trailing comma' : s[p] === "'" ? 'Use double quotes for names' : 'Expected a quoted name');
        str(); ws();
        if (s[p] !== ':') fail('Expected “:”');
        p++; value(); ws();
        if (s[p] === ',') { p++; continue; }
        if (s[p] === '}') { p++; return; }
        fail(p >= s.length ? 'Unexpected end of JSON' : 'Expected “,” or “}”');
      }
    }
    if (c === '[') {
      p++; ws();
      if (s[p] === ']') { p++; return; }
      for (;;) {
        ws();
        if (s[p] === ']') fail('Trailing comma');
        value(); ws();
        if (s[p] === ',') { p++; continue; }
        if (s[p] === ']') { p++; return; }
        fail(p >= s.length ? 'Unexpected end of JSON' : 'Expected “,” or “]”');
      }
    }
    if (c === '"') return str();
    if (c === "'") fail('Use double quotes for strings');
    if (c === '-' || (c >= '0' && c <= '9')) return num();
    if (c === 't') return lit('true');
    if (c === 'f') return lit('false');
    if (c === 'n') return lit('null');
    fail('Unexpected character');
  };
  try {
    value(); ws();
    if (p < s.length) fail('Unexpected text after the JSON');
    return null;
  } catch (e) {
    const pos = (e as { at: number }).at;
    const before = s.slice(0, pos);
    return { pos, line: before.split('\n').length, col: pos - before.lastIndexOf('\n'), reason: (e as Error).message };
  }
}
