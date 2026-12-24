// JSON Schema Validator & Generator (TOOL-131).
// - Validation: @hyperjump/json-schema (MIT), which follows the specification closely enough to
//   pass the official JSON-Schema-Test-Suite (see tests/json-schema.spec.ts), for drafts 2020-12,
//   2019-09 and 07; messages from @hyperjump/json-schema-errors. Each error is placed on the line
//   and column of the value it's about (jsonc-parser).
//   Schemas are never fetched: the http, https and file retrievers are removed, so a $ref to a
//   schema that isn't pasted in is reported instead of loaded from the network.
// - Generation: a schema inferred from one or more sample documents: types, required fields (in
//   every sample), string formats, and enums for fields with a few repeated values.
import { removeUriSchemePlugin } from '@hyperjump/browser';
import { registerSchema, setShouldValidateFormat, unregisterSchema, validate as hjValidate } from '@hyperjump/json-schema/draft-2020-12';
import '@hyperjump/json-schema/draft-2019-09';
import '@hyperjump/json-schema/draft-07';
import '@hyperjump/json-schema/formats';
import { JSE, type ErrorObject } from '@hyperjump/json-schema-errors';
import { findNodeAtLocation, parseTree, type Node } from 'jsonc-parser';
import { jsonErrorAt } from './json-error';
import { messages } from '../i18n';
import en from '../i18n/en/json-schema';
import { errorLocale, textOf } from './json-schema-errors';

const t = messages('json-schema', en);

for (const scheme of ['http', 'https', 'file']) removeUriSchemePlugin(scheme);

export type Draft = '2020-12' | '2019-09' | '07';
export const DRAFTS: { id: Draft; uri: string }[] = [
  { id: '2020-12', uri: 'https://json-schema.org/draft/2020-12/schema' },
  { id: '2019-09', uri: 'https://json-schema.org/draft/2019-09/schema' },
  { id: '07', uri: 'http://json-schema.org/draft-07/schema' },
];
export const dialectOf = (d: Draft) => DRAFTS.find((x) => x.id === d)!.uri;

/** The draft a schema declares in $schema, or null when it doesn't say (or says another). */
export function declaredDraft(schema: unknown): Draft | null {
  const s = schema && typeof schema === 'object' ? (schema as Record<string, unknown>).$schema : undefined;
  if (typeof s !== 'string') return null;
  if (/2020-12/.test(s)) return '2020-12';
  if (/2019-09/.test(s)) return '2019-09';
  if (/draft-0[67]/.test(s)) return '07'; // everything in draft 6 means the same in draft 7
  return null;
}

export interface Located { line: number; col: number; offset: number; length: number }
/** What is wrong, and for "one of the following", what the following are: groups of which one, some or all count. */
export interface Reason {
  /** Where in the data, as a JSON pointer ('' is the whole document). */
  path: string;
  message: string;
  options?: Reason[][];
}
export interface Problem extends Partial<Located>, Reason {
  /** Where in the schema the rule is (pointers into the schema). */
  schemaPaths: string[];
}

export type ParseResult = { ok: true; value: unknown; tree: Node | undefined } | { ok: false; error: string };

/** Parses JSON, keeping a tree with positions; a syntax error says where it is. */
export function parseJson(text: string, what: 'schema' | 'data' | 'samples'): ParseResult {
  if (!text.trim()) return { ok: false, error: t(({ schema: 'emptySchema', data: 'emptyData', samples: 'emptySamples' } as const)[what]) };
  try {
    const value = JSON.parse(text);
    return { ok: true, value, tree: parseTree(text) };
  } catch (e) {
    const at = jsonErrorAt(text);
    return { ok: false, error: at ? t(({ schema: 'badSchema', data: 'badData', samples: 'badSamples' } as const)[what], { reason: at.reason, line: String(at.line), column: String(at.col) }) : (e as Error).message };
  }
}

/** Line and column (from 1) of an offset. */
export function lineCol(text: string, offset: number) {
  let line = 1, last = -1;
  for (let i = 0; i < offset && i < text.length; i++) if (text.charCodeAt(i) === 10) { line++; last = i; }
  return { line, col: offset - last };
}

const readableUri = (s: string) => { try { return decodeURIComponent(s); } catch { return s; } };
const unescape = (s: string) => decodeURIComponent(s).replace(/~1/g, '/').replace(/~0/g, '~');

/** The node a JSON pointer points at, or the deepest one that exists on the way. */
export function nodeAt(tree: Node | undefined, pointer: string): Node | undefined {
  if (!tree) return undefined;
  const parts = pointer.replace(/^#/, '').split('/').slice(1).map(unescape);
  let node: Node | undefined = tree;
  for (const p of parts) {
    const next: Node | undefined = node?.type === 'array' && /^\d+$/.test(p) ? findNodeAtLocation(node, [Number(p)]) : node?.type === 'object' ? findNodeAtLocation(node, [p]) : undefined;
    if (!next) break;
    node = next;
  }
  return node;
}

export interface Validation { valid: boolean; problems: Problem[]; draft: Draft }

let seq = 0;

/** The library's error in our words. */
const reason = (e: ErrorObject): Reason => ({
  path: readableUri(e.instanceLocation.replace(/^#\*?/, '')), // a key like "größe" as it is
  message: textOf(e.message),
  ...(e.alternatives && { options: e.alternatives.map((a) => a.map(reason)) }),
});

/**
 * Validates `data` against `schema`. Throws (with a readable message) when the schema itself is
 * wrong or refers to a schema that isn't included. `asDraft`: use `draft` even if $schema says another.
 */
export async function validate(schema: unknown, data: unknown, draft: Draft, opts: { formats: boolean; asDraft?: boolean } = { formats: true }, dataText = '', dataTree?: Node): Promise<Validation> {
  const id = `https://schema.tinybench.invalid/${++seq}/schema.json`;
  setShouldValidateFormat(opts.formats);
  try {
    // The library goes by $schema and not by the draft it is given, and doesn't know draft 6.
    const named = schema && typeof schema === 'object' && '$schema' in schema && (opts.asDraft || declaredDraft(schema));
    try { registerSchema((named ? { ...schema, $schema: dialectOf(draft) } : schema) as never, id, dialectOf(draft)); }
    catch (e) {
      const dialect = /unknown dialect '([^']+)'/.exec((e as Error).message)?.[1];
      throw new Error(dialect ? t('unknownDraft', { uri: dialect }) : t('invalid', { reason: (e as Error).message }));
    }
    let out: { valid: boolean; errors?: ErrorObject[] };
    try { out = await hjValidate(id, data as never, { outputFormat: JSE, locale: errorLocale() } as never) as typeof out; }
    catch (e) { throw new Error(explain(e as Error)); }
    const problems: Problem[] = (out.errors ?? []).map((e) => {
      const node = nodeAt(dataTree, e.instanceLocation);
      const at = node && dataText ? { offset: node.offset, length: node.length, ...lineCol(dataText, node.offset) } : {};
      return { ...reason(e), schemaPaths: e.schemaLocations.map((l) => readableUri(l.replace(id, ''))), ...at };
    });
    return { valid: out.valid, problems, draft };
  } finally {
    try { unregisterSchema(id); } catch { /* never registered */ }
  }
}

/** A readable reason when the schema can't be used. */
function explain(e: Error): string {
  const m = e.message || String(e);
  if (/URI scheme is not supported|Failed to retrieve|Unable to load resource|is not a schema/.test(m)) {
    const uri = /'([a-z]+:[^']*)'/i.exec(m)?.[1] ?? /(https?:\/\/\S+)/.exec(m)?.[1] ?? '';
    return uri ? t('notIncludedUri', { uri }) : t('notIncluded');
  }
  if (/InvalidSchemaError|Invalid Schema/i.test(e.name + m)) return t('rules');
  return t('unusable', { reason: m });
}

/* ---------------- Generating a schema from samples ---------------- */

type Schema = Record<string, unknown>;
export interface GenOptions {
  /** Mark properties present in every sample as required. */
  required: boolean;
  /** Recognise date-time, date, time, email, uri, uuid and ipv4 strings. */
  formats: boolean;
  /** Turn string fields with a few repeated values into enums. */
  enums: boolean;
  /** Disallow properties that weren't in the samples. */
  closed: boolean;
}
export const GEN_DEFAULTS: GenOptions = { required: true, formats: true, enums: false, closed: false };

const FORMATS: [string, RegExp][] = [
  // As strict as the validator: a schema has to accept the samples it was made from.
  ['date-time', /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])[Tt]([01]\d|2[0-3]):[0-5]\d:[0-5]\d(\.\d+)?([Zz]|[+-]([01]\d|2[0-3]):[0-5]\d)$/],
  ['date', /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/],
  ['time', /^([01]\d|2[0-3]):[0-5]\d:[0-5]\d(\.\d+)?([Zz]|[+-]([01]\d|2[0-3]):[0-5]\d)$/],
  ['email', /^[\w!#$%&'*+/=?^`{|}~-]+(\.[\w!#$%&'*+/=?^`{|}~-]+)*@([a-z\d]([a-z\d-]*[a-z\d])?\.)+[a-z\d]([a-z\d-]*[a-z\d])?$/i],
  ['uuid', /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i],
  ['uri', /^[a-z][a-z0-9+.-]*:\/\/([\w.~:/?#[\]@!$&'()*+,;=-]|%[\da-f]{2})+$/i],
  ['ipv4', /^((25[0-5]|2[0-4]\d|1?\d?\d)\.){3}(25[0-5]|2[0-4]\d|1?\d?\d)$/],
];

const kind = (v: unknown) => (v === null ? 'null' : Array.isArray(v) ? 'array' : typeof v === 'number' ? (Number.isInteger(v) ? 'integer' : 'number') : typeof v);

/** Every value seen at one place in the samples. */
function infer(values: unknown[], o: GenOptions): Schema {
  if (!values.length) return {};
  const byKind = new Map<string, unknown[]>();
  for (const v of values) { const k = kind(v); const list = byKind.get(k); if (list) list.push(v); else byKind.set(k, [v]); }
  // An integer field that is sometimes fractional is a number.
  if (byKind.has('integer') && byKind.has('number')) { byKind.set('number', [...byKind.get('number')!, ...byKind.get('integer')!]); byKind.delete('integer'); }
  const parts: Schema[] = [];
  for (const [k, vs] of byKind) {
    if (k === 'object') {
      const objs = vs as Record<string, unknown>[];
      const keys: string[] = [];
      for (const ob of objs) for (const key of Object.keys(ob)) if (!keys.includes(key)) keys.push(key);
      const properties: Schema = {};
      for (const key of keys) properties[key] = infer(objs.filter((ob) => Object.hasOwn(ob, key)).map((ob) => ob[key]), o);
      const s: Schema = { type: 'object', properties };
      const req = o.required ? keys.filter((key) => objs.every((ob) => Object.hasOwn(ob, key))) : [];
      if (req.length) s.required = req;
      if (o.closed) s.additionalProperties = false;
      parts.push(s);
    } else if (k === 'array') {
      const items = (vs as unknown[][]).flat();
      parts.push(items.length ? { type: 'array', items: infer(items, o) } : { type: 'array' });
    } else if (k === 'string') {
      const strs = vs as string[];
      const s: Schema = { type: 'string' };
      if (o.formats) { const f = FORMATS.find(([, re]) => strs.every((x) => re.test(x))); if (f) s.format = f[0]; }
      if (o.enums && !s.format) {
        const distinct = [...new Set(strs)];
        if (strs.length >= 3 && distinct.length <= Math.min(8, strs.length - 1) && distinct.every((d) => d.length <= 40)) s.enum = distinct.sort();
      }
      parts.push(s);
    } else parts.push({ type: k });
  }
  if (parts.length === 1) return parts[0];
  // Only simple types: one schema with a list of types (e.g. string or null).
  if (parts.every((p) => Object.keys(p).length === 1)) return { type: parts.map((p) => p.type) };
  return { anyOf: parts };
}

/** A schema (2020-12) for the samples. */
export function generate(samples: unknown[], o: GenOptions = GEN_DEFAULTS, title = ''): Schema {
  const body = infer(samples, o);
  return { $schema: DRAFTS[0].uri, ...(title ? { title } : {}), ...body };
}
