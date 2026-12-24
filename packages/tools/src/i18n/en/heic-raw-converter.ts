export default {
  drop: 'Drop HEIC photos from a phone or RAW files from a camera, or <u>browse</u>',
  dropMore: { one: '{n} photo: drop more, or <u>browse</u>', other: '{n} photos: drop more, or <u>browse</u>' },
  /** {names} are the files that were turned away; their number is {n}. */
  notOurs: { one: '{names} isn’t a HEIC or RAW file. For JPEG, PNG and WebP, use Image Converter.', other: '{names} aren’t HEIC or RAW files. For JPEG, PNG and WebP, use Image Converter.' },
  convertTo: 'Convert to',
  quality: 'Quality',
  keepExif: 'Keep EXIF (camera, date, settings)',
  dropGps: 'Remove location',
  avifNote: 'AVIF files are saved without EXIF.',
  // Turning the camera's raw data into a picture
  development: 'RAW development',
  whiteBalance: 'White balance',
  asShot: 'As shot',
  auto: 'Auto',
  daylight: 'Daylight',
  exposure: 'Exposure',
  half: 'Half size (about 4× faster)',
  decoders: 'The HEIC decoder (2 MB) and the RAW decoder (1.5 MB) download the first time a file needs them, then work offline. Both are open-source (LGPL) and run on this device: nothing is uploaded.',
  // The list of photos
  photos: 'Photos',
  ready: 'Ready',
  converting: 'Converting…',
  result: '{name}: {w} × {h}, {size}.',
  /** {camera} is like "TestCam Model 1". */
  resultCamera: '{name}: {w} × {h}, {size}, {camera}.',
  // What happened to the EXIF
  'exif-kept': 'EXIF kept.',
  'exif-kept-gps': 'EXIF kept (with location).',
  'exif-kept-no-gps': 'EXIF kept, location removed.',
  'exif-none': 'No EXIF in the original.',
  'exif-unsupported': 'AVIF: EXIF not kept.',
  'exif-removed': 'EXIF removed.',
  preview: 'The RAW decoder doesn’t fully support this camera yet, so the camera’s own JPEG inside the file was used; RAW development settings don’t apply to it.',
  downloadItem: 'Download {name}',
  convertOne: 'Convert and download',
  convertAll: { other: 'Convert all {n} (ZIP)' },
  zipName: 'converted-photos.zip',
  /** {n} photos were added, {done} of them converted. */
  done: { one: 'Converted {done} of {n} photo in {seconds} s.', other: 'Converted {done} of {n} photos in {seconds} s.' },
  failed: { one: '{n} file couldn’t be converted: see the list.', other: '{n} files couldn’t be converted: see the list.' },
  scaled: { one: '{n} was scaled down to 16 megapixels, the most this device can draw.', other: '{n} were scaled down to 16 megapixels, the most this device can draw.' },
} as const;
