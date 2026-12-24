export default {
  encode: 'Encode',
  decode: 'Decode',
  /** {signs} are the characters that mean something in HTML. */
  minimal: '{signs} only',
  nonAscii: '+ non-ASCII',
  all: 'All symbols',
  /** {example} is &copy; */
  named: 'Use names like {example}',
  text: 'Text',
  html: 'HTML with entities',
  encoded: 'Encoded',
  decoded: 'Decoded',
  note: 'Switching between Encode and Decode carries the output over. Escaping just <code>{signs}</code> makes text safe in HTML text and in quoted attribute values. It is not enough inside scripts, styles, URLs or unquoted attributes. The other levels are for systems that can’t handle UTF-8.',
} as const;
