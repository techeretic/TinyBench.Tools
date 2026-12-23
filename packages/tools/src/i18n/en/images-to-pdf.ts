export default {
  drop: 'Drop JPG, PNG, or WebP images here, or <u>browse</u>',
  pageSize: 'Page size',
  /** The US paper size, 8.5 × 11 inches. */
  letter: 'Letter',
  /** Each page gets the size of its image. */
  fit: 'Fit image',
  orientation: 'Orientation',
  auto: 'Auto',
  portrait: 'Portrait',
  landscape: 'Landscape',
  margin: 'Margin',
  marginNone: 'None',
  marginSmall: 'Small',
  marginLarge: 'Large',
  /** Followed by an arrow and the number of pages. */
  images: { one: '{n} image', other: '{n} images' },
  create: 'Create PDF',
  creating: 'Creating…',
  /** The name of the new file. */
  fileName: 'images.pdf',
  /** {reason} is the browser's own text. */
  unreadable: 'Could not read one of the images: {reason}',
} as const;
