/** Reading XML and running XPath (src/lib/xml.ts). */
export default {
  empty: 'There’s no XML to read.',
  notWellFormed: 'The XML isn’t well-formed.',
  /** {prefixes} is like "d, dc". */
  unknownPrefix: 'Unknown namespace prefix in “{expression}”. Prefixes in this document: {prefixes}.',
  unknownPrefixNone: 'Unknown namespace prefix in “{expression}”. Prefixes in this document: none.',
  badXPath: 'That isn’t a valid XPath expression.',
} as const;
