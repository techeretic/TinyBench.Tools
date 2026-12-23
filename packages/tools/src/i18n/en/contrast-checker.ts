/** Uses the words of WCAG, the accessibility guidelines: take those of the translation people know. */
export default {
  textColor: 'Text color',
  backgroundColor: 'Background color',
  /** For screen readers. {label} is one of the two colors above. */
  pick: '{label}: pick a color',
  /** The button that exchanges the two colors. */
  swap: 'Swap',
  // Examples of text in the two colors
  large: 'Large heading text',
  /** Any short text. A sentence with every letter of the alphabet is best. */
  body: 'Normal body text looks like this. The quick brown fox jumps over the lazy dog.',
  invalid: 'Enter two valid colors.',
  ratio: 'Contrast ratio',
  // The result for each requirement
  pass: 'Pass',
  fail: 'Fail',
  /** {ratio} is the lowest ratio that passes, like 4.5. AA and AAA are the levels of WCAG. */
  aaNormal: 'AA · normal text ({ratio})',
  aaLarge: 'AA · large text ({ratio})',
  aaaNormal: 'AAA · normal text ({ratio})',
  aaaLarge: 'AAA · large text ({ratio})',
  ui: 'UI components ({ratio})',
  /** What large text is: {regular} is 24, {bold} is 18.66. */
  note: 'Large text means at least {regular}px regular, or {bold}px bold. Transparency is ignored.',
} as const;
