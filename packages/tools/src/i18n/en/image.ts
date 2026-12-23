/** Text many image tools share, and the errors of src/lib/image.ts. */
export default {
  /** {type} is like "image/webp". */
  cannotEncode: 'This browser cannot encode {type}',
  drop: 'Drop an image here, or <u>browse</u>',
  /** An image is open already. */
  dropAnother: '{name}: drop another, or <u>browse</u>',
  unreadable: 'Couldn’t read that image. This browser may not support its format.',
  notAnImage: 'That file couldn’t be opened as an image.',
  notAnImageNamed: '{name} couldn’t be opened as an image.',
} as const;
