/** Transcribe Audio & Video. What was said in the recording stays in its own language. */
export default {
  // The models
  fast: 'Fast',
  balanced: 'Balanced',
  accurate: 'Accurate',
  fastNote: 'Quickest and smallest. Good for clear speech in common languages.',
  balancedNote: 'Noticeably more accurate, still faster than the audio plays on most computers.',
  accurateNote: 'Best for names, accents, noisy rooms and less common languages. Slower; a desktop computer is best.',
  // The file, or a recording
  drop: 'Drop an audio or video file, or <u>browse</u>',
  /** {size} is like "1.2 MB". */
  dropAnother: '{name} ({size}): drop another, or <u>browse</u>',
  wrongType: 'Choose an audio or video file.',
  unreadable: 'This browser couldn’t read the audio in {name}. Try another format (MP3, M4A, WAV, WebM or MP4 usually work).',
  record: 'Record from the microphone',
  stopRecording: 'Stop recording',
  recording: 'Recording… press Stop when you’re done.',
  /** The file name of a recording, before its ending. {time} is like "2026-12-15-093000". */
  recordingName: 'recording-{time}',
  // Settings
  language: 'Language',
  detect: 'Detect automatically',
  output: 'Output',
  sameLanguage: 'Same language',
  toEnglish: 'Translate to English',
  transcribe: 'Transcribe',
  again: 'Transcribe again',
  // While it works. {done} and {total} are times, like "1:05".
  progress: 'Transcription progress',
  reading: 'Reading the audio…',
  transcribed: 'Transcribed {done} of {total}',
  transcribedSpeed: 'Transcribed {done} of {total} · {speed}× real time',
  // The transcript
  none: 'No speech found in this recording.',
  heard: 'Language: {language}.',
  heardDetected: 'Language: {language} (detected).',
  finished: 'Done in {seconds} s ({speed}× real time).',
  clickLine: 'Click a line to play from there.',
  transcript: 'Transcript',
  playFrom: 'Play from {time}: {text}',
  copyText: 'Copy text',
  /** Buttons that download the transcript, in these formats. */
  text: 'Text',
  srt: 'SRT subtitles',
  vtt: 'VTT subtitles',
  /** The file name when the recording has none. */
  untitled: 'transcript',
} as const;
