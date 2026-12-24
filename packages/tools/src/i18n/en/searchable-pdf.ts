/** Other messages on this page are in ocr.ts and ai-model.ts. */
export default {
  drop: 'Drop a scanned PDF, or <u>browse</u>',
  dropReplace: { one: '{name} ({n} page, {size}): drop another, or <u>browse</u>', other: '{name} ({n} pages, {size}): drop another, or <u>browse</u>' },
  skipText: 'Skip pages that already have text',
  run: 'Make searchable',
  stop: 'Stop',
  needsData: 'Download the recognition data above first.',
  progress: 'Progress',
  reading: 'Reading page {page} of {total}…',
  stopped: 'Stopped. Nothing was saved.',
  // The result. {words} is the next message: "Read 3 pages (120 words) in 9 s."
  read: { one: 'Read {n} page ({words}) in {seconds} s.', other: 'Read {n} pages ({words}) in {seconds} s.' },
  words: { one: '{n} word', other: '{n} words' },
  skipped: { one: '{n} page already had text and was left as it was.', other: '{n} pages already had text and were left as they were.' },
  looksSame: 'The pages look exactly the same; the text is added invisibly behind them, so you can search, select and copy it.',
  download: 'Download PDF ({size})',
  fileName: '{name}-searchable.pdf',
} as const;
