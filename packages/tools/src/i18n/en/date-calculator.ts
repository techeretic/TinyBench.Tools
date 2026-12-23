export default {
  difference: 'Days between dates',
  change: 'Add or subtract',
  startDate: 'Start date',
  endDate: 'End date',
  swap: 'Swap dates',
  includeEnd: 'Include end date',
  // The result. <m> is smaller, after the number.
  apart: { one: '{n} day <m>apart</m>', other: '{n} days <m>apart</m>' },
  /** The end date is before the start date. */
  before: { one: '{n} day <m>before</m>', other: '{n} days <m>before</m>' },
  /** {n} is always 0. */
  sameDay: { one: '{n} day <m>(same day)</m>', other: '{n} days <m>(same day)</m>' },
  // The same time in years, months and days: "1 year, 2 months, 3 days"
  nYears: { one: '{n} year', other: '{n} years' },
  nMonths: { one: '{n} month', other: '{n} months' },
  nDays: { one: '{n} day', other: '{n} days' },
  calendar: 'Calendar',
  /** Weeks and the days left over, short: "4w 2d". */
  weeksDays: '{weeks}w {days}d',
  weeks: 'Weeks',
  workingDays: 'Working days (Mon–Fri)',
  hours: 'Hours',
  /** {from} and {to} are whole dates: "Wednesday, January 31, 2024". */
  range: '{from} → {to}. Public holidays are not excluded.',
  add: '+ Add',
  subtract: '− Subtract',
  // Above the amounts
  years: 'Years',
  months: 'Months',
  days: 'Days',
  workingOnly: 'Working days only',
  /** {date} is like 2024-02-29. */
  after: { one: '{date} · {n} calendar day after the start date.', other: '{date} · {n} calendar days after the start date.' },
  earlier: { one: '{date} · {n} calendar day before the start date.', other: '{date} · {n} calendar days before the start date.' },
  afterWorking: { one: '{date} · {n} calendar day after the start date (skipping weekends).', other: '{date} · {n} calendar days after the start date (skipping weekends).' },
  earlierWorking: { one: '{date} · {n} calendar day before the start date (skipping weekends).', other: '{date} · {n} calendar days before the start date (skipping weekends).' },
} as const;
