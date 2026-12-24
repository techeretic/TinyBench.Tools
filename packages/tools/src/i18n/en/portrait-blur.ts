/** Other messages on this page are in image.ts and ai-model.ts. */
export default {
  subject: 'Sharper subject edges (adds the background remover’s small model)',
  strength: 'Blur strength',
  /** How gradually the blur grows with distance: 0% is a sharp cut-off, 100% a gentle fade. */
  falloff: 'Falloff',
  showPhoto: 'Show photo',
  showDepth: 'Show depth map',
  /** A button: goes back from the point that was tapped to the one the tool found. */
  autoFocus: 'Auto focus',
  needsModel: 'Download the depth model above to start.',
  scaled: 'This photo is larger than phones can edit, so it is saved at {w} × {h} px.',
  // Working
  estimating: 'Estimating depth…',
  finding: 'Finding the subject…',
  ready: 'Depth ready in {seconds} s, on this device. Tap the photo to choose what stays sharp.',
  /** {message} comes from the browser. */
  depthFailed: 'Couldn’t estimate depth: {message}',
  rendering: 'Rendering at full size…',
  saved: 'Saved {w} × {h} px, rendered in {seconds} s.',
  saveFailed: 'Couldn’t save the photo: {message}',
  // The picture, for screen readers
  depthPicture: 'Depth map: nearer is lighter',
  blurredPicture: 'The photo with the background blurred; select a point to focus there',
  photo: 'The photo',
  about: 'Depth model: an open model (Apache-2.0) with 8-bit weights, run on this device. Your photo never leaves it.',
  portraitFile: '{name}-portrait.{ext}',
} as const;
