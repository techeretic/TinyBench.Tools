// A cron expression in words. cronstrue finds out what there is to say ("minutes 5", "Monday to Friday")
// and in which order; every phrase is a message of ours, so it can be right in each language. In
// English the result is the same as cronstrue's own (tests/cron-text.spec.ts).
import cronstrue from 'cronstrue';
import { toolsConfig } from '../config';
import { date, messages } from '../i18n';
import en from '../i18n/en/cron-explainer';

/** Node, in the tests, wraps the library once more than the browser's build does. */
const { locales, toString } = (cronstrue as unknown as { default?: typeof cronstrue }).default ?? cronstrue;

const t = messages('cron-explainer', en);

/** 2023-01-01 was a Sunday. */
const weekday = (i: number) => date(Date.UTC(2023, 0, 1 + i), { weekday: 'long', timeZone: 'UTC' });
const month = (i: number) => date(Date.UTC(2023, i, 1), { month: 'long', timeZone: 'UTC' });

/** Where the time goes: "09:00" or "09:00 and 17:00" follows it. */
const TIME = '\u0001';
/** cronstrue puts the value here. */
const X = '%s';

/** `parts` are the five fields. `bothDays`: a day has to match both day fields, not one of them. */
export function cronText(parts: string[], bothDays: boolean): string {
  const [, hours, , , weekdays] = parts;
  /** 1 for a single value, 2 for a list or a range: picks the form of a message. */
  const several = (s: string) => (/[,-]/.test(s) ? 2 : 1);
  const own = {
    atSpace: () => TIME,
    at: () => TIME,
    spaceAnd: () => ` ${t('and')}`,
    everyMinuteBetweenX0AndX1: () => t('minutesBetween', { from: X, to: X }),
    everyMinute: () => t('everyMinute'),
    everyX0Minutes: (s = '') => t('everyMinutes', { n: Number(s) }),
    onTheHour: () => t('onTheHour'),
    atX0MinutesPastTheHour: (s = '') => (/^\d+$/.test(s) ? t('minutePast', { n: Number(s) }) : t('minutesPast', { minutes: X })),
    minutesX0ThroughX1PastTheHour: () => t('minuteRange', { from: X, to: X }),
    everyHour: () => t('everyHour'),
    everyX0Hours: (s = '') => t('everyHours', { n: Number(s) }),
    betweenX0AndX1: () => t('hoursBetween', { from: X, to: X }),
    atX0: () => t('atHours', { n: several(hours), times: X }),
    commaEveryDay: () => `, ${t('everyDay')}`,
    commaEveryX0Days: () => `, ${t('everyDays', { days: X })}`,
    commaBetweenDayX0AndX1OfTheMonth: () => `, ${t('daysBetween', { from: X, to: X })}`,
    commaOnDayX0OfTheMonth: (s = '') => `, ${t('onDays', { n: several(s), days: X })}`,
    commaX0ThroughX1: () => `, ${t('through', { from: X, to: X })}`,
    commaAndX0ThroughX1: () => `, ${t('andThrough', { from: X, to: X })}`,
    commaOnlyOnX0: (s = '') => `, ${t('onlyOn', { n: several(s), weekdays: X })}`,
    commaAndOnX0: () => `, ${t('andOn', { n: several(weekdays), weekdays: X })}`,
    commaEveryX0DaysOfTheWeek: () => `, ${t('everyWeekdays', { days: X })}`,
    commaEveryX0Months: () => `, ${t('everyMonths', { months: X })}`,
    commaOnlyInX0: (s = '') => `, ${t('onlyIn', { n: several(s), months: X })}`,
    commaStartingX0: () => `, ${t('starting', { when: X })}`,
    daysOfTheWeek: () => Array.from({ length: 7 }, (_, i) => weekday(i)),
    monthsOfTheYear: () => Array.from({ length: 12 }, (_, i) => month(i)),
  };
  locales.page = Object.assign(Object.create(locales.en), own);
  let text = toString(parts.join(' '), { locale: 'page', use24HourTimeFormat: true, verbose: true, logicalAndDayFields: bothDays });
  // Only English has a comma before the last one of a list.
  if (toolsConfig().language !== 'en') text = text.replaceAll(`, ${t('and')} `, ` ${t('and')} `);
  // "d’avril à juin"
  if (toolsConfig().language === 'fr') text = text.replace(/\bde (?=[aeiou])/g, 'd’');
  if (text.startsWith(TIME)) {
    const times = hours.split(',').length;
    text = text.slice(1).replace(new RegExp(`^\\s*((?:.*?\\d\\d:\\d\\d){${times}})`), (_, at: string) => t('at', { times: at }));
  }
  return text.charAt(0).toLocaleUpperCase(toolsConfig().language) + text.slice(1);
}
