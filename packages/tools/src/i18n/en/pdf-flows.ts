export default {
  // Steps. The names say the same as the tools that do one of them, and as the list on the page.
  rotate: 'Rotate',
  rotateAbout: 'Turn every page by the same amount.',
  watermark: 'Add watermark',
  watermarkAbout: 'Draw text on every page.',
  'page-numbers': 'Page numbers',
  'page-numbersAbout': 'Number the pages, in any position and format.',
  compress: 'Compress',
  compressAbout: 'Make smaller copies. Lossy levels flatten pages to images.',
  merge: 'Merge',
  mergeAbout: 'Combine all the files, in order, into one PDF.',
  'to-images': 'PDF to images',
  'to-imagesAbout': 'Render every page as an image. Must be the last step.',
  protect: 'Protect',
  protectAbout: 'Add a password. Must be the last step; the password is typed at Run time.',
  // Their settings: turning
  turn: 'Turn every page',
  turnLeft: '−90° (left)',
  turnRight: '90° (right)',
  // Watermark
  text: 'Watermark text',
  /** What the watermark says at the start. It is written on the pages. */
  confidential: 'CONFIDENTIAL',
  layout: 'Layout',
  /** Once, in the middle of the page. */
  centered: 'Centered',
  /** Repeated over the whole page. */
  tiled: 'Tiled',
  angle: 'Angle',
  size: 'Size',
  /** A size in points. */
  points: '{n}pt',
  opacity: 'Opacity',
  // Page numbers
  position: 'Position',
  bottom: 'Bottom',
  top: 'Top',
  alignment: 'Alignment',
  left: 'Left',
  center: 'Center',
  right: 'Right',
  start: 'Start at',
  margin: 'Margin',
  skipFirst: 'Skip the first page (cover)',
  // Compress
  level: 'Level',
  lossless: 'Lossless (rewrite only)',
  balanced: 'Balanced',
  strong: 'Strong',
  extreme: 'Extreme',
  grayscale: 'Grayscale',
  /** Stamps are the watermark and the page numbers: what comes before this step becomes part of the image. */
  lossyNote: 'Lossy levels flatten each page to an image, so text, forms and metadata are lost. Put this step before stamps if you want them crisp.',
  mergeNote: 'Combines all the files, in the order dropped, into one PDF. Steps before this run on each file; steps after it run on the merged file.',
  imagesNote: 'Every page becomes an image, so this must be the last step. Very large pages are rendered at a lower resolution to fit memory.',
  // Protect: what it promises, and what it doesn't
  print: 'Allow printing',
  copy: 'Allow copying text',
  edit: 'Allow editing',
  protectNote: 'The password is typed when you run the flow, and is not saved in it. These permissions are advice readers are asked to follow, not a lock.',
  password: 'Password for the Protect step (this run only)',
  passwordHint: 'Typed for this run only. It is not saved in the flow, the saved recipes or a share link.',
  needsPassword: 'Enter a password for the Protect step first.',
  needsPasswordLong: 'Enter a password for the Protect step first. It is used for this run only and is not saved.',
  // The order of steps. {step} is a step's name, like "Protect".
  mustBeLast: '{step} must be the last step.',
  isLast: '{step} is the last step, so nothing can be added after it.',
  mergeOnce: 'A flow can only merge once.',
  /** The two names are steps: use the names above. */
  imagesOrProtect: 'This flow has both PDF to images and Protect. Only one of them can be the last step, so it wasn’t loaded.',
  // What the flow will do
  willMerge: 'All files are merged into one PDF.',
  willBeImages: 'The result is images, one per page.',
  willProtect: 'You will type a password when you run it. It is not saved in the flow.',
  /** {name} and {n} are what the person types. They stay as they are in every language. */
  patternHint: '{name} is the original name, {n} the file’s number. The extension follows the last step. With Merge, the merged file uses the first file’s name.',
  // Ready-made flows, and the names of their files
  numbered: 'Numbered and watermarked',
  smaller: 'Smaller copies',
  smallFile: '{name}-small',
  mergeAll: 'Merge into one PDF',
  mergedFile: '{name}-merged',
  /** A page saved as an image. {page} is like "003". */
  pageFile: '{name}-page-{page}',
  // PDFs
  drop: 'Drop PDFs here, or <u>browse</u>. They stay on your device.',
  dropMore: { one: '{n} PDF: drop more, or <u>browse</u>', other: '{n} PDFs: drop more, or <u>browse</u>' },
  leftOut: { one: '{n} file is not a PDF and was left out.', other: '{n} files are not a PDF and were left out.' },
  tooMany: { other: 'At most {n} PDFs at a time.' },
  tooBig: 'These PDFs are over 100 MB in total. Split them into smaller batches.',
  run: { one: 'Run on {n} PDF', other: 'Run on {n} PDFs' },
  clear: 'Clear PDFs',
  /** File sizes, like "5.20 MB → 1.10 MB for 3 results". */
  sizes: { one: '{before} → <b>{after}</b> for {n} result', other: '{before} → <b>{after}</b> for {n} results' },
  /** The ZIP's name when the flow's name has no letters. */
  zipFile: 'pdf-flow',
  // What just happened
  loadedShared: 'Loaded the shared flow “{name}”. Drop PDFs, then press Run.',
  running: { one: 'Running {name} on {n} PDF…', other: 'Running {name} on {n} PDFs…' },
  finished: { other: 'Done: {done} of {n} PDFs.' },
  finishedFailed: { other: 'Done: {done} of {n} PDFs, {failed} failed.' },
  // Errors
  notRecipe: 'This is not a PDF Flows recipe.',
  newerRecipe: 'This recipe was made by a newer version of PDF Flows.',
} as const;
