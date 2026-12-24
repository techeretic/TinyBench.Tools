export default {
  /** Titles to try the tool with, one per line. Keep an accent, an & and a +. */
  sample: '10 Tips for Writing Better Café Menus — 2026 Edition!\nWhat’s new in Astro & React?\nÜber-fast PDFs: Merge, Split + Compress',
  lowercase: 'Lowercase',
  dropSmall: 'Drop small words (a, the, of…)',
  /** The words that "Drop small words" leaves out, with spaces between them. Accents don't matter. */
  smallWords: 'a an and are as at be but by for from how in into is it of on or the this to was what when where who why with your',
  // What becomes of &, @, % and + in a slug
  and: 'and',
  at: 'at',
  percent: 'percent',
  plus: 'plus',
  maxLength: 'Max length',
  maxLengthLabel: 'Maximum length, 0 for none',
  copyAll: 'Copy all',
  input: 'Titles, one per line',
  output: 'Slugs',
  note: 'Accents are removed (café → cafe), & becomes “and”, and letters from other scripts are kept.',
} as const;
