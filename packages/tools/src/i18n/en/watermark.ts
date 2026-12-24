/** Text and logos on an image (src/lib/watermark.ts). */
export default {
  // Fonts. The names go in a list to choose from.
  sans: 'Sans',
  'sans-bold': 'Sans bold',
  script: 'Handwriting',
  /** The font this device has, so it can look different elsewhere. */
  serif: 'Serif (this device’s)',
  mono: 'Monospace (this device’s)',
  noFontList: 'Could not load the font list.',
} as const;
