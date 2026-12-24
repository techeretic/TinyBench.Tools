export default {
  encode: 'Encode',
  decode: 'Decode',
  /** {signs} are the characters that separate the parts of an address. */
  whole: 'Whole URL (keep {signs})',
  plus: 'Read + as a space',
  input: 'Input',
  output: 'Output',
  malformed: 'Malformed percent-encoding.',
  parts: 'URL parts',
  protocol: 'Protocol',
  host: 'Host',
  path: 'Path',
  /** The part after #. */
  hash: 'Hash',
} as const;
