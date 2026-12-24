/** Other messages on this page are in image.ts and ai-model.ts. */
export default {
  brush: 'Brush',
  zoom: 'Zoom',
  undo: 'Undo',
  redo: 'Redo',
  showEdited: 'Show edited',
  showOriginal: 'Show original',
  /** {w} × {h} is the photo's size. */
  paint: 'Paint over what you want to remove; it is filled in when you let go. {w} × {h} px.',
  needsModel: 'Download the model above to start erasing.',
  scaled: 'This photo is larger than phones can edit, so it was scaled to {w} × {h} px.',
  filling: 'Filling in…',
  filled: 'Filled in {seconds} s, on this device.',
  /** {message} comes from the browser. */
  failed: 'Couldn’t fill that area: {message}',
  // The photo, for screen readers
  original: 'The original photo',
  edited: 'The photo being edited',
  about: 'Inpainting model: an open model (Apache-2.0) with 8-bit weights, run on this device. Your photo never leaves it.',
  editedFile: '{name}-edited.{ext}',
} as const;
