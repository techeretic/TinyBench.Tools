export default {
  drop: 'Drop an image, paste one, or <u>browse</u>',
  dropAnother: '{name}: drop another, paste, or <u>browse</u>',
  /** For screen readers: the image, and how to pick from it. */
  image: 'Image. Move the pointer or use the arrow keys (Shift for 10 pixels), then click or press Enter to pick the color.',
  /** Where the pixel is. */
  at: 'at {x}, {y}',
  pick: 'Pick this color',
  copyHex: 'Copy hex',
  scaled: 'This image is large, so it was scaled to {w}×{h} for sampling.',
  // The colors the person picked
  picked: 'Picked',
  copyAll: 'Copy all',
  pickedColors: 'Picked colors',
  // The image's palette
  mainColors: 'Main colors',
  count: 'Number of colors',
  colors: { one: '{n} color', other: '{n} colors' },
  add: 'Add {color} to picked colors',
  cssVariables: 'CSS variables',
  /** {ext} is css or json. */
  file: 'palette.{ext}',
} as const;
