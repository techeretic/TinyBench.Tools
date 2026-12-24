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
  note: 'Switching between Encode and Decode carries the output over. Escaping just <code>{signs}</code> is enough to make text safe inside HTML; the other levels are for systems that can’t handle UTF-8.',
} as const;
