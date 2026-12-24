/** "Tokenizer", "token" and "context window" are the words people who use AI models know. */
export default {
  tokenizer: 'Tokenizer',
  // The tokenizers, by who uses them
  'tok-200k-v1': 'Large chat models, 200k vocabulary',
  'tok-100k-v1': 'Earlier large chat models, 100k vocabulary',
  'tok-152k-v1': 'Open-weight models, 152k vocabulary',
  'tok-131k-v1': 'Open-weight models, 131k vocabulary',
  'tok-128k-v1': 'Open-weight models, 128k vocabulary',
  /** {name} is one of the tokenizers above. */
  notDownloaded: '{name} (not downloaded)',
  readFailed: 'Couldn’t read the tokenizer: {reason}',
  /** What to count: text, or chat messages. */
  count: 'Count',
  text: 'Text',
  chat: 'Chat messages (JSON)',
  drop: 'Drop a text file, or <u>browse</u>',
  tooBig: '{name} is over 20 MB. Paste a part of it instead.',
  textLabel: 'Text or prompt',
  textPlaceholder: 'Paste a prompt, a document, code…',
  chatLabel: 'Messages as JSON',
  /** {shape} and {list} are code. */
  chatHint: 'An array of {shape} objects, or an object with a {list} array.',
  example: 'Use an example',
  // The example: what an AI is told first, and a question
  exampleSystem: 'You are a helpful assistant.',
  exampleUser: 'How many tokens is this conversation?',
  // What is wrong with the messages. {number} is the message's place in the list.
  notJson: 'Not valid JSON: {reason}',
  notList: 'Expected an array of messages, or an object with a {list} array.',
  noRole: 'Message {number} has no {field}.',
  badContent: 'Message {number} has content that is neither text nor a list of parts.',
  // Under each number
  tokens: 'tokens',
  tokensEstimated: 'tokens (estimated)',
  characters: 'characters',
  words: 'words',
  perToken: 'characters per token',
  counting: 'Counting…',
  estimated: 'Message wrappers are estimated (3 tokens per message and 3 for the reply): these models’ chat format isn’t published.',
  exact: 'Counted exactly as the model’s published chat template wraps the messages, including the start of the reply.',
  skipped: { one: '{n} non-text part was skipped (images and files are counted differently by each service).', other: '{n} non-text parts were skipped (images and files are counted differently by each service).' },
  window: 'Context window',
  /** {size} is like "128k" or "1M". */
  windowOf: '{size} context window',
  over: 'over by {tokens}',
  all: 'All downloaded tokenizers',
  tokensHeading: 'Tokens',
  estimatedCount: '{tokens} (est.)',
  cost: 'Cost',
  costNote: 'Enter prices per million input tokens from your provider’s current price list. None are built in, and they are saved on this device only.',
  priceName: 'Model or plan',
  price: 'Price per 1M tokens',
  nameRow: 'Name {row}',
  namePlaceholder: 'e.g. my model',
  priceRow: 'Price per million tokens {row}',
  removeRow: 'Remove row {row}',
  addPrice: 'Add a price',
  showTokens: 'Show tokens',
  showIds: 'Show token ids',
  /** Over a colored piece of the text: how many tokens it is, and their numbers. */
  piece: { one: 'token {ids}', other: '{n} tokens {ids}' },
  first: { one: 'Showing the first {n} token.', other: 'Showing the first {n} tokens.' },
  /** A promise: never stronger than the English. */
  privacy: 'Your text never leaves this device. Counts are exact for each published tokenizer; services may add a few tokens of their own (for tools, images or system instructions).',
} as const;
