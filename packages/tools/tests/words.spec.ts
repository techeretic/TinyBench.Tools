// Words in scripts where a space or a letter class isn't enough (lib/words.ts, and the tools that use it).
import { expect, test } from './helpers';
import { chunk, highlight, terms } from '../src/lib/ask-docs';
import { diffWords } from '../src/lib/diff';
import { compile, newRule } from '../src/lib/find-replace';
import { split, words } from '../src/lib/rewrite';
import { joinWords, type Word } from '../src/lib/ocr-layout';
import { detect } from '../src/lib/translate';
import { countWords, spans, wordsOf, wrapLines } from '../src/lib/words';
import { openTool } from './helpers';

const ZH = '“你好，世界！”她说。我们今天去公园散步（如果不下雨）。';

test('words: Hindi vowel signs are part of a word, Chinese is cut into words', () => {
  expect(wordsOf('हिंदी में कैफ़े, मराठी आणि ॲप।')).toEqual(['हिंदी', 'में', 'कैफ़े', 'मराठी', 'आणि', 'ॲप']);
  expect(wordsOf('don’t re-do it')).toEqual(['don’t', 're-do', 'it']);
  expect(wordsOf('我们今天去公园')).toEqual(['我们', '今天', '去', '公园']);
  expect(countWords('One, two — three')).toBe(4);
  expect(countWords('한국어 문장은 띄어 써요.')).toBe(4);
  expect(countWords('')).toBe(0);
  expect(countWords('我们今天去公园。')).toBe(4);
  // Nothing is lost, and no piece starts with a comma or ends with an opening bracket.
  const pieces = spans(ZH).map((s) => s.text);
  expect(pieces.join('')).toBe(ZH);
  for (const p of pieces) expect(p).not.toMatch(/^[，。！”）]|[（“]$/);
  expect(wrapLines('one two three', (l) => l.length <= 7)).toEqual(['one two', 'three']);
  expect(wrapLines('我们今天去公园散步', (l) => l.length <= 5)).toEqual(['我们今天去', '公园散步']);
  expect(wrapLines('', () => true)).toEqual(['']);
});

test('long Chinese texts are cut into parts and passages like any other', () => {
  const long = ZH.repeat(60);
  const parts = split(long, 200);
  expect(parts.length).toBeGreaterThan(3);
  expect(parts.join('')).toBe(long);
  for (const p of parts) expect(words(p)).toBeLessThanOrEqual(200);
  const passages = chunk(long, { doc: 0 });
  expect(passages.length).toBeGreaterThan(5);
  for (const p of passages) expect(countWords(p.text)).toBeLessThanOrEqual(120);
  expect(terms('公园在哪里？')).toContain('公园');
  expect(highlight('我们去公园。', '公园').filter((p) => p.hit).map((p) => p.text)).toEqual(['公园']);
});

test('whole words: a vowel sign after the match is still the same word', () => {
  const re = compile({ ...newRule(), find: 'कल', wholeWord: true }, false);
  expect('कल कला काल कल।'.replace(re, 'X')).toBe('X कला काल X।');
});

test('the language of a text: Chinese is not Japanese, Marathi is not Hindi', () => {
  expect(detect('我们今天去公园散步，天气很好。')).toBe('zh');
  expect(detect('今日は公園へ散歩に行きます。')).toBe('ja');
  expect(detect('오늘은 공원에 산책하러 가요.')).toBe('ko');
  expect(detect('आज मौसम बहुत अच्छा है और हम पार्क में जा रहे हैं।')).toBe('hi');
  expect(detect('आज हवामान खूप छान आहे आणि आम्ही बागेत जात आहोत.')).toBe('mr');
});

test('word-counter, slug-generator and case-converter with Hindi, Chinese and Korean', async ({ page }) => {
  await openTool(page, 'word-counter');
  const words = page.locator('.stat', { has: page.getByText('Words', { exact: true }) }).locator('b');
  const sentences = page.locator('.stat', { has: page.getByText('Sentences', { exact: true }) }).locator('b');
  await page.locator('textarea').fill('यह हिंदी है। यह मेरी किताब है।');
  await expect(words).toHaveText('7'); await expect(sentences).toHaveText('2');
  await page.locator('textarea').fill('我们今天去公园。公园很大！');
  await expect(words).toHaveText('6'); await expect(sentences).toHaveText('2');
  await expect(page.locator('.chips')).toContainText('公园 · 2');

  await openTool(page, 'slug-generator');
  await page.getByLabel('Titles, one per line').fill('हिंदी में स्वागत है!\n더 나은 Café 메뉴\n写好 Café 菜单');
  const slugs = page.locator('table.list td.mono');
  await expect(slugs).toHaveText(['हिंदी-में-स्वागत-है', '더-나은-cafe-메뉴', '写好-cafe-菜单']);
  expect((await slugs.nth(1).textContent())).toBe('더-나은-cafe-메뉴'.normalize('NFC'));

  await openTool(page, 'case-converter');
  await page.locator('textarea').first().fill('हिंदी में नमस्ते');
  await expect(page.locator('body')).toContainText('हिंदी_में_नमस्ते');
});

test('a word diff shows the changed Chinese words, not the whole sentence', () => {
  expect(diffWords('我们今天去公园。', '我们明天去公园。')).toEqual([
    { t: ' ', text: '我们' }, { t: '-', text: '今天' }, { t: '+', text: '明天' }, { t: ' ', text: '去公园。' },
  ]);
  expect(diffWords(' one two', ' one  three').map((p) => p.t + p.text)).toEqual(['  one  ', '-two', '+three']);
});

/** A line from the engine: pieces and the gap before each, in pixels, 100 high. */
const line = (...pieces: (string | number)[]) => {
  let x = 0;
  const words: Word[] = [];
  for (const p of pieces) {
    if (typeof p === 'number') { x += p; continue; }
    words.push({ text: p, confidence: 1, left: x, top: 0, right: x + 80 * p.length, bottom: 100, lineStart: !words.length, lineEnd: false });
    x += 80 * p.length;
  }
  return words;
};

test('text recognition: the pieces of Chinese, Japanese and Korean go back together', () => {
  expect(joinWords(line('今天', 0, '天', 40, '气', 0, '，', 30, '用', 40, 'iPhone', 40, '15', 40, '上', 50, '网', 0, '。'))).toBe('今天天气，用 iPhone 15 上网。');
  expect(joinWords(line('今日', 0, 'は', 20, '天気', 0, 'です', 0, '。'))).toBe('今日は天気です。');
  expect(joinWords(line('파', 24, '일', 30, '을', 52, '열고', 45, '저장', 61, '버', 33, '튼', 24, '을', 64, '누', 27, '르', 33, '세요.'))).toBe('파일을 열고 저장 버튼을 누르세요.');
  expect(joinWords(line('감', 14, '사', 15, '합', 13, '니다'))).toBe('감사합니다');
  expect(joinWords(line('오늘은', 40, '날씨가', 38, '좋아요'))).toBe('오늘은 날씨가 좋아요');
  expect(joinWords(line('The', 10, '“quick”', 5, 'fox', 40, 'हिन्दी', 5, 'में'))).toBe('The “quick” fox हिन्दी में');
});
