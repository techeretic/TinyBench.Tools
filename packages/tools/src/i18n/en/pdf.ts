/** Text of the shared PDF code: src/lib/pdf.ts, pdf-steps.ts and pdf-fonts.ts. */
export default {
  encodeFailed: 'Could not encode image',
  locked: 'This PDF is password-protected. Remove the password first with Unlock PDF.',
  damaged: 'Could not read this PDF. It may be damaged.',
  /** {text} is what the person typed, like "4-x". */
  notARange: '“{text}” is not a page or range.',
  outside: '“{text}” is outside pages 1–{last}.',
  noPages: 'Enter at least one page or range.',
  nothingToMerge: 'No PDFs to merge.',
  // Text that is drawn on pages
  fontsFailed: 'Could not load the fonts for this text. Check your connection and try again.',
  /** {chars} are the characters, like "🚀 😀". */
  cannotDraw: "These characters can't be drawn in a PDF: {chars} (emoji and some rare scripts aren't supported). Remove them and try again.",
  /** Ready-made page numbers, written on the pages of the PDF. */
  pageN: 'Page {n}',
  pageNOfTotal: 'Page {n} of {total}',
} as const;
