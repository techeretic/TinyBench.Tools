export default {
  // Ways to split
  ranges: 'Custom ranges',
  each: 'Every page',
  chunks: 'Every N pages',
  /** The person types ranges with digits, commas and hyphens, like in the examples. */
  rangesLabel: 'Page ranges (e.g. 1-3, 5, 8-)',
  extract: 'Put all selected pages in one PDF (extract)',
  chunk: 'Pages per file',
  result: { one: 'Result: {n} PDF', other: 'Result: {n} PDFs' },
  resultExtract: { one: 'Result: 1 PDF with {n} page', other: 'Result: 1 PDF with {n} pages' },
  split: 'Split PDF',
  splitting: 'Splitting…',
  downloaded: 'Downloaded {file} ({size})',
  downloadedZip: { other: 'Downloaded {n} PDFs as a ZIP ({size})' },
  // Names of the new files. {name} is the old one; "p" stands for page.
  pageFile: '{name}-p{page}.pdf',
  rangeFile: '{name}-p{first}-{last}.pdf',
  extractFile: '{name}-extract.pdf',
  zipFile: '{name}-split.zip',
} as const;
