export default {
  convert: 'Convert',
  rendering: 'Rendering page {page} of {total}…',
  // Names of the new files. {name} is the old one, {page} is like "003", {format} is "png" or "jpg".
  pageFile: '{name}-page-{page}.{format}',
  zipFile: '{name}-images.zip',
} as const;
