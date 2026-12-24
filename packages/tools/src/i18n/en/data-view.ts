/** JSON, tables and forms, shared by the API and JSON tools. */
export default {
  jsonResponse: 'JSON response',
  matches: { one: '{n} match', other: '{n} matches' },
  items: { one: '{n} item', other: '{n} items' },
  keys: { one: '{n} key', other: '{n} keys' },
  showMore: 'Show {more} more of {left}',
  // Rows of names and values. {table} names the table, like "Headers".
  name: 'Name',
  value: 'Value',
  rowOn: '{table} row {row} on',
  rowName: '{table} row {row} name',
  rowValue: '{table} row {row} value',
  rowRemove: 'Remove {table} row {row}',
  // A form made from a JSON schema
  noArguments: 'This tool takes no arguments.',
  badJson: 'Not valid JSON yet.',
  addItem: '+ Add {name}',
  // Code in a chat reply
  copyCode: 'Copy code',
  /** Above code whose language isn’t given. */
  plainCode: 'text',
} as const;
