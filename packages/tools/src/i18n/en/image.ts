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
  unreadableNamed: 'Couldn’t read {name}. This browser may not support its format.',
  /** None of the files that were dropped is an image. */
  noImages: 'Those files aren’t images.',
  /** {message} comes from the browser. */
  failed: 'Something went wrong: {message}',
  background: 'Background',
} as const;
