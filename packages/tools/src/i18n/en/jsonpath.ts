/**
 * What is wrong with a JSONPath query (src/lib/jsonpath.ts). A caret below the query points at the
 * place. Signs like * and [ and names like count() are part of the language and stay as they are.
 */
export default {
  /** {what} is one sign, like ]. */
  expected: 'Expected “{what}”.',
  expectedEither: 'Expected “{a}” or “{b}”.',
  spaceBefore: 'No spaces are allowed before $.',
  start: 'A JSONPath query starts with $.',
  spaceAfter: 'No spaces are allowed at the end.',
  unexpected: 'Unexpected “{what}”.',
  afterDots: 'Expected a name, * or [ after “..”.',
  afterDot: 'Expected a name or * after “.”.',
  selector: 'Expected a name, index, slice, * or ? filter.',
  indexZeros: 'Indexes can’t have leading zeros or be -0.',
  indexRange: 'Index out of range.',
  openString: 'Unterminated string.',
  /** {escape} is \u, with four hexadecimal digits after it. */
  badEscape: 'Bad {escape} escape.',
  surrogate: 'Unpaired surrogate in {escape} escape.',
  unknownEscape: 'Unknown escape {escape}.',
  controlChar: 'Control characters must be escaped in strings.',
  notWhat: '“!” must be followed by a query, function or (…).',
  /** {example} is !(a == b). */
  notCompare: '“!” can’t negate a comparison; wrap it in parentheses: {example}.',
  /** {call} is like "length()", {example} like "length(…) > 0". */
  returnsValue: '{call} returns a value; compare it, e.g. {example}.',
  literalAlone: 'A literal on its own isn’t a test; compare it with something.',
  notSingular: 'Only a singular query (one name or index per step) can be compared.',
  isTest: '{call} is a test, not a value, so it can’t be compared.',
  numberZeros: 'Numbers can’t have leading zeros.',
  unknownFunction: 'Unknown function {call}. Available: {names}.',
  takesQuery: '{call} takes a query.',
  arguments: { one: '{call} takes {n} argument.', other: '{call} takes {n} arguments.' },
  inFilter: 'Unexpected “{what}” in filter.',
  filterEnd: 'Filter ended early.',
} as const;
