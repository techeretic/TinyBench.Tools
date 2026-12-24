// XML Formatter & XPath (TOOL-133): parse with the browser's DOMParser, format, minify, query with
// its XPath engine (document.evaluate), and convert XML ⇄ JSON. No dependencies.
import { messages } from '../i18n';
import en from '../i18n/en/xml';
import { asText, isRaw, parseExact } from './json-exact';

const t = messages('xml', en);

export type ParseResult = { ok: true; doc: XMLDocument } | { ok: false; error: string; line?: number; col?: number };

/** Parses XML; a well-formedness error comes back with its line and column (every engine words it differently). */
export function parseXml(text: string): ParseResult {
  if (!text.trim()) return { ok: false, error: t('empty') };
  const doc = new DOMParser().parseFromString(text, 'application/xml');
  const err = doc.getElementsByTagName('parsererror')[0] ?? (doc.documentElement?.localName === 'parsererror' ? doc.documentElement : undefined);
  if (!err) return { ok: true, doc };
  const msg = err.textContent ?? '';
  // Chromium/WebKit: "error on line 2 at column 8: Opening and ending tag mismatch…"
  let m = /line (\d+) at column (\d+):\s*([^\n]+)/.exec(msg);
  if (m) return { ok: false, line: +m[1], col: +m[2], error: m[3].trim() };
  // Firefox: "XML Parsing Error: mismatched tag…\nLocation: …\nLine Number 2, Column 8:"
  m = /Line Number (\d+), Column (\d+)/.exec(msg);
  const first = msg.replace(/^XML Parsing Error:\s*/, '').split('\n')[0].trim();
  if (m) return { ok: false, line: +m[1], col: +m[2], error: first };
  return { ok: false, error: first || t('notWellFormed') };
}

const escText = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\r/g, '&#13;');
/** Only what XML calls white space: a no-break space is text. */
const blank = (s: string) => !/[^ \t\r\n]/.test(s);
const escAttr = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;').replace(/\t/g, '&#9;').replace(/\n/g, '&#10;').replace(/\r/g, '&#13;');

export interface FormatOptions {
  /** Indent unit; '' minifies (no line breaks, whitespace-only text dropped). */
  indent: string;
  comments: boolean;
  /** Put each attribute on its own line when an element has more than this many (0 = never). */
  wrapAttrs: number;
  /** The document type as it was written (see doctype()): the DOM drops what is between its brackets. */
  doctype?: string;
}
export const FORMAT_DEFAULTS: FormatOptions = { indent: '  ', comments: true, wrapAttrs: 0 };

/** Where each node landed in the output, for highlighting XPath matches. */
export type Spans = Map<Node, [number, number]>;

/**
 * Serialises a document. Elements whose content mixes text and elements keep their content as is
 * (re-indenting would change the text), and so do those with xml:space="preserve"; elements with only
 * text stay on one line.
 */
export function formatXml(doc: Document, o: FormatOptions = FORMAT_DEFAULTS, spans?: Spans): string {
  const out: string[] = [];
  let len = 0;
  const push = (s: string) => { out.push(s); len += s.length; };
  const min = o.indent === '';
  const nl = (depth: number) => (min ? '' : '\n' + o.indent.repeat(depth));
  const isBlank = (n: Node) => n.nodeType === 3 && blank(n.nodeValue ?? '');
  const write = (n: Node, depth: number, inline: boolean) => {
    const start = len;
    switch (n.nodeType) {
      case 1: {
        const el = n as Element;
        const kids = Array.from(el.childNodes).filter((c) => (o.comments || c.nodeType !== 8));
        // Spaces are layout between elements, but the content of <sep> </sep>.
        const only = kids.length > 0 && kids.every((c) => isBlank(c) && !/\n/.test(c.nodeValue ?? ''));
        const keep = inline || only || el.getAttribute('xml:space') === 'preserve';
        const meaningful = keep ? kids : kids.filter((c) => !isBlank(c));
        const text = (c: Node) => c.nodeType === 3 || c.nodeType === 4;
        const mixed = meaningful.some(text) && !meaningful.every(text);
        // Attributes: write them while tracking their positions.
        push(`<${el.tagName}`);
        const list = Array.from(el.attributes);
        const wrap = !min && o.wrapAttrs > 0 && list.length > o.wrapAttrs;
        for (const a of list) {
          push(wrap ? nl(depth + 1) : ' ');
          const s0 = len;
          push(`${a.name}="${escAttr(a.value)}"`);
          spans?.set(a, [s0, len]);
        }
        if (!meaningful.length) { push('/>'); break; }
        push('>');
        if (keep || mixed || meaningful.every(text)) {
          // Keep text exactly; inside mixed content keep every child as written.
          for (const c of (mixed || keep ? kids : meaningful)) write(c, depth + 1, true);
        } else {
          for (const c of meaningful) { push(nl(depth + 1)); write(c, depth + 1, false); }
          push(nl(depth));
        }
        push(`</${el.tagName}>`);
        break;
      }
      case 3: push(escText(n.nodeValue ?? '')); break; // always inside an element that keeps its text
      case 4: push(`<![CDATA[${(n as CDATASection).data}]]>`); break;
      case 7: { const pi = n as ProcessingInstruction; push(`<?${pi.target}${pi.data && ` ${pi.data}`}?>`); break; }
      case 8: push(`<!--${(n as Comment).data}-->`); break;
      case 10: {
        if (o.doctype) { push(o.doctype); break; }
        const d = n as DocumentType;
        push(`<!DOCTYPE ${d.name}${d.publicId ? ` PUBLIC "${d.publicId}"` : ''}${d.systemId ? `${d.publicId ? '' : ' SYSTEM'} "${d.systemId}"` : ''}>`);
        break;
      }
    }
    spans?.set(n, [start, len]);
  };
  let first = true;
  let inside = ''; // of the document type: Chromium also gives its comments and instructions as if they came after it
  for (const c of Array.from(doc.childNodes)) {
    if (c.nodeType === 10) inside = (o.doctype ?? '').replace(/(<\?[^\s?]+)\s+/g, '$1 ');
    const pi = c as ProcessingInstruction;
    const written = c.nodeType === 8 ? `<!--${c.nodeValue}-->` : c.nodeType === 7 ? `<?${pi.target}${pi.data && ` ${pi.data}`}?>` : '';
    const at = written ? inside.indexOf(written) : -1;
    if (at >= 0) inside = inside.slice(0, at) + inside.slice(at + written.length);
    if (at >= 0 || (c.nodeType === 8 && !o.comments)) continue;
    if (!first) push(min ? '' : '\n');
    write(c, 0, false);
    first = false;
  }
  return out.join('') + (min ? '' : '\n');
}

/** The XML declaration of the source, if it has one (DOMParser drops it). What we write is always UTF-8. */
export function declaration(text: string): string {
  return (/^\ufeff?\s*(<\?xml\s[^?]*\?>)/.exec(text)?.[1] ?? '').replace(/(\sencoding\s*=\s*)(["'])(?!utf-8\2).*?\2/i, '$1$2UTF-8$2');
}
/** The encoding a file says it is in. */
export const declaredEncoding = (start: string) => /^\s*<\?xml\s[^?]*?\sencoding\s*=\s*["']([\w.:-]+)["']/.exec(start)?.[1];

/** The document type of the source, with the entities it declares. */
export function doctype(text: string): string | undefined {
  // A scan, not one expression: many comments at the start made that try every way to split them.
  const past = (end: string, from: number) => { const i = text.indexOf(end, from); return i < 0 ? text.length : i + end.length; };
  let i = 0;
  // Only comments and instructions can come before it.
  for (;;) {
    if (/\s/.test(text.charAt(i))) i++; // the byte order mark is white space here too
    else if (text.startsWith('<?', i)) i = past('?>', i + 2);
    else if (text.startsWith('<!--', i)) i = past('-->', i + 4);
    else break;
  }
  if (!/^<!DOCTYPE\s/.test(text.slice(i, i + 10))) return undefined;
  const start = i;
  let inside = false; // the brackets
  for (i += 10; i < text.length;) {
    const c = text[i];
    if (c === '"' || c === "'") i = past(c, i + 1);
    else if (inside && text.startsWith('<!--', i)) i = past('-->', i + 4);
    else if (inside && text.startsWith('<?', i)) i = past('?>', i + 2);
    else if (c === '>' && !inside) return text.slice(start, i + 1);
    else { if (c === '[') inside = true; else if (c === ']') inside = false; i++; }
  }
  return undefined;
}

/* ---------------- XPath ---------------- */

/** Every namespace prefix declared in the document; the default namespace is available as "d" (and as any unused prefix the user picks below). */
export function namespaces(doc: Document): Record<string, string> {
  const ns: Record<string, string> = {};
  const walker = doc.createTreeWalker(doc, NodeFilter.SHOW_ELEMENT);
  for (let n = walker.nextNode() as Element | null; n; n = walker.nextNode() as Element | null) {
    for (const a of Array.from(n.attributes)) {
      if (a.name === 'xmlns') { if (!('d' in ns)) ns.d = a.value; }
      else if (a.name.startsWith('xmlns:')) { const p = a.name.slice(6); if (!(p in ns)) ns[p] = a.value; }
    }
  }
  return ns;
}

export type XPathOut =
  | { kind: 'nodes'; nodes: Node[] }
  | { kind: 'number'; value: number }
  | { kind: 'string'; value: string }
  | { kind: 'boolean'; value: boolean };

/** Runs an XPath 1.0 expression with the browser's own engine. Throws with a readable message. */
export function xpath(doc: Document, expr: string): XPathOut {
  const ns = namespaces(doc);
  const resolver = (p: string | null) => (p ? ns[p] ?? null : null);
  let r: XPathResult;
  try { r = doc.evaluate(expr, doc, resolver, XPathResult.ANY_TYPE, null); }
  catch (e) {
    const prefixes = Object.keys(ns).join(', ');
    throw new Error(!/namespace/i.test((e as Error).message) ? t('badXPath') : prefixes ? t('unknownPrefix', { expression: expr, prefixes }) : t('unknownPrefixNone', { expression: expr }));
  }
  switch (r.resultType) {
    case XPathResult.NUMBER_TYPE: return { kind: 'number', value: r.numberValue };
    case XPathResult.STRING_TYPE: return { kind: 'string', value: r.stringValue };
    case XPathResult.BOOLEAN_TYPE: return { kind: 'boolean', value: r.booleanValue };
    default: {
      const nodes: Node[] = [];
      for (let n = r.iterateNext(); n; n = r.iterateNext()) nodes.push(n);
      return { kind: 'nodes', nodes };
    }
  }
}

/** A readable path to a node, such as /catalog/book[2]/@id. */
export function pathOf(n: Node): string {
  const parts: string[] = [];
  let cur: Node | null = n;
  while (cur && cur.nodeType !== 9) {
    if (cur.nodeType === 2) { parts.unshift(`@${(cur as Attr).name}`); cur = (cur as Attr).ownerElement; continue; }
    if (cur.nodeType === 1) {
      const el = cur as Element;
      let i = 1, same = 0;
      for (let s = el.parentNode?.firstChild; s; s = s.nextSibling) if (s.nodeType === 1 && (s as Element).tagName === el.tagName) { same++; if (s === el) i = same; }
      parts.unshift(same > 1 ? `${el.tagName}[${i}]` : el.tagName);
    } else if (cur.nodeType === 3 || cur.nodeType === 4) parts.unshift('text()');
    else if (cur.nodeType === 8) parts.unshift('comment()');
    cur = cur.parentNode;
  }
  return '/' + parts.join('/');
}

/* ---------------- XML ⇄ JSON ---------------- */

export interface ToJsonOptions {
  /** Prefix for attribute keys ('' drops attributes). */
  attrPrefix: string;
  /** Key for text when an element also has attributes or children. */
  textKey: string;
  /** Keep namespace prefixes in names (a:b), or use local names. */
  prefixes: boolean;
  /** Turn "12", "true", "false" into numbers and booleans. */
  typed: boolean;
}
export const TO_JSON_DEFAULTS: ToJsonOptions = { attrPrefix: '@', textKey: '#text', prefixes: true, typed: false };

type J = string | number | boolean | null | J[] | { [k: string]: J };

const typedValue = (s: string, on: boolean): J => {
  if (!on) return s;
  if (s === 'true' || s === 'false') return s === 'true';
  if (/^-?(0|[1-9]\d*)(\.\d+)?([eE][+-]?\d+)?$/.test(s) && s.length < 16 && Number.isFinite(Number(s))) return Number(s);
  return s;
};

/** One element as JSON: text-only elements become strings; repeated child names become arrays. */
export function elementToJson(el: Element, o: ToJsonOptions = TO_JSON_DEFAULTS): J {
  const name = (n: Element | Attr) => (o.prefixes ? n.nodeName : n.localName);
  const obj: { [k: string]: J } = Object.create(null); // an element may be called "constructor"
  if (o.attrPrefix) for (const a of Array.from(el.attributes)) {
    if (!o.prefixes && (a.name === 'xmlns' || a.name.startsWith('xmlns:'))) continue;
    obj[o.attrPrefix + name(a)] = typedValue(a.value, o.typed);
  }
  let text = '';
  const groups = new Map<string, J[]>();
  for (const c of Array.from(el.childNodes)) {
    if (c.nodeType === 1) {
      const k = name(c as Element);
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k)!.push(elementToJson(c as Element, o));
    } else if (c.nodeType === 3 || c.nodeType === 4) text += c.nodeValue ?? '';
  }
  // A repeated child name becomes an array; an attribute with the same key is kept apart by its prefix.
  for (const [k, list] of groups) obj[k in obj ? `${k}_` : k] = list.length > 1 ? list : list[0];
  const own = text.replace(/^[ \t\r\n]+|[ \t\r\n]+$/g, '');
  if (!Object.keys(obj).length) return own ? typedValue(own, o.typed) : null;
  if (own) obj[o.textKey] = typedValue(own, o.typed);
  return obj;
}

export function xmlToJson(doc: Document, o: ToJsonOptions = TO_JSON_DEFAULTS): string {
  const root = doc.documentElement;
  return JSON.stringify({ [o.prefixes ? root.nodeName : root.localName]: elementToJson(root, o) }, null, 2) + '\n';
}

const validName = (k: string) => {
  let s = k.replace(/[^\p{L}\p{N}\p{M}_.:-]/gu, '_'); // "dirección" is a name in XML too, also written with its accent as a separate mark
  if (!/^[\p{L}_:]/u.test(s)) s = '_' + s;
  return s;
};

/** JSON to XML: keys with the attribute prefix become attributes, the text key becomes text, arrays repeat the element. */
export function jsonToXml(text: string, o: { attrPrefix: string; textKey: string; root: string; indent: string } = { attrPrefix: '@', textKey: '#text', root: 'root', indent: '  ' }): string {
  const v = parseExact(text) as J;
  const leaf = (x: J): x is string | number | boolean | null => x === null || typeof x !== 'object' || isRaw(x);
  const nl = (d: number) => (o.indent ? '\n' + o.indent.repeat(d) : '');
  const el = (name: string, val: J, d: number): string => {
    const n = validName(name);
    if (Array.isArray(val)) return val.map((x, i) => (i ? nl(d) : '') + el(name, x, d)).join('');
    if (val === null) return `<${n}/>`;
    if (leaf(val)) return `<${n}>${escText(asText(val))}</${n}>`;
    let attrs = '', body = '', txt = '';
    const kids: string[] = [];
    for (const [k, x] of Object.entries(val)) {
      if (o.attrPrefix && k.startsWith(o.attrPrefix) && leaf(x)) attrs += ` ${validName(k.slice(o.attrPrefix.length))}="${escAttr(x === null ? '' : asText(x))}"`;
      else if (k === o.textKey && leaf(x)) txt = escText(x === null ? '' : asText(x));
      else { const s = el(k, x, d + 1); if (s) kids.push(s); } // nothing for an empty list
    }
    if (!kids.length) return txt ? `<${n}${attrs}>${txt}</${n}>` : `<${n}${attrs}/>`;
    body = (txt ? nl(d + 1) + txt : '') + kids.map((k) => nl(d + 1) + k).join('') + nl(d);
    return `<${n}${attrs}>${body}</${n}>`;
  };
  const keys = v && !leaf(v) && !Array.isArray(v) ? Object.keys(v) : [];
  const body = keys.length === 1 && !Array.isArray((v as Record<string, J>)[keys[0]]) ? el(keys[0], (v as Record<string, J>)[keys[0]], 0) : el(o.root, Array.isArray(v) ? { item: v } : v, 0);
  return `<?xml version="1.0" encoding="UTF-8"?>\n${body}\n`;
}
