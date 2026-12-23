export default {
  /** Text to try the tool with. The dates stay as they are: the sample rule turns them around. */
  sample: 'Dear Customer,\n\nYour order #1042 shipped on 2026-12-01 and should arrive by 2026-12-05.\nOrder #1043 shipped on 2026-12-02.\n\nContact support@example.com with questions.',
  text: 'Text',
  find: 'Find',
  /** With more than one rule. {rule} is its number. */
  findRule: '{rule}. Find',
  replaceWith: 'Replace with',
  /** $1, $<name> and $& are typed as they are. */
  groups: '$1, $<name>, $& for matches',
  removeRule: 'Remove rule {rule}',
  regex: 'Regular expression',
  matchCase: 'Match case',
  wholeWord: 'Whole word',
  /** The regular expression has a mistake. */
  invalid: 'Invalid',
  matches: { one: '{n} match', other: '{n} matches' },
  addRule: 'Add rule',
  escapes: 'Read <code>\\n</code> and <code>\\t</code> as new line and tab',
  order: 'Rules run top to bottom, each on the result of the one before.',
  matchesTitle: 'Matches',
  matchesOf: 'Matches for rule {rule}',
  result: 'Result',
  replacements: { one: '{n} replacement', other: '{n} replacements' },
  fileName: 'replaced.txt',
  useResult: 'Use as input',
} as const;
