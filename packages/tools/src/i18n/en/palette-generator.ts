export default {
  base: 'Base color',
  /** Next to the base color, above a text box. */
  type: 'or type any CSS color',
  random: '↻ Random',
  // Color harmonies: colors that go together, by their place on the color wheel
  complementary: 'Complementary',
  analogous: 'Analogous',
  triadic: 'Triadic',
  /** Split complementary: the two neighbors of the opposite color. */
  split: 'Split',
  tetradic: 'Tetradic',
  /** One color, lighter and darker. */
  monochrome: 'Mono',
  invalid: 'That isn’t a color I can read.',
  scales: 'Shade scales (OKLCH, even lightness steps)',
  /** {step} is like 500, {color} is like "#0e7490". */
  copyShade: '{step} · {color} (click to copy)',
  cssVariables: 'CSS variables',
  /** The name in the code, like "brand" in "--brand-500". */
  name: 'Palette name',
} as const;
