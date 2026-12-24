/** Ask Your Documents. What the model is asked (lib/ask-docs) stays in English. */
export default {
  /** Shown in every language but English. */
  english: '<b>Search works best in English.</b> The search model learned from English text and TinyBench gives the AI its instructions in English, so with documents in other languages it can miss passages, or answer in English.',
  drop: 'Drop PDFs, text or Markdown files, or <u>browse</u>',
  dropMore: { one: '{n} document added: drop more, or <u>browse</u>', other: '{n} documents added: drop more, or <u>browse</u>' },
  wrongType: 'Choose PDF, text or Markdown files.',
  progress: 'Progress',
  reading: 'Reading {name}…',
  /** Passages are pieces of about 120 words. */
  indexing: { one: 'Indexing {n} passage…', other: 'Indexing {n} passages…' },
  indexed: { one: 'Indexed {n} passage in {seconds} s.', other: 'Indexed {n} passages in {seconds} s.' },
  documents: 'Documents',
  withPages: { one: '{name} · {n} page', other: '{name} · {n} pages' },
  needModel: 'Download the search model above to index your documents.',
  /** Above the offer to read scanned pages of this document. */
  scanned: '{name}:',
  answerWith: 'Answer with',
  searchOnly: 'Search only',
  local: 'AI on this device',
  provider: 'Your AI provider',
  searchNote: 'Shows the passages that best match your question, with the page each is on. Nothing else to download.',
  /** What goes to a provider: completes "Sends {what} to …" in llm. */
  sends: 'your question, the few matching passages, and the file names and page or line numbers they come from',
  question: 'Your question',
  placeholder: 'What does it say about…',
  search: 'Search',
  ask: 'Ask',
  addFirst: 'Add documents (and the search model) to ask about them.',
  starting: 'Starting the language model…',
  thinking: 'Thinking…',
  answeredBy: 'Answered by {provider}',
  bestMatches: 'Best matches',
  sources: 'Sources',
  /** Where a passage is. */
  onPage: '{name}, page {page}',
  onLine: '{name}, line {line}',
} as const;
