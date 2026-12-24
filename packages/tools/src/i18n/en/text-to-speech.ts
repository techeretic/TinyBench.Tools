/** Text to Speech. Natural voices are made on the device and read English only; browser voices are the browser's own. */
export default {
  /** Shown in every language but English. */
  english: '<b>Natural voices read English only.</b> For text in other languages, choose Browser voices: they read the languages your device offers, but some send the text to an online service.',
  voiceType: 'Voice type',
  natural: 'Natural voices',
  browser: 'Browser voices',
  voice: 'Voice',
  /** {name} is a voice's own name, such as Emma. */
  americanFemale: '{name} (American, female)',
  americanMale: '{name} (American, male)',
  britishFemale: '{name} (British, female)',
  britishMale: '{name} (British, male)',
  speed: 'Speed',
  /** What comes with the speech model. {size} is like "6 MB", {host} an address. */
  americanHere: 'Also downloads an American English pronunciation dictionary ({size}) from this site.',
  americanFrom: 'Also downloads an American English pronunciation dictionary ({size}) from {host}.',
  britishHere: 'Also downloads a British English pronunciation dictionary ({size}) from this site.',
  britishFrom: 'Also downloads a British English pronunciation dictionary ({size}) from {host}.',
  noBrowserVoices: 'This browser has no built-in voices. Use natural voices instead.',
  aboutBrowser: 'Browser voices start instantly and cover many languages, but they can’t be downloaded as a file, and some send the text to an online service. Natural voices run entirely on this device.',
  text: 'Text',
  typeHere: 'Type or paste text to read aloud',
  notEnglish: 'This looks like {language}. Natural voices read English only; choose Browser voices for other languages.',
  pause: 'Pause',
  resume: 'Resume',
  readAloud: 'Read aloud',
  /** {time} is like 1:05. */
  words: { one: '{n} word, about {time} to read', other: '{n} words, about {time} to read' },
  // While it works, and after
  starting: 'Starting the speech model…',
  notStarted: 'The speech model could not start.',
  making: 'Making speech',
  stopped: 'Stopped.',
  made: '{time} of speech made in {seconds} s ({speed}× real time), on this device.',
  /** {reason} is the browser's own code, such as "network". */
  voiceStopped: 'The browser voice stopped: {reason}.',
  selectSentence: 'Select a sentence to read from there.',
  makingMp3: 'Making MP3…',
  mp3Failed: 'The MP3 could not be made: {reason}. The WAV download still works.',
  /** {size} is like "1.2 MB". */
  length: '{time}, {size} as WAV',
  /** The name of the file, before .wav or .mp3. */
  fileName: 'speech',
  about: 'Natural voices: an open 82-million-parameter speech model (Apache-2.0) with an open pronunciation dictionary (Apache-2.0). Unusual names and words can be mispronounced.',
} as const;
