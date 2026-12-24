export default {
  drop: 'Drop photos to inspect and clean, or <u>browse</u>',
  downloadAll: 'Download all clean copies (ZIP)',
  /** On the button that downloads one photo without its metadata. */
  cleanCopy: 'Clean copy',
  gps: '⚠ This photo contains its GPS location. <link>See it on a map ↗</link>',
  noFields: 'Metadata blocks found, but no readable camera or location fields.',
  none: 'No metadata found. This file is already clean.',
  /** {blocks} is like "EXIF, XMP, Comment". */
  removed: '<ok>✓ Removed in the clean copy:</ok> {blocks}',
  mapNote: 'The map link only opens if you click it, and sends just the coordinates to OpenStreetMap. Nothing else leaves your device.',
  /** {ext} starts with a dot. */
  cleanFile: '{name}-clean{ext}',
  zipName: 'clean-photos.zip',
} as const;
