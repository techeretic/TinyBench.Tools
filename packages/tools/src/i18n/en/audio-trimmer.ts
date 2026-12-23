export default {
  drop: 'Drop an audio file here, or <u>browse</u>',
  /** The file that is open. {time} is its length, {channels} is "mono" or "stereo". */
  loaded: '<b>{name}</b> · {time} · {channels} · drop another to replace',
  mono: 'mono',
  stereo: 'stereo',
  notAudio: 'Choose an audio file.',
  unreadable: 'This file can’t be decoded by your browser. Try MP3, WAV, OGG, M4A or WebM.',
  decoding: 'Decoding…',
  /** For screen readers. {start} and {end} are like "1:04.5". */
  waveform: 'Waveform. Selected {start} to {end}. Drag to select; or use the start and end fields.',
  start: 'Start',
  end: 'End',
  selectAll: 'Select all',
  fadeIn: 'Fade in',
  fadeOut: 'Fade out',
  normalize: 'Normalize volume',
  /** Under a length: how much is selected. */
  selection: 'selection',
  wavSize: 'WAV size',
  play: 'Play selection',
  stop: 'Stop',
  note: 'WAV keeps full quality and plays everywhere. To make it smaller, convert it to MP3 or Opus in your audio app.',
  /** The name of the file that is saved. */
  file: '{name}-trimmed.wav',
} as const;
