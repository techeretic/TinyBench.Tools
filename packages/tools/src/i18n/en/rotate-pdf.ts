export default {
  // Buttons that turn every page
  allLeft: 'All left',
  allRight: 'All right',
  flipAll: 'Flip all 180°',
  hint: 'Click a page to turn it 90°.',
  rotated: '{changed} of {total} pages rotated.',
  save: 'Save rotated PDF',
  /** A page, for screen readers. */
  pageLabel: 'Page {page}, rotated {degrees} degrees. Click to rotate.',
  /** The name of the new file. {name} is the old one. */
  fileName: '{name}-rotated.pdf',
} as const;
