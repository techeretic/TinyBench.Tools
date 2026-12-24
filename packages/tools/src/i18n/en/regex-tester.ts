export default {
  /** {first} and {second} are email addresses. */
  sample: 'Contact {first} or {second} for details.',
  pattern: 'Pattern',
  flags: 'Flags',
  // What a flag does. JavaScript calls them g, i, m, s, u and y.
  g: 'global',
  i: 'ignore case',
  m: 'multiline',
  s: 'dotAll',
  u: 'unicode',
  y: 'sticky',
  /** Only on pages that aren't in English, above the browser's own message. */
  bad: 'This isn’t a valid regular expression. The browser says:',
  text: 'Test text',
  matches: { one: '{n} match', other: '{n} matches' },
  moreThan: { one: 'More than {n} match', other: 'More than {n} matches' },
  /** Where the match starts, counted from 0. */
  index: 'Index',
  match: 'Match',
  groups: 'Groups',
  firstRows: { one: 'The table has the first {n} match.', other: 'The table has the first {n} matches.' },
  firstMarked: { one: 'The first {n} match is marked in the text.', other: 'The first {n} matches are marked in the text.' },
  /** {codes} is $1, $<name>. */
  replace: 'Replace with (supports {codes})',
  result: 'Result',
} as const;
