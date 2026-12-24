/** Errors that start in a worker, or when one can't start (see ../errors). */
export default {
  avifFailed: 'The AVIF encoder failed.',
  avifNotStarted: 'The AVIF encoder could not start.',
  heicNotStarted: 'The HEIC decoder could not start.',
  rawNotStarted: 'The RAW decoder could not start.',
  rawFailed: 'This RAW file could not be decoded.',
  notHeicOrRaw: 'This isn’t a HEIC or camera RAW file. Use Image Converter for JPEG, PNG and WebP.',
  heicEmpty: 'No picture was found in this file.',
  heicFailed: 'This HEIC file could not be decoded.',
  downloadFailed: 'The download failed (HTTP {status}). Check your connection and try again.',
  downloadTooBig: 'The download was larger than expected, so it was discarded.',
  downloadStopped: 'The download stopped early. Try again to resume it.',
  downloadChecksum: 'The downloaded file did not match its published checksum, so it was discarded. Try again.',
  modelNotOpen: 'The model is not open.',
  speechNotOpen: 'The speech model is not open.',
  captionNotOpen: 'The image description model is not open.',
  // CSV Viewer
  tableNotStarted: 'Could not parse the file.',
  jsonNotList: 'Expected a JSON array of objects (or arrays).',
  jsonMixedList: 'Expected every item to be an object (or every item to be an array).',
  jsonBroken: 'This file isn’t valid JSON. JSON Formatter shows where the mistake is.',
  // Fake Data Generator
  tablesLoop: 'Tables refer to each other in a loop ({table}). One of them must come first.',
  schemaNoObject: 'The schema has no "properties": it needs to describe an object.',
  noType: 'Paste one interface or type, such as: {example}',
  typeNoFields: 'No fields were found in that type.',
} as const;
