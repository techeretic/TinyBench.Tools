export default {
  text: 'Text',
  file: 'File',
  textLabel: 'Text to hash',
  /** The text that is there at first. Any short text will do. */
  sample: 'hello world',
  drop: 'Drop a file to hash, or <u>browse</u>',
  key: 'HMAC key (optional)',
  keyHint: 'Leave empty for a plain hash',
  output: 'Output',
  hex: 'Hex',
  uppercase: 'Uppercase',
  /** MD5 and SHA-1 are kinds of hashes that are no longer secure. */
  about: 'MD5 isn\'t offered: browsers don\'t include it because it\'s no longer secure. SHA-1 is shown for compatibility only.',
} as const;
