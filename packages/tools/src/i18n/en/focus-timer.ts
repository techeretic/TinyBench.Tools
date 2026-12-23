export default {
  // The three parts of a cycle. Also the title of a notification and in the title of the tab.
  work: 'Focus',
  short: 'Short break',
  long: 'Long break',
  /** The tab's title while the timer runs. {time} is like "24:59". */
  tabTitle: '{time} · {phase}',
  tabTitlePaused: '{time} · {phase} (paused)',
  // At each change: on the page, for screen readers and in a notification
  workNow: 'Time to focus.',
  shortNow: 'Time for a short break.',
  longNow: 'Time for a long break.',
  /** {what} is one of the three sentences above. "Start" is the button. */
  pressStart: '{what} Press Start when you’re ready.',
  /** For screen readers. {time} is like "24:59". */
  left: '{time} left',
  elapsed: 'Time elapsed',
  round: 'Round {round} of {every}',
  /** Times of focused work that are finished. */
  sessions: { one: '{n} session done', other: '{n} sessions done' },
  start: 'Start',
  pause: 'Pause',
  resume: 'Resume',
  skip: 'Skip',
  presets: 'Presets',
  /** Before a number of rounds. */
  longEvery: 'Long break every',
  /** After a number: minutes. */
  min: 'min',
  /** After the number of "Long break every". */
  rounds: 'rounds',
  autoStart: 'Start the next phase automatically',
  sound: 'Play a sound at each change',
  notify: 'Show a desktop notification',
  notifyMissing: 'This browser doesn’t support notifications.',
  notifyBlocked: 'Notifications are blocked for this site. Allow them in the browser’s site settings to use this.',
  note: 'Time is kept from the clock, so it stays right in a background tab or after your computer sleeps. Settings are remembered in this browser. Press Space to start or pause.',
} as const;
