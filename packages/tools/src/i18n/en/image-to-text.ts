/** Other messages on this page are in image.ts, ocr.ts and ai-model.ts. */
export default {
  language: 'Language of the text',
  drop: 'Drop, paste (Ctrl+V) or <u>browse</u> for a screenshot, photo or scan',
  dropMore: { one: '{n} image added: drop more, paste, or <u>browse</u>', other: '{n} images added: drop more, paste, or <u>browse</u>' },
  notAnImage: 'Choose an image: a screenshot, photo or scan.',
  /** The name of an image that was pasted. */
  pastedFile: 'pasted-{number}.png',
  images: 'Images',
  run: 'Read text',
  runMany: { other: 'Read text ({n} images)' },
  needsData: 'Download the recognition data above first.',
  progress: 'Reading progress',
  reading: 'Reading the image…',
  readingMany: 'Reading image {image} of {total}…',
  // The result
  textFrom: 'Text from {name}',
  noText: 'No text found in this image.',
  lines: { one: '{n} line', other: '{n} lines' },
  /** How sure the engine is, by its own estimate. */
  confidence: 'average confidence {percent}%',
  copyText: 'Copy text',
  copyTable: { other: 'Copy as table (CSV, {n} rows)' },
  allImages: 'All images (.txt)',
  allFile: 'text-from-images.txt',
} as const;
