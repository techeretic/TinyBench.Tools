/** Other messages on this page are in image.ts and ai-model.ts. */
export default {
  quick: 'Quick (small model)',
  fine: 'Fine edges (needs WebGPU)',
  quickNote: 'Works on any device, in about a second per photo. Edges around hair and fur are softer.',
  fineNote: 'Sharper edges around hair, fur and fine detail. Needs a graphics chip the browser can use (WebGPU).',
  drop: 'Drop photos here, or <u>browse</u>',
  dropMore: { one: '{n} image added: drop more, or <u>browse</u>', other: '{n} images added: drop more, or <u>browse</u>' },
  run: 'Remove background',
  runMany: { other: 'Remove backgrounds ({n} photos)' },
  removing: 'Removing the background: {done} of {total}…',
  fineFailed: 'Fine edges couldn’t start on this device’s graphics chip. Use Quick instead.',
  noMemory: 'This device ran out of memory for that model. Try Quick.',
  // The result
  result: '{name} with the background removed',
  compare: 'Before / after',
  /** The value of the slider above: how much of the picture shows the result. */
  afterShare: '{percent}% after',
  hardness: 'Edge hardness',
  shift: 'Grow or shrink the edge',
  // The new background
  transparent: 'Transparent',
  blurred: 'Blurred photo',
  image: 'Image',
  backgroundColor: 'Background color',
  blur: 'Blur',
  dropBackground: 'Drop a background image, or <u>browse</u>',
  dropAnotherBackground: 'Background image chosen: drop another, or <u>browse</u>',
  backgroundUnreadable: 'Couldn’t read that background image.',
  // Saving. {w}×{h} is the photo's size, {newW}×{newH} the saved one's.
  scaled: 'This photo is {w}×{h}. It’s saved at {newW}×{newH}, the largest size every browser, phones included, can draw.',
  downloadAll: { other: 'Download all ({n}, ZIP)' },
  sendOne: 'Send it to:',
  sendMany: 'Send them to:',
  toResizer: 'Image Resizer',
  toCompressor: 'Image Compressor',
  // Which model made the result, in a line of details
  usedQuick: 'quick',
  usedFine: 'fine edges',
  resultFile: '{name}.no-background.{ext}',
  zipFile: 'no-background.zip',
} as const;
