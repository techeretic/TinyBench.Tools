// The words for a cron expression (lib/cron-text.ts): in English the same as cronstrue's, and in no language half English.
import { readFileSync } from 'node:fs';
import cronstrue from 'cronstrue';
import { expect, test } from './helpers';
import { configureTools } from '../src/config';
import { addMessages } from '../src/i18n';
import { rng } from '../src/lib/fake-data';
import { cronText } from '../src/lib/cron-text';

const MIN = ['0', '5', '30', '1', '*', '*/5', '*/7', '5-10', '5,10', '5,10,40', '5-10,20', '10/15', '5-30/5'];
const HOUR = ['*', '0', '9', '9,17', '9,12,17', '9-17', '9-11,15', '*/6', '*/5', '8/2', '8-18/2'];
const DOM = ['*', '*', '1', '1,15', '1,10,20', '1-7', '1-5,10', '*/2', '5/3'];
const MONTH = ['*', '*', '2', '1,6', '1-3', '1-3,6', '*/3', '3/2'];
const DOW = ['*', '*', '0', '7', '1-5', '1,3', '1,3,5', '1-3,5', '*/2', '2/2'];

test('English is cronstrue’s, for thousands of expressions', () => {
  const r = rng('cron'), pick = (a: string[]) => a[Math.floor(r() * a.length)];
  const wrong: string[] = [];
  for (let i = 0; i < 4000; i++) {
    const e = [MIN, HOUR, DOM, MONTH, DOW].map(pick);
    const both = e[2].startsWith('*') || e[4].startsWith('*');
    const ours = cronText(e, both), theirs = cronstrue.toString(e.join(' '), { use24HourTimeFormat: true, verbose: true, logicalAndDayFields: both });
    if (ours !== theirs) wrong.push(`${e.join(' ')}: ${ours} | ${theirs}`);
  }
  expect(wrong).toEqual([]);
});

for (const [language, said] of Object.entries(SAID())) {
  test(`in ${language}`, () => {
    addMessages(language, 'cron-explainer', JSON.parse(readFileSync(new URL(`../src/i18n/${language}/cron-explainer.json`, import.meta.url), 'utf8')));
    configureTools({ language });
    try {
      for (const [e, text] of Object.entries(said)) {
        const parts = e.split(' ');
        expect(cronText(parts, parts[2].startsWith('*') || parts[4].startsWith('*')), e).toBe(text);
      }
      const wrong: string[] = [];
      for (const m of MIN) for (const h of HOUR) for (const d of DOM) for (const w of DOW) {
        const text = cronText([m, h, d, '*', w], d.startsWith('*') || w.startsWith('*'));
        if (/%s|[\u0001-\u0007]|undefined|\b(every|at|on|day|and|past|hour|only)\b/.test(text)) wrong.push(`${m} ${h} ${d} * ${w}: ${text}`);
      }
      expect(wrong).toEqual([]);
    } finally { configureTools({ language: 'en' }); }
  });
}

function SAID(): Record<string, Record<string, string>> {
  return {
    es: {
      '0 9 * * 1-5': 'A las 09:00, de lunes a viernes',
      '0 */6 * * *': 'A la hora en punto, cada 6 horas, todos los días',
      '5 */3 1-7 2 1-5': 'En el minuto 5, cada 3 horas, del día 1 al 7 del mes y de lunes a viernes, solo en febrero',
      '0 9,12 1,15 4,8 1,3': 'A las 09:00 y 12:00, los días 1 y 15 del mes y estos días: lunes y miércoles, solo estos meses: abril y agosto',
      '10 9-11,15 1 * 1': 'En el minuto 10, a estas horas: de 09:00 a 11:59 y 15:00, el día 1 del mes y el lunes',
    },
    'pt-BR': {
      '0 9 * * 1-5': 'Às 09:00, de segunda-feira a sexta-feira',
      '0 */6 * * *': 'No início da hora, a cada 6 horas, todos os dias',
      '5 */3 1-7 2 1-5': 'No minuto 5, a cada 3 horas, do dia 1 ao 7 do mês e de segunda-feira a sexta-feira, somente em fevereiro',
      '0 9,12 1,15 4,8 1,3': 'Às 09:00 e 12:00, nos dias 1 e 15 do mês e nestes dias: segunda-feira e quarta-feira, somente nestes meses: abril e agosto',
      '10 9-11,15 1 * 1': 'No minuto 10, nestes horários: de 09:00 a 11:59 e 15:00, no dia 1 do mês e a cada segunda-feira',
    },
    fr: {
      '0 9 * * 1-5': 'À 09:00, de lundi à vendredi',
      '0 */6 * * *': 'À l’heure pile, toutes les 6 heures, tous les jours',
      '5 */3 1-7 2 1-5': 'À la minute 5, toutes les 3 heures, du jour 1 au jour 7 du mois et de lundi à vendredi, uniquement en février',
      '0 9,12 1,15 4,8 1,3': 'À 09:00 et 12:00, les jours 1 et 15 du mois et ces jours\u00a0: lundi et mercredi, uniquement ces mois\u00a0: avril et août',
      '0 9 * 4-6 *': 'À 09:00, tous les jours, d’avril à juin',
      '10 9-11,15 1 * 1': 'À la minute 10, à ces heures\u00a0: de 09:00 à 11:59 et 15:00, le jour 1 du mois et le lundi',
    },
    de: {
      '0 9 * * 1-5': 'Um 09:00 Uhr, von Montag bis Freitag',
      '0 */6 * * *': 'Zur vollen Stunde, alle 6 Stunden, jeden Tag',
      '5 */3 1-7 2 1-5': 'In Minute 5, alle 3 Stunden, vom 1. bis 7. Tag des Monats und von Montag bis Freitag, nur im Februar',
      '0 9,12 1,15 4,8 1,3': 'Um 09:00 und 12:00 Uhr, an den Tagen 1 und 15 des Monats und an diesen Tagen: Montag und Mittwoch, nur in diesen Monaten: April und August',
      '10 9-11,15 1 * 1': 'In Minute 10, zu diesen Zeiten: von 09:00 bis 11:59 und 15:00, am 1. Tag des Monats und am Montag',
    },
    hi: {
      '0 9 * * 1-5': 'सोमवार से शुक्रवार, 09:00 बजे',
      '0 */6 * * *': 'हर दिन, हर 6 घंटे पर, घंटा शुरू होते ही',
      '5 */3 1-7 2 1-5': 'सिर्फ़ फ़रवरी में, महीने की 1 से 7 तारीख़ के बीच और सोमवार से शुक्रवार, हर 3 घंटे पर, 5 मिनट पर',
      '0 9,12 1,15 4,8 1,3': 'सिर्फ़ अप्रैल और अगस्त में, महीने की 1 और 15 तारीख़ को और सोमवार और बुधवार को, 09:00 और 12:00 बजे',
      '10 9-11,15 1 * 1': 'महीने की 1 तारीख़ को और सोमवार को, 09:00 से 11:59 और 15:00 बजे, 10 मिनट पर',
      '15 10 5/3 * *': 'महीने में हर 3 दिन पर, शुरुआत महीने की 5 तारीख़ को, 10:15 बजे',
      '* 8/2 * 4-6 *': 'अप्रैल से जून, हर दिन, हर 2 घंटे पर, शुरुआत 08:00 बजे, हर मिनट',
    },
    mr: {
      '0 9 * * 1-5': 'सोमवार ते शुक्रवार, 09:00 वाजता',
      '0 */6 * * *': 'दररोज, दर 6 तासांनी, तास सुरू होताच',
      '5 */3 1-7 2 1-5': 'फक्त फेब्रुवारीमध्ये, महिन्याच्या 1 ते 7 तारखेदरम्यान आणि सोमवार ते शुक्रवार, दर 3 तासांनी, तास सुरू झाल्यानंतर 5 मिनिटांनी',
      '0 9,12 1,15 4,8 1,3': 'फक्त एप्रिल आणि ऑगस्टमध्ये, महिन्याच्या 1 आणि 15 तारखेला आणि सोमवार आणि बुधवार या दिवशी, 09:00 आणि 12:00 वाजता',
      '10 9-11,15 1 * 1': 'महिन्याच्या 1 तारखेला आणि सोमवार या दिवशी, 09:00 ते 11:59 आणि 15:00 वाजता, तास सुरू झाल्यानंतर 10 मिनिटांनी',
      '15 10 5/3 * *': 'महिन्यात दर 3 दिवसांनी, सुरुवात महिन्याच्या 5 तारखेला, 10:15 वाजता',
      '* 8/2 * 4-6 *': 'एप्रिल ते जून, दररोज, दर 2 तासांनी, सुरुवात 08:00 वाजता, दर मिनिटाला',
    },
    'zh-Hans': {
      '0 9 * * 1-5': '星期一到星期五，09:00',
      '0 */6 * * *': '每天，每 6 小时，整点',
      '5 */3 1-7 2 1-5': '仅限二月，每月 1 日到 7 日之间和星期一到星期五，每 3 小时，第 5 分钟',
      '0 9,12 1,15 4,8 1,3': '仅限四月和八月，每月 1 和 15 日和星期一和星期三，09:00 和 12:00',
      '10 9-11,15 1 * 1': '每月 1 日和星期一，09:00 到 11:59 和 15:00，第 10 分钟',
      '15 10 5/3 * *': '每月中每 3 天，从每月 5 日开始，10:15',
      '* 8/2 * 4-6 *': '四月到六月，每天，每 2 小时，从08:00 开始，每分钟',
    },
    ko: {
      '0 9 * * 1-5': '월요일부터 금요일까지, 09:00에',
      '0 */6 * * *': '매일, 6시간마다, 정각에',
      '5 */3 1-7 2 1-5': '2월에만, 매월 1일부터 7일까지 및 월요일부터 금요일까지, 3시간마다, 5분에',
      '0 9,12 1,15 4,8 1,3': '4월 및 8월에만, 매월 1 및 15일에 그리고 월요일 및 수요일에, 09:00 및 12:00에',
      '10 9-11,15 1 * 1': '매월 1일에 그리고 월요일에, 09:00부터 11:59까지 및 15:00에, 10분에',
      '15 10 5/3 * *': '한 달에 3일마다, 매월 5일부터, 10:15에',
      '* 8/2 * 4-6 *': '4월부터 6월까지, 매일, 2시간마다, 08:00부터, 매분',
    },
  };
}
