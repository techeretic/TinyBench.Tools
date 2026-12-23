export default {
  // The PDF's own properties
  title: 'Title',
  author: 'Author',
  subject: 'Subject',
  /** The person types them with commas in between. */
  keywords: 'Keywords (comma-separated)',
  creator: 'Creator (app that made it)',
  producer: 'Producer (PDF library)',
  created: 'Created',
  modified: 'Modified',
  /** A property without a value. */
  empty: '(empty)',
  /** XMP is a second copy of the metadata inside the PDF. */
  xmp: 'This PDF also has an XMP metadata block. It is removed on save so it can’t contradict your edits.',
  save: 'Save edited PDF',
  removeAll: 'Remove all metadata',
  editedFile: '{name}-edited.pdf',
  cleanFile: '{name}-clean.pdf',
} as const;
