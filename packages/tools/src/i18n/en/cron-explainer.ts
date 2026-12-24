export default {
  expression: 'Cron expression',
  // Ready-made schedules
  every5Minutes: 'Every 5 minutes',
  hourly: 'Hourly',
  weekdaysAt9: 'Weekdays at 9:00',
  dailyAt230: 'Daily at 2:30',
  sundays: 'Sundays at midnight',
  firstOfMonth: 'First of the month',
  every6Hours: 'Every 6 hours',
  // The five fields
  minute: 'Minute',
  hour: 'Hour',
  dayOfMonth: 'Day of month',
  month: 'Month',
  dayOfWeek: 'Day of week',
  // Mistakes. {field} is one of the five above.
  fiveFields: 'Expected 5 fields (minute hour day month weekday), got {n}.',
  outOfRange: '{field}: “{value}” is not between {min} and {max}.',
  badStep: '{field}: bad step “{step}”.',
  backwards: '{field}: range “{range}” runs backwards.',
  // The answer
  valid: 'Valid expression',
  nextRuns: 'Next runs',
  localTime: 'Local time',
  never: 'This schedule never runs (for example, February 30th).',
  note: 'When both day-of-month and day-of-week are set, cron runs when <em>either</em> matches, or only when both do if one of them starts with <code>{star}</code>, like <code>{step}</code>. Shortcuts like <code>{daily}</code> and <code>{hourly}</code> work too.',

  // The schedule in words: up to four of these with commas between them, in this order: minutes or a time,
  // hours, days, months. "At 09:00, Monday through Friday". The first one gets a capital letter.
  at: 'at {times}',
  minutesBetween: 'every minute between {from} and {to}',
  everyMinute: 'every minute',
  everyMinutes: { one: 'every {n} minute', other: 'every {n} minutes' },
  onTheHour: 'on the hour',
  minutePast: { one: 'at {n} minute past the hour', other: 'at {n} minutes past the hour' },
  /** Several: "at 5 and 10 minutes past the hour". */
  minutesPast: 'at {minutes} minutes past the hour',
  minuteRange: 'minutes {from} through {to} past the hour',
  everyHour: 'every hour',
  everyHours: { one: 'every {n} hour', other: 'every {n} hours' },
  hoursBetween: 'between {from} and {to}',
  /** After words about minutes: "every 5 minutes, at 09:00 and 17:00". */
  atHours: { one: 'at {times}', other: 'at {times}' },
  everyDay: 'every day',
  everyDays: 'every {days} days in a month',
  daysBetween: 'between day {from} and {to} of the month',
  /** One for a single day, other for a list: "on day 1 and 15 of the month". */
  onDays: { one: 'on day {days} of the month', other: 'on day {days} of the month' },
  /** Days of the week or months: "Monday through Friday". Also inside a list. */
  through: '{from} through {to}',
  /** After words about a day of the month, when one of the two is enough. Has to end like "through". */
  andThrough: 'and {from} through {to}',
  onlyOn: { one: 'only on {weekdays}', other: 'only on {weekdays}' },
  /** After words about a day of the month, when one of the two is enough. Has to start with "and". */
  andOn: { one: 'and on {weekdays}', other: 'and on {weekdays}' },
  everyWeekdays: 'every {days} days of the week',
  everyMonths: 'every {months} months',
  onlyIn: { one: 'only in {months}', other: 'only in {months}' },
  /** {when} is another of these: "starting at 5 minutes past the hour". */
  starting: 'starting {when}',
  /** Before the last one of a list. */
  and: 'and',
} as const;
