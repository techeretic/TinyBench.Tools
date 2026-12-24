export default {
  howMany: 'How many',
  paragraphs: 'Paragraphs',
  sentences: 'Sentences',
  words: 'Words',
  /** "Lorem ipsum" is the start of the text, the same in every language. */
  classic: 'Start with “Lorem ipsum…”',
  /** <p> is the HTML tag of a paragraph. */
  wrap: 'Wrap in <p>',
  wordCount: { one: '{n} word', other: '{n} words' },
  characterCount: { one: '{n} character', other: '{n} characters' },
  regenerate: 'Regenerate',
  text: 'Generated text',
} as const;
