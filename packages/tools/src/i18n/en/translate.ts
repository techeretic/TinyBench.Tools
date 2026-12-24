/** Translate. {language}, {from} and {to} are names of languages, like "French", as the browser writes them. */
export default {
  /** Shown in every language but English: which languages the tool has models for (PAIRS in lib/translate). */
  languages: '<b>Portuguese, Chinese and Korean are not available.</b> This tool translates between English, Spanish, French, German and Hindi, and from Japanese.',
  from: 'From',
  to: 'To',
  detect: 'Detect the language',
  detected: 'Detect ({language})',
  swap: 'Swap the languages',
  same: 'The text is already in {language}. Choose another language to translate to.',
  unavailable: '{from} to {to} isn’t available yet.',
  through: 'There’s no direct model for this pair, so the text goes through English: two models, each downloaded once.',
  // What to translate
  translate: 'Translate',
  text: 'Text',
  aFile: 'A file',
  textIn: 'Text ({language})',
  typeHere: 'Type or paste text to translate',
  translation: 'Translation ({language})',
  appearsHere: 'The translation appears here',
  drop: 'Drop a .txt, .md, .srt or .vtt file, or <u>browse</u>',
  dropAnother: '{name}: drop another, or <u>browse</u>',
  wrongType: 'Choose a .txt, .md, .srt or .vtt file.',
  subtitlesKept: 'Subtitles: cue numbers and timings stay exactly as they are; only the words are translated.',
  markdownKept: 'Markdown: code, links and formatting stay as they are; only the words are translated.',
  textKept: 'Text: line breaks stay as they are.',
  // While it works, and after
  starting: 'Starting the translation model…',
  notStarted: 'The translation model could not start.',
  translating: 'Translating',
  stopped: 'Stopped.',
  /** Pieces are sentences, or lines of a subtitle file. */
  done: { one: '{n} piece in {seconds} s, on this device.', other: '{n} pieces in {seconds} s, on this device.' },
  translatedFile: 'Translated file',
  about: 'Translation models: OPUS-MT, University of Helsinki (Apache-2.0; English to German CC-BY-4.0). Machine translation can be wrong: check anything important.',
} as const;
