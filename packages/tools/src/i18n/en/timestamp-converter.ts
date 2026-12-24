export default {
  input: 'Timestamp or date',
  nowSeconds: 'Now (s)',
  nowMilliseconds: 'Now (ms)',
  current: 'Current Unix time: <b>{seconds}</b>',
  // What the number typed was taken for, by its size
  readSeconds: 'read as <b>seconds</b>',
  readMilliseconds: 'read as <b>milliseconds</b>',
  readMicroseconds: 'read as <b>microseconds</b>',
  readNanoseconds: 'read as <b>nanoseconds</b>',
  outOfRange: 'That number is out of range for a date.',
  badDate: 'Couldn’t read that as a date. Try {example}, an ISO 8601 string, or a Unix timestamp.',
  unixSeconds: 'Unix seconds',
  unixMilliseconds: 'Unix milliseconds',
  /** {zone} is like Europe/Madrid. */
  yourTime: 'Your time ({zone})',
  alsoIn: 'Also show in time zone',
} as const;
