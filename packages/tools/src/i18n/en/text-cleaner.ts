export default {
  /** Messy lines to try the tool with. Keep the extra spaces, the empty and the double lines, and the curly quotes. */
  sample: '  banana  \napple\n\nBanana\ncherry   pie\napple\n<b>bold</b> “quoted”\n',
  trim: 'Trim each line',
  spaces: 'Collapse repeated spaces',
  empty: 'Remove empty lines',
  dedupe: 'Remove duplicate lines',
  /** Comes after "Remove duplicate lines", as a choice of its own. */
  dedupeCase: '…ignoring case',
  html: 'Strip HTML tags',
  /** “ ” ‘ ’ „ become " and '. */
  quotes: 'Straighten smart quotes',
  sort: 'Sort lines A→Z',
  sortDesc: 'Sort Z→A',
  reverse: 'Reverse line order',
  number: 'Number lines',
  find: 'Find',
  optional: 'Optional',
  replaceWith: 'Replace with',
  groups: 'Use $1 for groups',
  regex: 'Regex',
  input: { one: 'Input · {n} line', other: 'Input · {n} lines' },
  result: { one: 'Result · {n} line', other: 'Result · {n} lines' },
  /** Comes after "Result · 5 lines · ": how many places were replaced. */
  replaced: { one: '{n} replaced', other: '{n} replaced' },
  resultLabel: 'Result',
  useResult: 'Use result as input',
} as const;
