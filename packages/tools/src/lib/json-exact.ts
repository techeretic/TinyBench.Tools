// JSON with its numbers as written. JavaScript rounds 12345678901234567890 to 12345678901234567000,
// so a converter would change an id without a word. A number that would change is kept as the text
// it had (JSON.rawJSON), which JSON.stringify writes back as it was. Older browsers round, as before.

interface Raw { readonly rawJSON: string }
const J = JSON as unknown as { rawJSON?: (s: string) => Raw; isRawJSON?: (v: unknown) => boolean };

/** A number that is kept as written. Not an object to look into, although typeof says so. */
export const isRaw = (v: unknown): v is Raw => !!J.isRawJSON?.(v);
/** The nearest JavaScript number for a kept one, for comparing; anything else as it is. */
export const plain = <T,>(v: T): T => (isRaw(v) ? (Number(v.rawJSON) as T) : v);
/** A value as text, with every digit. */
export const asText = (v: unknown): string => (isRaw(v) ? v.rawJSON : String(v));
/** A whole number of any size. */
export const rawNumber = (digits: string): unknown => J.rawJSON?.(digits) ?? Number(digits);

/** The digits and the power of ten: the same for 1.50 and 15e-1. */
function same(a: string, b: string): boolean {
  const norm = (s: string) => {
    const m = /^(-?)(\d+)(?:\.(\d*))?(?:e([+-]?\d+))?$/i.exec(s);
    if (!m) return s;
    const [, sign, whole, fraction = '', e = '0'] = m;
    const digits = (whole + fraction).replace(/^0+/, '');
    const short = digits.replace(/0+$/, '');
    return short ? `${sign}${short}e${Number(e) - fraction.length + digits.length - short.length}` : '0';
  };
  return norm(a) === norm(b);
}

/** JSON.parse, but a number with more digits than JavaScript can hold stays as written. */
export function parseExact(text: string): unknown {
  // Only long numbers and large exponents can change, and looking at every value takes time.
  if (!J.rawJSON || !/[\d.]{16,}|\d[eE][+-]?\d{2,}/.test(text)) return JSON.parse(text);
  return JSON.parse(text, ((_key: string, v: unknown, at?: { source?: string }) =>
    (typeof v === 'number' && at?.source && !same(at.source, String(v)) ? J.rawJSON!(at.source) : v)) as (k: string, v: unknown) => unknown);
}

/** Is every number in the JSON the same after JavaScript has read it? 12345678901234567890 isn't. */
export const keepsNumbers = (json: string) =>
  !json.replace(/"(?:[^"\\]|\\.)*"/g, '').match(/-?\d[\d.eE+-]*/g)?.some((n) => String(Number(n)) !== n);
