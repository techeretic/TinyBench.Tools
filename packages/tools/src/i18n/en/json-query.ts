export default {
  query: 'JSONPath query',
  // Examples to try, named after what they find in the sample: a shop with books and a bicycle
  authors: 'All authors',
  prices: 'Every price',
  cheap: 'Cheap titles',
  isbn: 'Books with an ISBN',
  last: 'Last book',
  firstTwo: 'First two',
  regex: 'Regex filter',
  everything: 'Everything in store',
  paste: 'Paste JSON here, or drop a .json file',
  /** {reason} is like "unexpected character". */
  badJsonAt: 'This isn’t valid JSON: {reason} at line {line}, column {column}.',
  badJson: 'This isn’t valid JSON.',
  noMatches: 'No matches',
  values: 'Values',
  paths: 'Paths',
  copyJson: 'Copy JSON',
  copyPath: 'Copy this path',
  pathCopied: 'Path copied',
  first: 'Showing the first {shown} matches in the list; the JSON below has all {total}.',
} as const;
