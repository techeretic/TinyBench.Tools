export default {
  /** Two short texts to compare. The second one has one line changed and one added. */
  sampleBefore: 'The quick brown fox\njumps over\nthe lazy dog.\nThe end.',
  sampleAfter: 'The quick brown fox\nleaps over\nthe lazy dog.\nThe end.\nP.S. hello',
  original: 'Original',
  changed: 'Changed',
  whitespace: 'Ignore whitespace',
  case: 'Ignore case',
  tooLong: 'These texts are too long to compare in the browser. Try them in parts of a few thousand lines.',
} as const;
