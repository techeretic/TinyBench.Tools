/** Redacting removes what is under a box from the saved file. It must never read as "covering" it. */
export default {
  intro: 'Draw black boxes over anything you need to hide. When you save, each page with a box is rebuilt as an image with the boxes burned in, so the hidden text and images are gone from the file, not just covered.',
  // Finding text
  find: 'Find text to redact',
  findExample: 'A name, number or word',
  boxAll: 'Box all matches',
  searching: 'Searching…',
  boxedOnPage: { one: 'Boxed {n} match on page {page}. Check each one before saving.', other: 'Boxed {n} matches on page {page}. Check each one before saving.' },
  /** {pages} are page numbers, like "2, 5, 9". */
  boxedOnPages: { other: 'Boxed {n} matches on pages {pages}. Check each one before saving.' },
  noMatches: 'No matches in the text layer. Scanned pages have no text to search: draw boxes instead.',
  /** Find Personal Info is another tool, which can open a PDF here. */
  fromFindPersonalInfo: {
    one: '{n} box was placed over personal information found by Find Personal Info. Check each one, and add or remove boxes, before saving.',
    other: '{n} boxes were placed over personal information found by Find Personal Info. Check each one, and add or remove boxes, before saving.',
  },
  // Boxes on the pages
  boxes: { one: '{n} box here, {total} in all', other: '{n} boxes here, {total} in all' },
  clearPage: 'Clear page',
  pageLabel: 'Page {page}. Drag to draw a redaction box.',
  boxLabel: 'Redaction box. Arrow keys move it, Alt with arrows resizes, Delete removes.',
  removeBox: 'Remove box',
  /** Followed by a button for each page. */
  pagesWithBoxes: 'Pages with boxes:',
  // Saving
  quality: 'Quality of redacted pages',
  standard: 'Standard ({dpi} dpi)',
  high: 'High ({dpi} dpi)',
  print: 'Print ({dpi} dpi)',
  save: 'Save redacted PDF',
  preparing: 'Preparing…',
  savingPage: 'Page {page} of {total}…',
  another: 'Open another PDF',
  note: 'Pages with a box become images, so their text can no longer be selected or searched. Pages without boxes are kept exactly as they were. The file’s title, author and other details are not copied.',
  saved: { one: 'Saved. {n} page was redacted; {size}.', other: 'Saved. {n} pages were redacted; {size}.' },
  saveFailed: 'Could not save the redacted PDF.',
  fileName: '{name}-redacted.pdf',
} as const;
