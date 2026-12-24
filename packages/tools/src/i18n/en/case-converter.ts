export default {
  /** Text to try the tool with. A sentence with every letter of the alphabet is nice to have here. */
  sample: 'the quick brown fox jumps over the lazy dog',
  text: 'Text to convert',
  // Names of the styles, each written in its own style. camelCase, snake_case and the like are the same everywhere.
  upper: 'UPPER CASE',
  lower: 'lower case',
  title: 'Title Case',
  sentence: 'Sentence case',
  alt: 'aLtErNaTiNg',
  /** Words that Title Case leaves in lower case, with spaces between them: articles, short prepositions, "and", "or". */
  smallWords: 'a an and as at but by for in of on or the to via vs',
  note: 'Buttons transform the text above in place.',
} as const;
