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

/**
 * cronstrue goes from small to large: minutes, hours, days, months. These languages go the other way
 * ("Monday to Friday, 09:00"), so there each phrase starts with the mark of its field, and the phrases
 * change places at the end.
 */
const LARGE_FIRST = ['hi', 'mr', 'zh-Hans', 'ko'];
const HOURS = '\u0004', DAYS = '\u0005', WEEKDAYS = '\u0006', MONTHS = '\u0007';
/** "…and on Monday" and "…starting March" stay with the phrase before them. */
const AND = '\u0003', START = '\u0002';
const MARKS = /[\u0002-\u0007]/g;

/** `parts` are the five fields. `bothDays`: a day has to match both day fields, not one of them. */
export function cronText(parts: string[], bothDays: boolean): string {
  const [, hours, , , weekdays] = parts;
  const { language } = toolsConfig();
  const largeFirst = LARGE_FIRST.includes(language);
  const mark = (m: string, text: string) => (largeFirst ? m + text : text);
  const through = () => mark(WEEKDAYS, t('through', { from: X, to: X }));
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
    everyHour: () => mark(HOURS, t('everyHour')),
    everyX0Hours: (s = '') => mark(HOURS, t('everyHours', { n: Number(s) })),
    betweenX0AndX1: () => mark(HOURS, t('hoursBetween', { from: X, to: X })),
    atX0: () => mark(HOURS, t('atHours', { n: several(hours), times: X })),
    commaEveryDay: () => `, ${mark(DAYS, t('everyDay'))}`,
    commaEveryX0Days: () => `, ${mark(DAYS, t('everyDays', { days: X }))}`,
    commaBetweenDayX0AndX1OfTheMonth: () => `, ${mark(DAYS, t('daysBetween', { from: X, to: X }))}`,
    commaOnDayX0OfTheMonth: (s = '') => `, ${mark(DAYS, t('onDays', { n: several(s), days: X }))}`,
    commaX0ThroughX1: () => `, ${through()}`,
    commaMonthX0ThroughMonthX1: () => `, ${mark(MONTHS, t('through', { from: X, to: X }))}`,
    // Has to end with commaX0ThroughX1: cronstrue takes the "and" from what comes before it.
    commaAndX0ThroughX1: () => `, ${mark(AND, t('andThrough', { from: X, to: X }).replace(t('through', { from: X, to: X }), through))}`,
    commaOnlyOnX0: (s = '') => `, ${mark(WEEKDAYS, t('onlyOn', { n: several(s), weekdays: X }))}`,
    commaAndOnX0: () => `, ${mark(AND, t('andOn', { n: several(weekdays), weekdays: X }))}`,
    commaEveryX0DaysOfTheWeek: () => `, ${mark(WEEKDAYS, t('everyWeekdays', { days: X }))}`,
    commaEveryX0Months: () => `, ${mark(MONTHS, t('everyMonths', { months: X }))}`,
    commaOnlyInX0: (s = '') => `, ${mark(MONTHS, t('onlyIn', { n: several(s), months: X }))}`,
    commaStartingX0: () => `, ${mark(START, t('starting', { when: X }))}`,
    daysOfTheWeek: () => Array.from({ length: 7 }, (_, i) => weekday(i)),
    monthsOfTheYear: () => Array.from({ length: 12 }, (_, i) => month(i)),
  };
  locales.page = Object.assign(Object.create(locales.en), own);
  let text = toString(parts.join(' '), { locale: 'page', use24HourTimeFormat: true, verbose: true, logicalAndDayFields: bothDays });
  // Only English has a comma before the last one of a list.
  if (language !== 'en') text = text.replaceAll(`, ${t('and')} `, ` ${t('and')} `);
  // "d’avril à juin"
  if (language === 'fr') text = text.replace(/\bde (?=[aeiou])/g, 'd’');
  if (text.startsWith(TIME)) {
    const times = hours.split(',').length;
    text = text.slice(1).replace(new RegExp(`^\\s*((?:.*?\\d\\d:\\d\\d){${times}})`), (_, at: string) => t('at', { times: at }));
  }
  if (largeFirst) text = turnAround(text, language);
  return text.charAt(0).toLocaleUpperCase(language) + text.slice(1);
}

/** The phrases from large to small. Only the first mark of a field starts a phrase: in "9, 11 to 13 and 15" the range has one too. */
function turnAround(text: string, language: string): string {
  const zh = language === 'zh-Hans';
  const starts = [HOURS, DAYS, MONTHS, ...(text.includes(`, ${AND}`) ? [] : [WEEKDAYS])].map((m) => text.indexOf(`, ${m}`)).filter((i) => i > 0).sort((a, b) => a - b);
  const phrases = [0, ...starts].map((from, i) => text.slice(from ? from + 2 : 0, starts[i]));
  const said = phrases.reverse().map((phrase) => {
    let s = phrase.replaceAll(`, ${AND}`, zh ? '' : ' ').replaceAll(`, ${START}`, START);
    if (zh) s = s.replaceAll(', ', '、').replace(/(?<=\p{Script=Han}) (?=和)|(?<=和) (?=\p{Script=Han})/gu, '').replace(/(?<=\p{Script=Han})(?=\d)|(?<=\d)(?=\p{Script=Han})/gu, ' ');
    if (language === 'ko') s = s.replaceAll('에 및 ', ' 및 ').replaceAll('에부터', '부터'); // "on" is said once, at the end, and not before "from"
    return s.replaceAll(START, zh ? '，' : ', ').replace(MARKS, '');
  });
  return said.join(zh ? '，' : ', ');
}
