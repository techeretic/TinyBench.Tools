export default {
  // Steps. The names say the same as the tools that do one of them, and as the list on the page.
  resize: 'Resize',
  resizeAbout: 'Fit inside a box. Never makes a photo bigger.',
  convert: 'Convert format',
  convertAbout: 'Save as JPEG, PNG or WebP.',
  compress: 'Compress',
  compressAbout: 'Lower quality for smaller JPEG and WebP files.',
  watermark: 'Add watermark',
  watermarkAbout: 'Draw text on every photo.',
  strip: 'Remove photo details',
  stripAbout: 'Remove the camera details and location, or only the location.',
  // Their settings
  maxWidth: 'Max width (px, 0 = any)',
  maxHeight: 'Max height (px, 0 = any)',
  quality: 'Quality',
  text: 'Watermark text',
  /** What the watermark says at the start. People change it, and it is written on their photos. */
  yourName: '© Your name',
  position: 'Position',
  color: 'Colour',
  size: 'Size',
  opacity: 'Opacity',
  br: 'Bottom right',
  bl: 'Bottom left',
  bc: 'Bottom centre',
  tr: 'Top right',
  tl: 'Top left',
  tc: 'Top centre',
  mc: 'Centre',
  tile: 'Tiled across the photo',
  /** Above the two choices that follow. */
  remove: 'Remove',
  removeAll: 'All photo details (camera, date, location)',
  removeLocation: 'Only the location',
  // What a flow does to the photo details: this has to be exactly right in every language
  detailsRemoved: 'Photo details (camera, date, location) are removed.',
  locationRemoved: 'The location is removed. Other camera details are kept.',
  detailsKept: 'Camera details, including the location, are kept where the format allows. Add “Remove photo details” to remove them.',
  /** {name} and {n} are what the person types. They stay as they are in every language. */
  patternHint: '{name} is the original name, {n} the photo’s number. The extension follows the format.',
  // Ready-made flows, and the names of their files
  webReady: 'Web-ready photos',
  webFile: '{name}-web',
  /** It removes only the location; the camera and the date stay. The name must not promise more. */
  shareWithoutLocation: 'Share without location',
  // Photos
  drop: 'Drop photos here, or <u>browse</u>. They stay on your device.',
  dropMore: { one: '{n} photo: drop more, or <u>browse</u>', other: '{n} photos: drop more, or <u>browse</u>' },
  leftOut: { one: '{n} file is not an image and was left out.', other: '{n} files are not an image and were left out.' },
  run: { one: 'Run on {n} photo', other: 'Run on {n} photos' },
  clear: 'Clear photos',
  photo: 'Photo',
  /** File sizes, like "5.20 MB → 1.10 MB for 3 photos". */
  sizes: { one: '{before} → <b>{after}</b> for {n} photo', other: '{before} → <b>{after}</b> for {n} photos' },
  /** The ZIP's name when the flow's name has no letters. */
  zipFile: 'image-flow',
  // What just happened
  loadedShared: 'Loaded the shared flow “{name}”. Drop photos, then press Run.',
  running: { one: 'Running {name} on {n} photo…', other: 'Running {name} on {n} photos…' },
  finished: { other: 'Done: {done} of {n} photos.' },
  finishedFailed: { other: 'Done: {done} of {n} photos, {failed} failed.' },
  // Errors
  notRecipe: 'This is not an Image Flows recipe.',
  newerRecipe: 'This recipe was made by a newer version of Image Flows.',
  cannotOpen: 'This browser can’t open this file as an image.',
} as const;
