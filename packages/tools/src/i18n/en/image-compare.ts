/** Image Compare, with its verdicts (src/lib/image-compare.ts). */
export default {
  dropFirst: 'First image (before), or drop both. <u>Browse</u>',
  dropSecond: 'Second image (after), or <u>browse</u>',
  dropFirstAnother: 'First: {name}. Drop another, or <u>browse</u>',
  dropSecondAnother: 'Second: {name}. Drop another, or <u>browse</u>',
  // Ways to look at the two images
  view: 'View',
  slider: 'Slider',
  side: 'Side by side',
  /** One image faded over the other. */
  onion: 'Onion skin',
  diff: 'Difference',
  swap: 'Swap',
  /** {a} and {b} are like "400 × 300". */
  sizesDiffer: 'The sizes differ ({a} and {b}).',
  lineUp: 'Line up',
  fit: 'Scale the second to fit',
  topleft: 'Top-left, actual size',
  scaled: 'Compared at {w} × {h}, scaled down to 16 megapixels, the most phone browsers can draw.',
  /** The line between the two images. */
  divider: 'Divider',
  secondOpacity: 'Second image opacity',
  drag: 'Drag to compare: first image on the left, second on the right',
  firstImage: 'First image: {name}',
  secondImage: 'Second image: {name}',
  // The difference
  diffStyle: 'Difference style',
  heat: 'Heat map',
  marked: 'Marked pixels',
  threshold: 'Threshold',
  /** Soft edges of shapes and letters, which change a little from one drawing to the next. */
  countEdges: 'Count anti-aliased edges',
  heatPicture: 'Heat map of the differences',
  markedPicture: 'Differing pixels marked',
  heatLegend: 'Grey: unchanged. A faint pink tint: a tiny change, such as compression noise. Red to yellow to white: small to large change.',
  markedLegend: 'Red: pixels that differ (blue where the second image is darker). Yellow: anti-aliased edges, not counted unless you choose to.',
  // The numbers
  comparing: 'Comparing…',
  identical: 'The images are identical, pixel for pixel.',
  belowThreshold: 'No visible difference: the pixels differ only slightly, below the threshold.',
  veryClose: 'Very close: small differences, hard to see.',
  similar: 'Similar, with some visible differences.',
  different: 'Clearly different.',
  /** A share, like "4.17%". */
  differingShare: 'Pixels that differ',
  /** A count, like "5,000". */
  differingCount: 'Differing pixels',
  ssim: 'SSIM (1 = same)',
  /** The value of PSNR when nothing differs. */
  infinite: '∞ (identical)',
  comparedAt: 'Compared at {w} × {h} in {ms} ms.',
  explain: 'SSIM compares structure and brightness the way eyes do (above 0.98 is usually invisible). PSNR measures noise: above 40 dB is excellent, 30 to 40 dB good.',
  compareFailed: 'Couldn’t compare the images: {message}',
  ssimFailed: 'Couldn’t work out SSIM: {message}',
  // Downloads
  downloadDiff: 'Download difference (PNG)',
  downloadSide: 'Download side by side (PNG)',
  heatFile: 'difference-heat-map.png',
  markedFile: 'difference-marked.png',
  sideFile: 'side-by-side.png',
} as const;
