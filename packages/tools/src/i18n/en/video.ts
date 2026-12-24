/** Parts and messages the video tools share (src/components/VideoJob.tsx, src/lib/video.ts). */
export default {
  // Opening a video
  drop: 'Drop a video here, or <u>browse</u>',
  dropAnother: 'Drop another video to replace this one',
  reading: 'Reading the video…',
  avi: 'AVI files can’t be read in the browser yet. Convert them to MP4 with a desktop app first.',
  unreadable: 'This file couldn’t be read. Try MP4, MOV, WebM or MKV.',
  noVideo: 'no video',
  removeSound: 'Remove the sound',
  // Working and the result
  progress: 'Progress',
  working: 'Working… {percent}%',
  /** {times} is like "2.5". */
  timesSmaller: '{times}× smaller',
  took: 'took {seconds} s',
  // What went wrong or was left out. {codec} is like "hevc", or "unknown" below.
  cantConvert: 'This file can’t be converted in this browser.',
  cantRead: 'This browser can’t read the video’s format ({codec}).',
  cantEncode: 'This browser can’t encode video for this file type.',
  unknown: 'unknown',
  videoUnreadable: 'The video uses a format this browser can’t read ({codec}), so it was left out.',
  soundUnreadable: 'The sound uses a format this browser can’t read ({codec}), so it was left out.',
  videoNotSaved: 'The video couldn’t be saved: this browser can’t encode a format this file type allows.',
  soundNotSaved: 'The sound couldn’t be saved: this browser can’t encode a format this file type allows.',
  /** {reason} is one of the reasons below. */
  videoLeftOut: 'The video was left out ({reason}).',
  soundLeftOut: 'The sound was left out ({reason}).',
  max_track_count_reached: 'max track count reached',
  max_track_count_of_type_reached: 'max track count of type reached',
  unknown_source_codec: 'unknown source codec',
  cannot_copy: 'cannot copy',
  unknown_maximum_packet_count: 'unknown maximum packet count',
  // The same, when parts are joined
  joinSoundUnreadable: 'The sound uses a format this browser can’t read, so it was left out.',
  joinSoundNotSaved: 'The sound couldn’t be saved in this file type by this browser, so it was left out.',
} as const;
