export default {
  /** The slider that moves through the video. */
  position: 'Position',
  back: '◀ Back 1 frame',
  forward: 'Forward 1 frame ▶',
  /** The list of parts of the video that stay. */
  parts: 'Parts to keep',
  part: 'Part {number}',
  /** Before the time where a part starts, and where it ends: "From 0.5 to 1.5". */
  from: 'From',
  to: 'to',
  partStart: 'Part {number} start (seconds)',
  partEnd: 'Part {number} end (seconds)',
  /** Puts the time the player is at in the field before it. {time} is like "0:01.500". */
  setTo: 'Set to {time}',
  removePart: 'Remove part {number}',
  add: 'Add a part',
  kept: 'Keeping {kept} of {total}',
  /** For two parts or more. */
  keptParts: { other: 'Keeping {kept} of {total}, in {n} parts joined together' },
  rotate: 'Rotate',
  noTurn: 'No turn',
  cutting: 'Cutting',
  exact: 'Exact (re-encode)',
  fast: 'Fast, no quality loss',
  exactNote: 'Cuts on the exact frames you chose. The kept video is re-encoded at high quality.',
  fastNote: 'Copies the video without re-encoding: instant and lossless, but the start moves back to the nearest key frame (up to a few seconds early).',
  trim: 'Trim video',
  join: 'Cut and join',
  /** Added to the name of the file that is saved. */
  suffix: '-trimmed',
} as const;
