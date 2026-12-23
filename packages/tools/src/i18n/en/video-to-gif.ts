/** Dropping a video and its errors are also in video.ts and media.ts. */
export default {
  /** The video that is open. {size} is like "640×360", {time} is its length. */
  loaded: '<b>{name}</b> · {size} · {time} · drop another to replace',
  notVideo: 'Choose a video file.',
  noPicture: 'This file has no video track.',
  source: 'Source video',
  start: 'Start (seconds or m:ss)',
  end: 'End',
  useCurrent: 'Use current time',
  // Why the times can't be used
  times: 'Times look like {short} or {long}.',
  tooLong: 'The video is {time} long.',
  endFirst: 'The end must be after the start.',
  frameRate: 'Frame rate',
  width: 'Width',
  colors: 'Colors',
  forever: 'Loop forever',
  once: 'Play once',
  /** {size} is like "480×270". */
  frames: { one: '{n} frame at {size}.', other: '{n} frames at {size}.' },
  tooMany: { other: 'That\'s more than {n} frames: shorten the clip or lower the frame rate.' },
  tip: 'GIFs get big quickly: short clips, small widths and 10–15 fps work best.',
  make: 'Make GIF',
  progress: 'Conversion progress',
  capturing: 'Capturing frames: {done} of {total}',
  encoding: 'Encoding: {done} of {total}',
  notStarted: 'The GIF encoder failed to load.',
  // The result
  preview: { one: 'GIF preview, {n} frame', other: 'GIF preview, {n} frames' },
  size: 'size',
  frameCount: 'frames',
  pixels: 'pixels',
} as const;
