/** A schema or JSON that can't be used (src/lib/json-schema.ts). {reason} is from ./json-error, like "Trailing comma". */
export default {
  emptySchema: 'The schema is empty.',
  emptyData: 'The JSON data is empty.',
  emptySamples: 'The sample JSON is empty.',
  badSchema: 'The schema isn’t valid JSON: {reason} (line {line}, column {column}).',
  badData: 'The JSON data isn’t valid JSON: {reason} (line {line}, column {column}).',
  badSamples: 'The sample JSON isn’t valid JSON: {reason} (line {line}, column {column}).',
  /** {uri} is what $schema says. */
  unknownDraft: 'The schema says it follows {uri}, which this tool doesn’t know. Pick a draft above to check it as that one.',
  invalid: 'The schema isn’t valid: {reason}',
  /** Nothing is fetched from the web, on purpose. */
  notIncluded: 'The schema refers to another schema that isn’t included. Schemas are never downloaded: copy the part you need into this schema under $defs.',
  notIncludedUri: 'The schema refers to another schema that isn’t included ({uri}). Schemas are never downloaded: copy the part you need into this schema under $defs.',
  rules: 'The schema doesn’t follow the rules of its draft. Check the keywords and their values.',
  unusable: 'The schema couldn’t be used: {reason}',
} as const;
