export default {
  text: 'Watermark text',
  // Ready-made watermarks, written on the pages. The first is there at the start.
  confidential: 'CONFIDENTIAL',
  draft: 'DRAFT',
  copy: 'COPY',
  sample: 'SAMPLE',
  doNotCopy: 'DO NOT COPY',
  layout: 'Layout',
  /** Once, in the middle of the page. */
  centered: 'Centered',
  /** Repeated over the whole page. */
  tiled: 'Tiled',
  angle: 'Angle',
  opacity: 'Opacity: {percent}%',
  save: { one: 'Watermark {n} page', other: 'Watermark {n} pages' },
  saving: 'Stamping…',
  preview: 'Preview of the watermarked page',
  /** The name of the new file. {name} is the old one. */
  fileName: '{name}-watermarked.pdf',
} as const;
