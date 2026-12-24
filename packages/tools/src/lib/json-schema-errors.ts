// What @hyperjump/json-schema-errors has to say, in the page's language (src/i18n/en/json-schema-errors.ts).
//
// The library writes its messages with Fluent, which would be a second format for translators to learn
// and for our checks to read. So its messages are replaced by their id and values, as in
// "minLength-message⟨minLength⟩3", and textOf() turns that into one of ours. It also rounds numbers
// to three places, so a limit of 0.0005 was shown as 0.001.
import { addTranslation } from '@hyperjump/json-schema-errors';
import { toolsConfig } from '../config';
import { messages, number } from '../i18n';
import en from '../i18n/en/json-schema-errors';

const t = messages('json-schema-errors', en);

type V = Record<string, string>;
/** A limit, with all its digits. */
const num = (s: string) => number(Number(s), { maximumFractionDigits: 20 });
const n = (s: string) => Number(s);
const regex = (p: string) => `/${p}/`;
const AN = new Set(['array', 'object', 'integer']);

/** A keyword that sets a limit to how much there is: empty, one, or n of something. */
const limit = (empty: (v: V) => string, some: (n: number) => string, key: string, edge: string) => (v: V) => (v[key] === edge ? empty(v) : some(n(v[key])));
/** Which other properties a message is about: all, those with other names, or whose names match no pattern. */
const scoped = (all: () => string, names: (v: V) => string, patterns: (v: V) => string, both: (v: V) => string) => (v: V) => ({ names, patterns, both })[v.scope as 'both']?.(v) ?? all();
const types = (one: (v: V) => string, an: (v: V) => string, none: () => string, several: (v: V) => string) => (v: V) =>
  (v.count !== '1' ? several({ types: v.types ?? v.expectedTypes }) : v.type === 'null' ? none() : (AN.has(v.type) ? an : one)(v));

/** Each of the library's messages: its values, and what it says. A value called `count` is only for choosing. */
export const SAY: Record<string, [values: string, say: (v: V) => string]> = {
  'boolean-schema-message': ['', () => t('notAllowed')],
  'type-message': ['type expectedTypes count', types((v) => t('type', { type: v.type }), (v) => t('typeAn', { type: v.type }), () => t('typeNull'), (v) => t('typeOf', { types: v.types }))],
  'type-success-message': ['type types count', types((v) => t('isType', { type: v.type }), (v) => t('isTypeAn', { type: v.type }), () => t('isNull'), (v) => t('isTypeOf', { types: v.types }))],
  'type-negated-message': ['type types count', types((v) => t('notType', { type: v.type }), (v) => t('notTypeAn', { type: v.type }), () => t('notNull'), (v) => t('notTypeOf', { types: v.types }))],
  'const-message': ['expected', (v) => t('exactly', { value: v.expected })],
  'const-success-message': ['expected', (v) => t('isExactly', { value: v.expected })],
  'const-negated-message': ['expected', (v) => t('notExactly', { value: v.expected })],
  'enum-message': ['expected', (v) => t('oneOfValues', { values: v.expected })],
  'enum-success-message': ['expected', (v) => t('isOneOfValues', { values: v.expected })],
  'enum-negated-message': ['expected', (v) => t('notOneOfValues', { values: v.expected })],
  'format-message': ['format', (v) => t('format', { format: v.format })],
  'format-success-message': ['format', (v) => t('isFormat', { format: v.format })],
  'format-negated-message': ['format', (v) => t('notFormat', { format: v.format })],
  'formatIfValidated-success-message': ['format', (v) => t('isFormatIf', { format: v.format })],
  'formatIfValidated-negated-message': ['format', (v) => t('notFormatIf', { format: v.format })],
  'unknown-message': ['keyword', (v) => t('failed', { keyword: v.keyword })],

  'exclusiveMaximum-message': ['exclusiveMaximum', (v) => t('less', { limit: num(v.exclusiveMaximum) })],
  'exclusiveMaximum-success-message': ['exclusiveMaximum', (v) => t('isLess', { limit: num(v.exclusiveMaximum) })],
  'exclusiveMaximum-negated-message': ['exclusiveMaximum', (v) => t('notLess', { limit: num(v.exclusiveMaximum) })],
  'exclusiveMinimum-message': ['exclusiveMinimum', (v) => t('greater', { limit: num(v.exclusiveMinimum) })],
  'exclusiveMinimum-success-message': ['exclusiveMinimum', (v) => t('isGreater', { limit: num(v.exclusiveMinimum) })],
  'exclusiveMinimum-negated-message': ['exclusiveMinimum', (v) => t('notGreater', { limit: num(v.exclusiveMinimum) })],
  'maximum-message': ['maximum', (v) => t('atMost', { limit: num(v.maximum) })],
  'maximum-success-message': ['maximum', (v) => t('isAtMost', { limit: num(v.maximum) })],
  'maximum-negated-message': ['maximum', (v) => t('notAtMost', { limit: num(v.maximum) })],
  'minimum-message': ['minimum', (v) => t('atLeast', { limit: num(v.minimum) })],
  'minimum-success-message': ['minimum', (v) => t('isAtLeast', { limit: num(v.minimum) })],
  'minimum-negated-message': ['minimum', (v) => t('notAtLeast', { limit: num(v.minimum) })],
  'multipleOf-message': ['multipleOf', (v) => t('multiple', { step: num(v.multipleOf) })],
  'multipleOf-success-message': ['multipleOf', (v) => t('isMultiple', { step: num(v.multipleOf) })],
  'multipleOf-negated-message': ['multipleOf', (v) => t('notMultiple', { step: num(v.multipleOf) })],

  'maxLength-message': ['maxLength', limit(() => t('stringEmpty'), (n) => t('stringMax', { n }), 'maxLength', '0')],
  'maxLength-success-message': ['maxLength', limit(() => t('isStringEmpty'), (n) => t('isStringMax', { n }), 'maxLength', '0')],
  'maxLength-negated-message': ['maxLength', limit(() => t('notStringEmpty'), (n) => t('notStringMax', { n }), 'maxLength', '0')],
  'minLength-message': ['minLength', limit(() => t('stringSome'), (n) => t('stringMin', { n }), 'minLength', '1')],
  'minLength-success-message': ['minLength', limit(() => t('isStringSome'), (n) => t('isStringMin', { n }), 'minLength', '1')],
  'minLength-negated-message': ['minLength', limit(() => t('notStringSome'), (n) => t('notStringMin', { n }), 'minLength', '1')],
  'pattern-message': ['pattern', (v) => t('pattern', { pattern: regex(v.pattern) })],
  'pattern-success-message': ['pattern', (v) => t('isPattern', { pattern: regex(v.pattern) })],
  'pattern-negated-message': ['pattern', (v) => t('notPattern', { pattern: regex(v.pattern) })],

  'eachItem-success-message': ['index', (v) => (v.index === '0' ? t('eachItem') : t('eachItemFrom', { index: num(v.index) }))],
  'eachItem-negated-message': ['index count', (v) => (v.index === '0' ? t(v.count === '1' ? 'someItem' : 'someItemAny') : t(v.count === '1' ? 'someItemFrom' : 'someItemFromAny', { index: num(v.index) }))],
  'hasItem-success-message': ['index', (v) => t('hasItem', { index: num(v.index) })],
  'hasItem-negated-message': ['index', (v) => t('noItem', { index: num(v.index) })],
  'maxItems-message': ['maxItems', limit(() => t('arrayEmpty'), (n) => t('arrayMax', { n }), 'maxItems', '0')],
  'maxItems-success-message': ['maxItems', limit(() => t('isArrayEmpty'), (n) => t('isArrayMax', { n }), 'maxItems', '0')],
  'maxItems-negated-message': ['maxItems', limit(() => t('notArrayEmpty'), (n) => t('notArrayMax', { n }), 'maxItems', '0')],
  'minItems-message': ['minItems', limit(() => t('arraySome'), (n) => t('arrayMin', { n }), 'minItems', '1')],
  'minItems-success-message': ['minItems', limit(() => t('isArraySome'), (n) => t('isArrayMin', { n }), 'minItems', '1')],
  'minItems-negated-message': ['minItems', limit(() => t('notArraySome'), (n) => t('notArrayMin', { n }), 'minItems', '1')],
  'contains-message': ['minContains', (v) => t('contains', { n: n(v.minContains) })],
  'contains-range-message': ['minContains maxContains', (v) => t('containsRange', { min: n(v.minContains), max: n(v.maxContains) })],
  'contains-exact-message': ['minContains', (v) => t('containsExactly', { n: n(v.minContains) })],
  'contains-too-many-message': ['maxContains', limit(() => t('containsNone'), (n) => t('containsMax', { n }), 'maxContains', '0')],
  'contains-schema-message': ['minContains', (v) => t('containsSchema', { n: n(v.minContains), keyword: 'contains' })],
  'contains-schema-range-message': ['minContains maxContains', (v) => t('containsSchemaRange', { min: n(v.minContains), max: n(v.maxContains), keyword: 'contains' })],
  'contains-schema-exact-message': ['minContains', (v) => t('containsSchemaExactly', { n: n(v.minContains), keyword: 'contains' })],
  'uniqueItems-message': ['', () => t('unique')],
  'uniqueItems-success-message': ['', () => t('isUnique')],
  'uniqueItems-negated-message': ['', () => t('notUnique')],

  'maxProperties-message': ['maxProperties', limit(() => t('objectEmpty'), (n) => t('objectMax', { n }), 'maxProperties', '0')],
  'maxProperties-success-message': ['maxProperties', limit(() => t('isObjectEmpty'), (n) => t('isObjectMax', { n }), 'maxProperties', '0')],
  'maxProperties-negated-message': ['maxProperties', limit(() => t('notObjectEmpty'), (n) => t('notObjectMax', { n }), 'maxProperties', '0')],
  'minProperties-message': ['minProperties', limit(() => t('objectSome'), (n) => t('objectMin', { n }), 'minProperties', '1')],
  'minProperties-success-message': ['minProperties', limit(() => t('isObjectSome'), (n) => t('isObjectMin', { n }), 'minProperties', '1')],
  'minProperties-negated-message': ['minProperties', limit(() => t('notObjectSome'), (n) => t('notObjectMin', { n }), 'minProperties', '1')],
  'eachMatchingProperty-success-message': ['pattern', (v) => t('eachMatching', { pattern: regex(v.pattern) })],
  'eachMatchingProperty-negated-message': ['pattern count', (v) => t(v.count === '1' ? 'someMatching' : 'someMatchingAny', { pattern: regex(v.pattern) })],
  'noMatchingProperty-success-message': ['pattern', (v) => t('noMatching', { pattern: regex(v.pattern) })],
  'noMatchingProperty-negated-message': ['pattern', (v) => t('hasMatching', { pattern: regex(v.pattern) })],
  'eachAdditionalProperty-success-message': ['scope properties patterns', scoped(() => t('eachProperty'), (v) => t('eachOther', { names: v.properties }), (v) => t('eachUnmatched', { patterns: v.patterns }), (v) => t('eachOtherUnmatched', { names: v.properties, patterns: v.patterns }))],
  'eachAdditionalProperty-negated-message': ['scope properties patterns count', (v) => {
    const one = v.count === '1', names = v.properties, patterns = v.patterns;
    return scoped(() => t(one ? 'someProperty' : 'somePropertyAny'), () => t(one ? 'someOther' : 'someOtherAny', { names }), () => t(one ? 'someUnmatched' : 'someUnmatchedAny', { patterns }), () => t(one ? 'someOtherUnmatched' : 'someOtherUnmatchedAny', { names, patterns }))(v);
  }],
  'noAdditionalProperty-success-message': ['scope properties patterns', scoped(() => t('noProperty'), (v) => t('noOther', { names: v.properties }), (v) => t('noUnmatched', { patterns: v.patterns }), (v) => t('noOtherUnmatched', { names: v.properties, patterns: v.patterns }))],
  'noAdditionalProperty-negated-message': ['scope properties patterns', scoped(() => t('hasProperty'), (v) => t('hasOther', { names: v.properties }), (v) => t('hasUnmatched', { patterns: v.patterns }), (v) => t('hasOtherUnmatched', { names: v.properties, patterns: v.patterns }))],
  'eachPropertyName-success-message': ['', () => t('eachName')],
  'eachPropertyName-negated-message': ['count', (v) => t(v.count === '1' ? 'someName' : 'someNameAny')],
  'required-message': ['required count', (v) => t('missing', { names: v.required, n: n(v.count) })],
  'required-success-message': ['required count', (v) => t('hasRequired', { names: v.required, n: n(v.count) })],
  'required-negated-message': ['required count', (v) => t('lacksRequired', { names: v.required, n: n(v.count) })],
  'hasProperty-success-message': ['properties count', (v) => t('hasNamed', { names: v.properties, n: n(v.count) })],
  'hasProperty-negated-message': ['properties count', (v) => t('hasNotNamed', { names: v.properties, n: n(v.count) })],
  'dependentRequired-success-message': ['property required count', (v) => t('needs', { name: v.property, names: v.required, n: n(v.count) })],
  'dependentRequired-negated-message': ['property required count', (v) => t('needsNot', { name: v.property, names: v.required, n: n(v.count) })],

  'anyOf-message': ['', () => t('anyOf')],
  'oneOf-message': ['', () => t('oneOf')],
  'oneOf-multiple-matches-message': ['', () => t('onlyOneOf')],
  'oneOf-too-many-message': ['', () => t('tooManyOf')],
  'not-message': ['quantifier', (v) => t(v.quantifier === 'one' ? 'expectOne' : v.quantifier === 'all' ? 'expectAll' : 'expectSome')],
  'any-value-message': ['', () => t('anyValue')],
  'count-true-message': ['kind min max', (v) => {
    if (v.kind === 'atMost') return v.max === '0' ? t('trueNone') : t('trueMax', { n: n(v.max) });
    if (v.kind === 'between') return t('trueRange', { min: n(v.min), max: n(v.max) });
    return t(v.kind === 'exactly' ? 'trueExactly' : 'trueMin', { n: n(v.min) });
  }],
  'all-true-message': ['', () => t('trueAll')],
  'not-shown-message': ['count', (v) => t('more', { n: n(v.count) })],
  'details-not-shown-message': ['', () => t('noDetails')],
};

// Two characters that no schema has a use for.
const VALUE = '\uE000', IS = '\uE001';
const NUMBERS = /^(count|index|min|max|multipleOf|exclusive\w+|(min|max)\w+)$/;
const coded = (id: string, values: string) => id + values.split(' ').filter(Boolean).map((v) => VALUE + v + IS + place(v)).join('');
const place = (v: string) => (NUMBERS.test(v) ? `{ NUMBER($${v}, useGrouping: 0, maximumFractionDigits: 20) }` : `{ $${v} }`);
const FLUENT = Object.entries(SAY).map(([id, [values]]) => `${id} = ${id === 'count-true-message'
  // Fluent stops at a value that isn't given, and this message gets only the ones it needs.
  ? `{ $kind ->\n  [atMost] ${coded(id, 'kind max')}\n  [between] ${coded(id, 'kind min max')}\n *[other] ${coded(id, 'kind min')}\n}`
  : coded(id, values)}`).join('\n') + '\n';

const known = new Set<string>();
/** The language to ask the library for. It joins lists ("a, b, or c") the way that language does. */
export function errorLocale(): string {
  const { language } = toolsConfig();
  const locale = language === 'en' ? 'en-US' : language;
  if (!known.size) addTranslation('en-US', FLUENT);
  // Any other language falls back to those, so numbers always arrive in one form.
  if (!known.has(locale)) { if (locale !== 'en-US') addTranslation(locale, 'none = none\n'); known.add(locale); }
  return locale;
}

/** A message of the library as text. */
export function textOf(message: string): string {
  const [id, ...values] = message.split(VALUE);
  const say = SAY[id]?.[1];
  return say ? say(Object.fromEntries(values.map((x) => { const at = x.indexOf(IS); return [x.slice(0, at), x.slice(at + 1)]; }))) : message;
}
