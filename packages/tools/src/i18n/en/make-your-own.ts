/** Make your own flow (#53): steps from any tools, in one flow. The image and PDF steps' own words are in image-flows and pdf-flows. */
export default {
  // What a step takes and gives. Short: they stand on a step's card, like "Images → PDF".
  image: 'Images',
  pdf: 'PDF',
  text: 'Text',
  /** A PDF that needs a password to open. */
  protected: 'Protected PDF',
  /** On a step's card: what it takes, an arrow, what it gives. */
  io: '{from} → {to}',
  // Groups in the list of steps to add
  imageSteps: 'Image steps',
  pdfSteps: 'PDF steps',
  textSteps: 'Text steps',
  // Steps of this page. The others have the names they have in Image Flows and PDF Flows.
  'image.to-pdf': 'Images to PDF',
  'image.to-pdfAbout': 'Put all the images, in order, into one PDF.',
  'pdf.to-imagesAbout': 'Render every page as an image. Image steps can follow.',
  'pdf.protectAbout': 'Add a password. Nothing can follow; the password is typed at Run time.',
  'pdf.to-text': 'PDF to text',
  'pdf.to-textAbout': 'Take the text out of every page. Scanned pages have none.',
  'text.replace': 'Find and replace',
  'text.replaceAbout': 'Replace a word, a phrase or a pattern everywhere.',
  'text.case': 'Change case',
  'text.caseAbout': 'Make all the text upper case, lower case or sentence case.',
  'text.clean': 'Clean up lines',
  'text.cleanAbout': 'Trim, remove empty or duplicate lines, and sort.',
  // Their settings
  /** In the PDF to text step: a line like "--- Page 2 ---" before each page's text. */
  markers: 'Mark where each page starts',
  marker: '--- Page {page} ---',
  /** Above the choices upper case, lower case, sentence case. */
  caseTo: 'Change to',
  noFind: 'Without a text to find, this step does nothing.',
  badPattern: 'This regular expression has a mistake: {reason}',
  /** Under Images to PDF. The step's name in quotes is "Remove photo details" from Image Flows. */
  toPdfNote: 'All the images become one PDF, one page each, in the order dropped. Photos go in with their photo details unless “{strip}” comes before this step.',
  toImagesNote: 'Every page becomes an image. Very large pages are rendered at a lower resolution to fit memory.',
  // The order of steps
  /** {step} and {prev} are names of steps. */
  cantFollow: '“{step}” can’t come after “{prev}”. Move or remove one of them.',
  /** {step} is a step's name, {gives} what it gives, like "PDF". */
  nextGets: 'After “{step}”, the next step gets: {gives}.',
  nothingFollows: '“{step}” is the last step, so nothing can be added after it.',
  /** Before any step is added. */
  startHere: 'Add a first step. It decides what the flow takes: images, PDFs or text files.',
  // What the flow will do
  willJoin: 'All files become one PDF.',
  /** Images to PDF is the first step. {strip} is the step "Remove photo details". */
  keepsDetails: 'Photos go into the PDF with their photo details (camera, date, location). Add “{strip}” before it to leave them out.',
  willProtect: 'You will type a password when you run it. It is not saved in the flow.',
  /** {name} and {n} are what the person types. They stay as they are in every language. */
  patternHint: '{name} is the original name, {n} the result’s number. The extension follows the last step. When files are joined, the result uses the first file’s name.',
  // Ready-made flows
  photosToPdf: 'Photos to one PDF',
  pagesToWeb: 'PDF pages to web images',
  textFromPdfs: 'Clean text from PDFs',
  // Files
  dropImage: 'Drop images here, or <u>browse</u>. They stay on your device.',
  dropPdf: 'Drop PDFs here, or <u>browse</u>. They stay on your device.',
  dropText: 'Drop text files here, or <u>browse</u>. They stay on your device.',
  dropMore: { one: '{n} file: drop more, or <u>browse</u>', other: '{n} files: drop more, or <u>browse</u>' },
  leftOut: { one: '{n} file is not what this flow takes and was left out.', other: '{n} files are not what this flow takes and were left out.' },
  tooMany: { other: 'At most {n} files at a time.' },
  /** {size} is like "200 MB". */
  tooBig: 'These files are over {size} in total. Run them in smaller batches.',
  run: { one: 'Run on {n} file', other: 'Run on {n} files' },
  clear: 'Clear files',
  file: 'File',
  /** While it runs. {name} is the step's name. */
  stepProgress: 'Step {step} of {steps}: {name}',
  results: { one: '{n} result', other: '{n} results' },
  failed: 'Could not be processed',
  /** The ZIP's name when the flow's name has no letters. */
  zipFile: 'my-flow',
  // What just happened
  loadedShared: 'Loaded the shared flow “{name}”. Drop files, then press Run.',
  running: { one: 'Running {name} on {n} file…', other: 'Running {name} on {n} files…' },
  finished: { one: 'Done: {n} result.', other: 'Done: {n} results.' },
  finishedFailed: { one: 'Done: {n} result, {failed} failed.', other: 'Done: {n} results, {failed} failed.' },
  cancelled: 'Cancelled. Nothing was kept.',
  // Errors
  notRecipe: 'This is not a flow made with Make your own flow.',
  newerRecipe: 'This flow was made by a newer version of this page.',
  needsPassword: 'Enter a password for the Protect step first.',
  password: 'Password for the Protect step (this run only)',
  passwordHint: 'Typed for this run only. It is not saved in the flow or in a share link.',
  cannotRead: 'This file can’t be read as text.',
  /** A PDF made of scanned pages. */
  noText: 'This PDF has no text in it. It may be a scan.',
  /** Find and replace was stopped on one file. */
  tooSlow: 'Find and replace took too long on this file and was stopped. Try a simpler pattern.',
  /** The steps made more files, or bigger ones, than can be kept. */
  tooMuch: 'These steps make more than can be kept in memory at once. Run fewer files at a time, or lower the resolution.',
  /** One file of several that were to become one PDF. */
  leftOutOfJoin: 'This file could not be read, so it was left out. The others were joined.',
  // Saving and deleting
  /** Save was pressed with the name of another saved flow. {button} is the Save button's name. */
  nameTaken: 'Another flow is saved as “{name}”. Press “{button}” again to replace it, or change the name.',
  /** {button} is the Delete button's name. */
  askDelete: 'Press “{button}” again to remove “{name}” from this browser.',
  /** Another flow was chosen while the open one has changes. {name} is the flow about to be opened. */
  unsaved: 'The flow you are working on has changes that are not saved. Opening “{name}” replaces it.',
  openAnyway: 'Open it',
  keepMine: 'Keep working on mine',
  /** Under the password box. The Protect step's engine is a file the page fetches the first time. */
  protectOffline: 'The Protect step downloads its encryption engine the first time it runs. After that it works offline.',
} as const;
