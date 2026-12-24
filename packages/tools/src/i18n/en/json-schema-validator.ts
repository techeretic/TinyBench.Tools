export default {
  mode: 'Mode',
  validate: 'Validate JSON',
  generate: 'Generate a schema',
  /** A version of the JSON Schema standard. */
  draft: 'Draft',
  /** The one version that is called by a number alone. */
  draft7: 'Draft 7',
  /** {draft} is like "2020-12" or "Draft 7". */
  auto: 'Auto ({draft})',
  formats: 'Check formats (email, date, URI…)',
  schema: 'Schema',
  data: 'JSON data',
  /** {version} is like "2020-12" or "7". */
  valid: 'Valid: the JSON matches the schema (draft {version}).',
  invalid: { one: '<b>Not valid:</b> {n} problem (draft {version}).', other: '<b>Not valid:</b> {n} problems (draft {version}).' },
  show: 'Show it in the data',
  at: 'Line {line}:{column}',
  /** A problem with the whole document. */
  document: 'Document',
  /** Where in the schema the rule is. */
  inSchema: '(schema {path})',
  note: 'The validator is tested with the official JSON Schema test suite. A $ref to another schema works when it points inside the pasted schema; nothing is downloaded.',
  // Generate
  samples: 'Sample JSON',
  samplesHint: 'One document, or an array of example documents.',
  each: 'Each item of the top-level array is a sample',
  /** A field that every sample has is put under "required" in the schema. */
  required: 'Required: fields in every sample',
  detectFormats: 'Detect formats',
  enums: 'Enums for repeated values',
  closed: 'No extra properties',
  title: 'Title (optional)',
  output: 'Schema (2020-12)',
  noSamples: 'The array is empty: there are no samples to learn from.',
  tryIt: 'Validate a sample with it',
} as const;
