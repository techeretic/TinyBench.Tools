export default {
  date: 'Date',
  time: 'Time',
  /** Before the zone, after the date and the time. */
  inZone: 'in time zone',
  now: 'Now',
  /** The date in a city is another one. {shift} is like "+1" or "-1", {n} the same without the sign. */
  dayShift: { one: '({shift} day)', other: '({shift} days)' },
  useAsSource: 'Use as source',
  useCity: 'Use {city} as the source',
  removeCity: 'Remove {city}',
  /** Berlin is an example, and must be the name of the city in your language. */
  addHint: 'Add a city or zone (e.g. Berlin)',
  add: 'Add a time zone',
  planner: 'Meeting planner',
  /** Colors in a table of hours: working hours, and early or late ones. */
  legend: 'Meeting planner · green = 9:00–17:00 local, amber = early/late',
  note: 'Click an hour to select it. Your list of cities is remembered on this device.',
} as const;
