export default {
  requirements: 'JPEG upload requirements',
  drop: 'Drop a photo here, or <u>browse</u>',
  dropAnother: '{name}, or <u>browse</u>',
  maxWidth: 'Maximum width (px)',
  maxHeight: 'Maximum height (px, optional)',
  maxSize: 'File size under (KB, 1 KB = 1000 bytes)',
  keepExif: 'Keep original JPEG EXIF details, including GPS if present',
  prepare: 'Prepare JPEG',
  preparing: 'Preparing…',
  // The finished file, checked by reading it back
  withGps: '{w} × {h} px · {bytes} bytes · GPS present',
  withoutGps: '{w} × {h} px · {bytes} bytes · GPS absent',
  download: 'Download JPEG',
  notMet: 'The exported file did not meet the selected requirements.',
  tooStrict: 'Increase the file size limit or remove photo details and try again.',
  failed: 'Could not prepare this photo.',
  file: '{name}-upload.jpg',
} as const;
