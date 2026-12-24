export default {
  mode: 'Mode',
  /** What to do: lay the XML out so it is easy to read. */
  format: 'Format',
  drop: 'Drop an XML or JSON file here, or <u>browse</u>',
  ok: 'Well-formed XML.',
  /** {message} comes from the browser, in English. */
  badAt: 'Not well-formed (line {line}, column {column}): {message}',
  bad: 'Not well-formed: {message}',
  show: 'Show it',
  indent: 'Indent',
  comments: 'Keep comments',
  wrap: 'One attribute per line (3 or more)',
  expression: 'XPath expression',
  expressionHint: 'XPath 1.0, run by your browser. Namespace prefixes declared in the document work; the default namespace is {prefix}.',
  // What an expression gives when it isn't a part of the document
  number: 'Result (number): <value>{value}</value>',
  string: 'Result (string): <value>{value}</value>',
  boolean: 'Result (boolean): <value>{value}</value>',
  first: 'Showing the first {n}.',
  marked: 'Matches in the document',
  attrPrefix: 'Attribute prefix',
  attrPrefixHint: 'Empty: attributes are left out.',
  textKey: 'Text key',
  keepPrefixes: 'Keep namespace prefixes',
  typed: 'Numbers and true/false as JSON values',
  root: 'Root element (when needed)',
  badJson: 'That isn’t valid JSON: {message}',
  result: 'Result',
  /** Name of the downloaded file, without its ending. */
  fileName: 'formatted',
  note: 'Uses your browser’s own XML parser and XPath engine; nothing is uploaded. External entities and DTDs aren’t loaded.',
} as const;
