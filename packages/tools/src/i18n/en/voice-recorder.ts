export default {
  unsupported: 'This browser can’t record audio. Try a recent version of Chrome, Edge, Firefox or Safari.',
  start: 'Start recording',
  pause: 'Pause',
  resume: 'Resume',
  stop: 'Stop',
  level: 'Input level',
  // For screen readers
  recording: 'Recording.',
  paused: 'Paused.',
  /** {name} is like "Recording 1", {time} like "1:04.5". */
  saved: 'Saved {name}, {time}.',
  microphone: 'Microphone',
  /** The microphone the browser picks. */
  defaultMic: 'Default',
  /** A microphone the browser doesn't name. */
  micNumber: 'Microphone {number}',
  clean: 'Reduce noise and echo',
  note: 'Your browser asks for microphone access the first time. Audio is recorded on this device and never uploaded.',
  // The recordings
  keep: 'Recordings stay in this tab only. Download the ones you want to keep before you close it.',
  /** The name a recording gets, and of its file. */
  take: 'Recording {number}',
  name: 'Recording name',
  /** Opens the recording in Transcribe Audio & Video. */
  transcribe: 'Transcribe',
  /** Opens the recording in Noise Remover. */
  removeNoise: 'Remove noise',
  remove: 'Delete {name}',
  wavFailed: 'Could not convert this recording to WAV.',
} as const;
