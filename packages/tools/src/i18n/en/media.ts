/** Messages of src/lib/media.ts, which the audio, video and recording tools share. */
export default {
  stopped: 'The video stopped responding. Try another file.',
  cantPlay: 'This file can’t be played in your browser. Try MP4 (H.264) or WebM.',
  // Asking for the microphone or the screen
  micBlocked: 'Microphone access was blocked. Allow it in your browser’s site settings and try again.',
  micMissing: 'No microphone was found.',
  micBusy: 'The microphone is in use by another app.',
  micFailed: 'Could not start the microphone.',
  screenBlocked: 'Screen sharing was cancelled or blocked.',
  screenMissing: 'No screen could be captured.',
  screenBusy: 'The screen is in use by another app.',
  screenFailed: 'Could not start the screen.',
} as const;
