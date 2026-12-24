// JSONPath (RFC 9535): a hand-written parser and evaluator. Filters are parsed, never eval'd.
import { isRaw, plain } from './json-exact';

type Json = null | boolean | number | string | Json[] | { [k: string]: Json };
export type PathPart = string | number;
export interface Match { value: Json; path: PathPart[] }

export class JsonPathError extends Error {
  pos: number;
  constructor(message: string, pos: number) { super(message); this.pos = pos; this.name = 'JsonPathError'; }
}

/* ---------- AST ---------- */

type Selector =
  | { k: 'name'; name: string }
  | { k: 'wild' }
  | { k: 'index'; i: number }
  | { k: 'slice'; start?: number; end?: number; step?: number }
  | { k: 'filter'; e: Expr };
interface Segment { desc: boolean; sels: Selector[] }
interface Query { root: '$' | '@'; segs: Segment[] }
type FnName = 'length' | 'count' | 'match' | 'search' | 'value';
type Comparable = { k: 'lit'; v: Json } | { k: 'q'; q: Query } | { k: 'fn'; name: FnName; args: Arg[] };
type Arg = Comparable | { k: 'nodes'; q: Query };
type Expr =
  | { k: 'or'; a: Expr[] }
  | { k: 'and'; a: Expr[] }
  | { k: 'not'; e: Expr }
  | { k: 'cmp'; op: string; l: Comparable; r: Comparable }
  | { k: 'exists'; q: Query }
  | { k: 'fntest'; f: Comparable & { k: 'fn' } };

const FN: Record<FnName, { args: ('value' | 'nodes')[]; ret: 'value' | 'logical' }> = {
  length: { args: ['value'], ret: 'value' },
  count: { args: ['nodes'], ret: 'value' },
  match: { args: ['value', 'value'], ret: 'logical' },
  search: { args: ['value', 'value'], ret: 'logical' },
  value: { args: ['nodes'], ret: 'value' },
};

const MAX_INT = 2 ** 53 - 1;

/* ---------- Parser ---------- */

class Parser {
  p = 0;
  s: string;
  constructor(s: string) { this.s = s; }
  err(msg: string, at = this.p): never { throw new JsonPathError(msg, at); }
  peek(n = 0) { return this.s[this.p + n] ?? ''; }
  eat(t: string) { if (this.s.startsWith(t, this.p)) { this.p += t.length; return true; } return false; }
  expect(t: string, what = `“${t}”`) { if (!this.eat(t)) this.err(`Expected ${what}.`); }
  ws() { while (/[ \t\n\r]/.test(this.peek())) this.p++; }

  query(): Query {
    if (!this.eat('$')) this.err(/^[ \t\n\r]/.test(this.s) ? 'No spaces are allowed before $.' : 'A JSONPath query starts with $.');
    const q = this.segments('$');
    if (this.p < this.s.length) this.err(/^[ \t\n\r]+$/.test(this.s.slice(this.p)) ? 'No spaces are allowed at the end.' : `Unexpected “${this.peek()}”.`);
    return q;
  }

  segments(root: '$' | '@'): Query {
    const segs: Segment[] = [];
    for (;;) {
      const save = this.p;
      this.ws();
      const c = this.peek();
      if (c === '.' && this.peek(1) === '.') { this.p += 2; segs.push({ desc: true, sels: this.afterDot(true) }); }
      else if (c === '.') { this.p++; segs.push({ desc: false, sels: this.afterDot(false) }); }
      else if (c === '[') { segs.push({ desc: false, sels: this.bracket() }); }
      else { this.p = save; break; }
    }
    return { root, segs };
  }

  afterDot(desc: boolean): Selector[] {
    if (this.eat('*')) return [{ k: 'wild' }];
    if (desc && this.peek() === '[') return this.bracket();
    const m = /^[A-Za-z_\u0080-\uffff][A-Za-z0-9_\u0080-\uffff]*/.exec(this.s.slice(this.p));
    if (!m) this.err(desc ? 'Expected a name, * or [ after “..”.' : 'Expected a name or * after “.”.');
    this.p += m[0].length;
    return [{ k: 'name', name: m[0] }];
  }

  bracket(): Selector[] {
    this.expect('[');
    const sels: Selector[] = [];
    for (;;) {
      this.ws();
      sels.push(this.selector());
      this.ws();
      if (this.eat(']')) return sels;
      if (!this.eat(',')) this.err('Expected “,” or “]”.');
    }
  }

  selector(): Selector {
    const c = this.peek();
    if (c === "'" || c === '"') return { k: 'name', name: this.string() };
    if (this.eat('*')) return { k: 'wild' };
    if (this.eat('?')) { this.ws(); return { k: 'filter', e: this.or() }; }
    const start = this.int(true);
    this.ws();
    if (this.peek() !== ':') {
      if (start === undefined) this.err('Expected a name, index, slice, * or ? filter.');
      return { k: 'index', i: start };
    }
    this.p++; this.ws();
    const end = this.int(true);
    this.ws();
    let step: number | undefined;
    if (this.eat(':')) { this.ws(); step = this.int(true); }
    return { k: 'slice', start, end, step };
  }

  int(optional: boolean): number | undefined {
    const m = /^(0|-?[1-9][0-9]*)/.exec(this.s.slice(this.p));
    if (!m) { if (/^-?0[0-9]|^-0/.test(this.s.slice(this.p))) this.err('Indexes can’t have leading zeros or be -0.'); if (optional) return undefined; this.err('Expected an integer.'); }
    const n = Number(m[0]);
    if (Math.abs(n) > MAX_INT) this.err('Index out of range.');
    this.p += m[0].length;
    return n;
  }

  string(): string {
    const q = this.peek(); const at = this.p; this.p++;
    let out = '';
    for (;;) {
      const c = this.peek();
      if (c === '') this.err('Unterminated string.', at);
      this.p++;
      if (c === q) return out;
      if (c === '\\') {
        const e = this.peek(); this.p++;
        const simple: Record<string, string> = { b: '\b', f: '\f', n: '\n', r: '\r', t: '\t', '/': '/', '\\': '\\' };
        if (e in simple) out += simple[e];
        else if (e === q) out += q;
        else if (e === 'u') {
          const hex = () => { const h = this.s.slice(this.p, this.p + 4); if (!/^[0-9a-fA-F]{4}$/.test(h)) this.err('Bad \\u escape.'); this.p += 4; return parseInt(h, 16); };
          const hi = hex();
          if (hi >= 0xd800 && hi <= 0xdbff) {
            if (!this.eat('\\u')) this.err('Unpaired surrogate in \\u escape.');
            const lo = hex(); if (lo < 0xdc00 || lo > 0xdfff) this.err('Unpaired surrogate in \\u escape.');
            out += String.fromCharCode(hi, lo);
          } else if (hi >= 0xdc00 && hi <= 0xdfff) this.err('Unpaired surrogate in \\u escape.');
          else out += String.fromCharCode(hi);
        } else this.err(`Unknown escape \\${e}.`);
      } else {
        if (c < ' ') this.err('Control characters must be escaped in strings.');
        out += c;
      }
    }
  }

  /* logical-expr */
  or(): Expr {
    const a = [this.and()];
    for (;;) { const save = this.p; this.ws(); if (this.eat('||')) { this.ws(); a.push(this.and()); } else { this.p = save; break; } }
    return a.length === 1 ? a[0] : { k: 'or', a };
  }
  and(): Expr {
    const a = [this.basic()];
    for (;;) { const save = this.p; this.ws(); if (this.eat('&&')) { this.ws(); a.push(this.basic()); } else { this.p = save; break; } }
    return a.length === 1 ? a[0] : { k: 'and', a };
  }
  basic(): Expr {
    const at = this.p;
    if (this.eat('!')) {
      this.ws();
      if (this.eat('(')) { this.ws(); const e = this.or(); this.ws(); this.expect(')'); return { k: 'not', e }; }
      const e = this.primary();
      if (e.k === 'lit') this.err('“!” must be followed by a query, function or (…).', at);
      const save = this.p; this.ws();
      if (/^(==|!=|<=|>=|<|>)/.test(this.s.slice(this.p))) this.err('“!” can’t negate a comparison; wrap it in parentheses: !(a == b).', at);
      this.p = save;
      return { k: 'not', e: this.asTest(e, at) };
    }
    if (this.eat('(')) { this.ws(); const e = this.or(); this.ws(); this.expect(')'); return e; }
    const l = this.primary();
    const save = this.p; this.ws();
    const m = /^(==|!=|<=|>=|<|>)/.exec(this.s.slice(this.p));
    if (!m) { this.p = save; return this.asTest(l, at); }
    this.p += m[0].length; this.ws();
    const rAt = this.p;
    const r = this.primary();
    return { k: 'cmp', op: m[0], l: this.comparable(l, at), r: this.comparable(r, rAt) };
  }

  asTest(e: Comparable, at: number): Expr {
    if (e.k === 'q') return { k: 'exists', q: e.q };
    if (e.k === 'fn') { if (FN[e.name].ret === 'value') this.err(`${e.name}() returns a value; compare it, e.g. ${e.name}(…) > 0.`, at); return { k: 'fntest', f: e }; }
    this.err('A literal on its own isn’t a test; compare it with something.', at);
  }

  comparable(e: Comparable, at: number): Comparable {
    if (e.k === 'q' && !singular(e.q)) this.err('Only a singular query (one name or index per step) can be compared.', at);
    if (e.k === 'fn' && FN[e.name].ret !== 'value') this.err(`${e.name}() is a test, not a value, so it can’t be compared.`, at);
    return e;
  }

  primary(): Comparable {
    const c = this.peek();
    if (c === '@' || c === '$') { this.p++; return { k: 'q', q: this.segments(c) }; }
    if (c === "'" || c === '"') return { k: 'lit', v: this.string() };
    const num = /^-?(0|[1-9][0-9]*)(\.[0-9]+)?([eE][-+]?[0-9]+)?/.exec(this.s.slice(this.p));
    if (num && (c === '-' || /[0-9]/.test(c))) {
      if (/^-?0[0-9]/.test(this.s.slice(this.p))) this.err('Numbers can’t have leading zeros.');
      this.p += num[0].length; return { k: 'lit', v: Number(num[0]) };
    }
    for (const [w, v] of [['true', true], ['false', false], ['null', null]] as const) {
      if (this.s.startsWith(w, this.p) && !/[a-z0-9_]/.test(this.s[this.p + w.length] ?? '')) { this.p += w.length; return { k: 'lit', v }; }
    }
    const fn = /^[a-z][a-z0-9_]*/.exec(this.s.slice(this.p));
    if (fn && this.s[this.p + fn[0].length] === '(') {
      const at = this.p;
      if (!(fn[0] in FN)) this.err(`Unknown function ${fn[0]}(). Available: length, count, match, search, value.`);
      const name = fn[0] as FnName;
      this.p += fn[0].length + 1;
      const args: Arg[] = [];
      this.ws();
      if (!this.eat(')')) {
        for (;;) {
          this.ws();
          const aAt = this.p;
          const want = FN[name].args[args.length];
          const a = this.primary();
          if (want === 'nodes') { if (a.k !== 'q') this.err(`${name}() takes a query.`, aAt); args.push({ k: 'nodes', q: a.q }); }
          else if (want === 'value') args.push(this.comparable(a, aAt));
          else this.err(`${name}() takes ${FN[name].args.length} argument${FN[name].args.length > 1 ? 's' : ''}.`, aAt);
          this.ws();
          if (this.eat(')')) break;
          this.expect(',', '“,” or “)”');
        }
      }
      if (args.length !== FN[name].args.length) this.err(`${name}() takes ${FN[name].args.length} argument${FN[name].args.length > 1 ? 's' : ''}.`, at);
      return { k: 'fn', name, args };
    }
    this.err(c ? `Unexpected “${c}” in filter.` : 'Filter ended early.');
  }
}

function singular(q: Query) { return q.segs.every((s) => !s.desc && s.sels.length === 1 && (s.sels[0].k === 'name' || s.sels[0].k === 'index')); }

export function parse(query: string): Query { return new Parser(query).query(); }

/* ---------- Evaluation ---------- */

const NOTHING = Symbol('nothing');
type Val = Json | typeof NOTHING;

const isObj = (v: Json): v is { [k: string]: Json } => typeof v === 'object' && v !== null && !Array.isArray(v) && !isRaw(v);

function children(n: Match): Match[] {
  if (Array.isArray(n.value)) return n.value.map((v, i) => ({ value: v, path: [...n.path, i] }));
  if (isObj(n.value)) return Object.keys(n.value).map((k) => ({ value: (n.value as Record<string, Json>)[k], path: [...n.path, k] }));
  return [];
}
function descendants(n: Match, out: Match[] = []): Match[] { out.push(n); for (const c of children(n)) descendants(c, out); return out; }

function select(sel: Selector, n: Match, root: Json): Match[] {
  const v = n.value;
  switch (sel.k) {
    case 'name': return isObj(v) && Object.prototype.hasOwnProperty.call(v, sel.name) ? [{ value: v[sel.name], path: [...n.path, sel.name] }] : [];
    case 'wild': return children(n);
    case 'index': {
      if (!Array.isArray(v)) return [];
      const i = sel.i < 0 ? v.length + sel.i : sel.i;
      return i >= 0 && i < v.length ? [{ value: v[i], path: [...n.path, i] }] : [];
    }
    case 'slice': {
      if (!Array.isArray(v)) return [];
      const len = v.length, step = sel.step ?? 1, out: Match[] = [];
      if (step === 0) return [];
      const norm = (i: number) => (i >= 0 ? i : len + i);
      if (step > 0) {
        const lo = Math.min(Math.max(norm(sel.start ?? 0), 0), len), hi = Math.min(Math.max(norm(sel.end ?? len), 0), len);
        for (let i = lo; i < hi; i += step) out.push({ value: v[i], path: [...n.path, i] });
      } else {
        const hi = Math.min(Math.max(norm(sel.start ?? len - 1), -1), len - 1), lo = Math.min(Math.max(norm(sel.end ?? -len - 1), -1), len - 1);
        for (let i = hi; lo < i; i += step) out.push({ value: v[i], path: [...n.path, i] });
      }
      return out;
    }
    case 'filter': return children(n).filter((c) => test(sel.e, c.value, root));
  }
}

function run(q: Query, current: Json, root: Json): Match[] {
  let nodes: Match[] = [{ value: q.root === '$' ? root : current, path: [] }];
  for (const seg of q.segs) {
    const next: Match[] = [];
    for (const n of nodes) for (const d of seg.desc ? descendants(n) : [n]) for (const s of seg.sels) for (const m of select(s, d, root)) next.push(m); // not push(...): a long list is too many arguments
    nodes = next;
  }
  return nodes;
}

function deepEq(x: Json, y: Json): boolean {
  const a = plain(x), b = plain(y);
  if (a === b) return true;
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((v, i) => deepEq(v, b[i]));
  if (isObj(a) && isObj(b)) { const ka = Object.keys(a); return ka.length === Object.keys(b).length && ka.every((k) => Object.prototype.hasOwnProperty.call(b, k) && deepEq(a[k], b[k])); }
  return false;
}
function cpLess(a: string, b: string) {
  const x = [...a], y = [...b];
  for (let i = 0; i < Math.min(x.length, y.length); i++) if (x[i] !== y[i]) return x[i].codePointAt(0)! < y[i].codePointAt(0)!;
  return x.length < y.length;
}
function eq(a: Val, b: Val) { return a === NOTHING || b === NOTHING ? a === b : deepEq(a, b); }
function lt(a: Val, b: Val) { return (typeof a === 'number' && typeof b === 'number' && a < b) || (typeof a === 'string' && typeof b === 'string' && cpLess(a, b)); }

/** RFC 9485 I-Regexp to a JS RegExp: “.” matches any character but \n and \r. */
function iregexp(src: string, whole: boolean): RegExp | null {
  let out = '', inClass = false;
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (c === '\\') { out += c + (src[i + 1] ?? ''); i++; continue; }
    if (inClass) { if (c === ']') inClass = false; out += c; continue; }
    if (c === '[') { inClass = true; out += c; continue; }
    out += c === '.' ? '[^\\n\\r]' : c;
  }
  try { return new RegExp(whole ? `^(?:${out})$` : out, 'u'); } catch { return null; }
}

function valueOf(c: Comparable, cur: Json, root: Json): Val {
  if (c.k === 'lit') return c.v;
  if (c.k === 'q') { const r = run(c.q, cur, root); return r.length === 1 ? plain(r[0].value) : NOTHING; }
  return call(c, cur, root) as Val;
}

function call(f: Comparable & { k: 'fn' }, cur: Json, root: Json): Val | boolean {
  const arg = (i: number): Val => { const a = f.args[i]; return a.k === 'nodes' ? NOTHING : valueOf(a, cur, root); };
  const nodes = (i: number) => { const a = f.args[i]; return a.k === 'nodes' ? run(a.q, cur, root) : []; };
  switch (f.name) {
    case 'length': { const v = arg(0); if (typeof v === 'string') return [...v].length; if (Array.isArray(v)) return v.length; if (v !== NOTHING && isObj(v)) return Object.keys(v).length; return NOTHING; }
    case 'count': return nodes(0).length;
    case 'value': { const n = nodes(0); return n.length === 1 ? plain(n[0].value) : NOTHING; }
    case 'match': case 'search': {
      const s = arg(0), re = arg(1);
      if (typeof s !== 'string' || typeof re !== 'string') return false;
      const r = iregexp(re, f.name === 'match');
      return !!r && r.test(s);
    }
  }
}

function test(e: Expr, cur: Json, root: Json): boolean {
  switch (e.k) {
    case 'or': return e.a.some((x) => test(x, cur, root));
    case 'and': return e.a.every((x) => test(x, cur, root));
    case 'not': return !test(e.e, cur, root);
    case 'exists': return run(e.q, cur, root).length > 0;
    case 'fntest': return call(e.f, cur, root) === true;
    case 'cmp': {
      const a = valueOf(e.l, cur, root), b = valueOf(e.r, cur, root);
      switch (e.op) {
        case '==': return eq(a, b);
        case '!=': return !eq(a, b);
        case '<': return lt(a, b);
        case '<=': return lt(a, b) || eq(a, b);
        case '>': return lt(b, a);
        default: return lt(b, a) || eq(a, b);
      }
    }
  }
}

/** Run a JSONPath query. Throws JsonPathError (with .pos) for an invalid query. */
export function query(json: unknown, path: string): Match[] {
  return run(parse(path), json as Json, json as Json);
}

/** RFC 9535 normalized path, e.g. $['store']['book'][0]. */
export function normalizedPath(path: PathPart[]): string {
  return '$' + path.map((p) => (typeof p === 'number' ? `[${p}]` : `['${p.replace(/[\u0000-\u001f'\\]/g, (c) => {
    const named: Record<string, string> = { '\b': '\\b', '\f': '\\f', '\n': '\\n', '\r': '\\r', '\t': '\\t', "'": "\\'", '\\': '\\\\' };
    return named[c] ?? '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0');
  })}']`)).join('');
}
