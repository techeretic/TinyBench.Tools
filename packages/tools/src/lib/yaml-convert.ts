// YAML ⇄ JSON. Both throw with the parser's own message.
import { parseAllDocuments, stringify } from 'yaml';
import { isRaw, parseExact, rawNumber } from './json-exact';

/** Several documents become an array. `<<` merges, and whole numbers keep all their digits. */
export function yamlToJson(text: string, indent: number): string {
  const docs = parseAllDocuments(text, { prettyErrors: true, merge: true, intAsBigInt: true });
  const wrong = 'empty' in docs ? docs.errors[0] : docs.flatMap((d) => d.errors)[0];
  if (wrong) throw wrong;
  if (!docs.length) return 'null'; // only comments
  const values = docs.map((d) => d.toJS({ maxAliasCount: 1000 }));
  const exact = (_key: string, v: unknown) => (typeof v !== 'bigint' ? v : Number.isSafeInteger(Number(v)) ? Number(v) : rawNumber(String(v)));
  return JSON.stringify(values.length === 1 ? values[0] : values, exact, indent);
}

/** Words that YAML 1.1 reads as true or false ("no", "on") are quoted: Kubernetes and others still read it that way. */
export function jsonToYaml(text: string, indent: number): string {
  const exact = (v: unknown): unknown => {
    if (isRaw(v)) return /^-?\d+$/.test(v.rawJSON) ? BigInt(v.rawJSON) : Number(v.rawJSON);
    if (Array.isArray(v)) return v.map(exact);
    if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, exact(x)]));
    return v;
  };
  return stringify(exact(parseExact(text)), { indent, lineWidth: 0, compat: 'yaml-1.1' });
}
