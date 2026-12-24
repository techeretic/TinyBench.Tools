export default {
  /** What to do: lay the query out so it is easy to read. */
  format: 'Format',
  dialect: 'Dialect',
  /** The SQL that every database understands. */
  standard: 'Standard SQL',
  // Keywords like SELECT in capitals, in small letters, or as they are
  upper: 'UPPER',
  lower: 'lower',
  keep: 'Keep',
  formatted: 'Formatted',
  minified: 'Minified',
  /** Only on pages that aren't in English, above the parser's own message. */
  bad: 'This SQL can’t be read. Check that the dialect is right. The parser says (in English):',
} as const;
