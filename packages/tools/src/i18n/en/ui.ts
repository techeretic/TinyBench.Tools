/** Parts and words that many tools share (src/components/ui.tsx). Tools reach them as `tu`. */
export default {
  copy: 'Copy',
  copied: 'Copied',
  copiedAnnounce: 'Copied to clipboard',
  download: 'Download',
  downloadAll: 'Download all',
  downloadZip: 'Download all (ZIP)',
  /** {format} is like "PNG", or the name of a file. */
  downloadAs: 'Download {format}',
  remove: 'Remove',
  clear: 'Clear',
  cancel: 'Cancel',
  reset: 'Reset',
  /** Stops what the tool is doing. What is already there stays. */
  stop: 'Stop',
  saving: 'Saving…',
  // Drop area
  dropFiles: 'Drop files here, or <u>browse</u>',
  dropFile: 'Drop a file here, or <u>browse</u>',
  dropPdf: 'Drop a PDF here, or <u>browse</u>',
  /** The file that is open. {size} is like "1.2 MB", or "3 pages · 1.2 MB". */
  dropReplace: '<b>{name}</b> · {size} — drop another to replace',
  /** A file that isn't a PDF was added. */
  choosePdf: 'Choose a PDF file.',
  dropPrivate: 'Nothing is uploaded. It stays on this device.',
  dropMany: 'Let go to add them',
  dropOne: 'Let go to add it',
  trySample: 'Try with a sample',
  preparingSample: 'Preparing the sample…',
  sampleFailed: 'Couldn’t prepare the sample in this browser.',
  // A new size next to the old one
  smaller: '−{percent}% smaller',
  larger: '+{percent}% larger',
  sameSize: 'Same size',
  // File sizes
  bytes: '{size} B',
  kilobytes: '{size} KB',
  megabytes: '{size} MB',
  gigabytes: '{size} GB',
  // Counts
  pages: { one: '{n} page', other: '{n} pages' },
  files: { one: '{n} file', other: '{n} files' },
  // Pages and previews
  /** One page, by its number. */
  page: 'Page {page}',
  /** Between the buttons to the previous and the next page. */
  pageOf: 'Page {page} of {total}',
  previousPage: 'Previous page',
  nextPage: 'Next page',
  previewPage: 'Preview · page {page}',
  /** A page or its preview is being drawn. */
  rendering: 'Rendering…',
  /** A setting and its value, on a slider: "Head size: 100%", "Exposure: 0.5 EV". */
  setting: '{label}: {value}',
  percent: '{n}%',
  // Image and PDF settings
  quality: 'Quality: {percent}%',
  outputFormat: 'Output format',
  format: 'Format',
  resolution: 'Resolution',
  /** A resolution to choose, like "150 DPI". */
  dpi: '{dpi} DPI',
  // How code is laid out
  /** An indent of {n} spaces. */
  spaces: { one: '{n} space', other: '{n} spaces' },
  /** An indent with the Tab key's character. */
  tab: 'Tab',
  /** Makes code as short as it can be. */
  minify: 'Minify',
  bold: 'Bold',
  color: 'Color',
  /** The size of text that goes on a page, in points. */
  sizePt: 'Size: {size}pt',
  same: 'Same',
  // A list that can be put in order
  moveUp: 'Move up',
  moveDown: 'Move down',
  moveItemUp: 'Move {item} up',
  moveItemDown: 'Move {item} down',
  removeItem: 'Remove {item}',
  // The whole tool
  toolMissing: 'Tool not found.',
  toolLoading: 'Loading tool…',
  listen: 'Listen',
  networkRequests: 'Sends requests straight from your browser to the address you enter, with no proxy. If that server redirects a request, your browser follows it. None of it goes to TinyBench.',
  /** {what} comes from the tool, like "your message". */
  networkNote: 'Sends {what} straight from your browser to the address you enter, with no proxy. If that server redirects a request, your browser follows it. None of it goes to TinyBench.',
} as const;
