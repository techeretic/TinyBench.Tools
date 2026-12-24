export default {
  pick: 'Pick a color',
  /** {examples} is CSS code, like "#fff, rgb(…), tomato". */
  placeholder: 'Any CSS color: {examples}',
  /** What was typed isn't a color. */
  invalid: 'Not a color the browser recognizes.',
  /** Lighter (tints) and darker (shades) versions of the color. */
  scale: 'Tints and shades (click to select)',
} as const;
