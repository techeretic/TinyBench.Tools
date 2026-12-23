export default {
  drop: 'Paste a screenshot (⌘V or Ctrl+V), drop one here, or <u>browse</u>',
  dropAnother: 'Drop or paste another screenshot to replace this one',
  paste: 'Paste from clipboard',
  noImage: 'There’s no image on the clipboard. Take a screenshot first, or drop a file.',
  pasteBlocked: 'This browser didn’t allow reading the clipboard. Press ⌘V or Ctrl+V instead.',
  // Saving
  copy: 'Copy image',
  download: 'Download PNG',
  outputSize: 'Output size',
  copied: 'Copied a {w} × {h} image. Paste it anywhere.',
  copyBlocked: 'This browser didn’t allow copying images. Use Download instead.',
  saved: 'Saved {file}: {w} × {h}, {size}.',
  saveFailed: 'This browser couldn’t save the image.',
  scaled: 'Scaled down to about 16 megapixels, the most phones can display.',
  preview: 'Styled screenshot preview',
  /** The file name of a screenshot that was pasted, without its ending. */
  pastedName: 'screenshot',
  /** {scale} is empty, "@2x" or "@3x". */
  styledFile: '{name}.styled{scale}.png',
  // Drawing on it
  draw: 'Draw on the screenshot',
  box: 'Box',
  arrow: 'Arrow',
  text: 'Text',
  /** The tool that covers an area with a filled box, so nothing under it can be read. Not the outline (box). */
  cover: 'Solid box',
  blur: 'Blur',
  pixelate: 'Pixelate',
  textToPlace: 'Text to place',
  /** The first text to place. People change it, and it is drawn on their picture. */
  lookHere: 'Look here',
  placeText: 'Click the screenshot to place the text.',
  coverHint: 'Drag over anything private. Nothing of what is under the box is in the saved image.',
  /** Names the cover tool above. */
  hide: 'Drag over the area. The pixels are changed, so it can’t be undone in the saved image. For passwords, account numbers and the like, use Solid box.',
  dragToDraw: 'Drag on the screenshot to draw.',
  // What was drawn, in order, to remove again
  boxMark: 'Box {i}',
  arrowMark: 'Arrow {i}',
  textMark: 'Text {i}: “{text}”',
  coverMark: 'Solid box {i}',
  blurMark: 'Blurred area {i}',
  pixelateMark: 'Pixelated area {i}',
  // Background
  gradient: 'Gradient',
  image: 'Image',
  none: 'Transparent',
  backgroundColor: 'Background color',
  chooseImage: 'Choose a background image…',
  changeImage: 'Change background image…',
  imageUnreadable: 'That background couldn’t be opened as an image.',
  backgroundBlur: 'Background blur',
  // Style
  padding: 'Padding',
  radius: 'Corner radius',
  shadow: 'Shadow',
  noShadow: 'None',
  shape: 'Shape',
  /** As large as the screenshot and its padding. */
  fit: 'Fit',
  /** The picture shown with a link on social sites. */
  linkCard: 'Link card',
  frame: 'Window frame',
  noFrame: 'No frame',
  lightWindow: 'Light window',
  darkWindow: 'Dark window',
  address: 'Address bar text (optional)',
  watermark: 'Watermark or handle (optional)',
  /** An example of a handle. */
  you: '@you',
  takenOn: 'Screenshot taken on',
  standard: 'Standard screen',
  highDensity: 'High-density screen',
  exact: 'At {density}× output the screenshot keeps every pixel exactly.',
} as const;
