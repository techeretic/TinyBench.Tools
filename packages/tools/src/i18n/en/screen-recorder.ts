export default {
  unsupported: 'This browser can’t record the screen. Screen recording needs a desktop browser such as Chrome, Edge, Firefox or Safari; phones don’t allow it.',
  sound: 'Include tab or system sound (when the browser offers it)',
  mic: 'Include my microphone',
  /** {problem} is a sentence, like "No microphone was found." */
  withoutMic: '{problem} Recording without it.',
  endedEarly: 'Screen sharing stopped before the recording began. Choose what to record again.',
  start: 'Choose what to record',
  again: 'Record again',
  stop: 'Stop recording',
  note: 'Your browser asks which screen, window or tab to share. The recording is made on this device and never uploaded.',
  // For screen readers
  recording: 'Recording your screen.',
  stopped: 'Recording stopped after {time}.',
  // The result
  result: 'Your recording',
  length: 'length',
  size: 'size',
  format: 'format',
  /** Opens the recording in Transcribe Audio & Video. */
  transcribe: 'Transcribe',
  /** Under the result. */
  keep: 'The recording is lost when you close this tab. Download it first if you want to keep it.',
  gif: 'Want a short GIF of it? Download the recording, then open it in <link>Video to GIF</link>.',
  /** The name of the file, before the date and time. */
  file: 'screen-recording',
} as const;
