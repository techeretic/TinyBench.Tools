/** Text many image tools share, and the errors of src/lib/image.ts. */
export default {
  /** {type} is like "image/webp". */
  cannotEncode: 'This browser cannot encode {type}',
  drop: 'Drop an image here, or <u>browse</u>',
  dropPhoto: 'Drop a photo, or <u>browse</u>',
  /** An image is open already. */
  dropAnother: '{name}: drop another, or <u>browse</u>',
  unreadable: 'Couldn’t read that image. This browser may not support its format.',
  notAnImage: 'That file couldn’t be opened as an image.',
  notAnImageNamed: '{name} couldn’t be opened as an image.',
  unreadableNamed: 'Couldn’t read {name}. This browser may not support its format.',
  tooBig: 'This browser could not create an image of that size.',
  /** None of the files that were dropped is an image. */
  noImages: 'Those files aren’t images.',
  /** {message} comes from the browser. */
  failed: 'Something went wrong: {message}',
  background: 'Background',
  photoUnreadable: 'Couldn’t read {name}. Choose a JPEG, PNG or WebP photo.',
  /** A list of the photos that were added, and a button to look at one. */
  photos: 'Photos',
  show: 'Show {name}',
} as const;
