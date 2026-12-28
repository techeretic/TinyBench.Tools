// Languages (#61): the message helper, number and date formats, the test language, and Slug
// Generator, the first tool that runs fully from message files.
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { configureTools } from '../src/config';
import { addMessages, date, languageName, list, messages, number, parseNumber, plainNumber } from '../src/i18n';
import { CodedError, errorReply } from '../src/i18n/errors';
import { errorText } from '../src/i18n/error-text';
import { disguise } from '../src/i18n/test-language';
import { expect, openTool, test } from './helpers';

const speak = (language: string) => configureTools({ language });
test.afterEach(() => speak('en'));

test.describe('message helper', () => {
  const t = messages('demo', {
    hello: 'Hello {name}',
    pages: { one: '{n} page', other: '{n} pages' },
    guide: 'Read <a>the guide</a> for <b>{file}</b> first',
    onlyEnglish: { one: '{n} file', other: '{n} files' },
  });
  addMessages('es', 'demo', {
    hello: 'Hola, {name}',
    pages: { one: '{n} página', many: '{n} de páginas', other: '{n} páginas' },
    guide: 'Antes, lee <a>la guía</a> de <b>{file}</b>',
  });
  addMessages('fr', 'demo', { pages: { one: '{n} page', other: '{n} pages' } });
  const guide = (file: string) => renderToStaticMarkup(h('p', null, t.rich('guide', { a: (c) => h('a', { key: 'a' }, c), b: (c) => h('b', { key: 'b' }, c) }, { file })));

  test('values, plurals and tags', () => {
    expect(t('hello', { name: 'Ana' })).toBe('Hello Ana');
    expect([0, 1, 2, 1234].map((n) => t('pages', { n }))).toEqual(['0 pages', '1 page', '2 pages', '1,234 pages']);
    expect(guide('a.pdf')).toBe('<p>Read <a>the guide</a> for <b>a.pdf</b> first</p>');
  });

  test('a value is never read as a tag or a placeholder', () => {
    expect(guide('<a>x</a>.pdf')).toBe('<p>Read <a>the guide</a> for <b>&lt;a&gt;x&lt;/a&gt;.pdf</b> first</p>');
    expect(t('hello', { name: '{name} $& $1' })).toBe('Hello {name} $& $1');
  });

  test('another language, with its own plural rules and English as the fallback', () => {
    speak('es');
    expect(t('hello', { name: 'Ana' })).toBe('Hola, Ana');
    expect([1, 2, 1e6].map((n) => t('pages', { n }))).toEqual(['1 página', '2 páginas', '1.000.000 de páginas']);
    expect(guide('a.pdf')).toBe('<p>Antes, lee <a>la guía</a> de <b>a.pdf</b></p>');
    expect([1, 2].map((n) => t('onlyEnglish', { n }))).toEqual(['1 file', '2 files']);
    speak('fr');
    expect(t('pages', { n: 0 })).toBe('0 page'); // zero is singular in French
    // English text keeps English plural rules.
    expect(t('onlyEnglish', { n: 0 })).toBe('0 files');
  });

  test('numbers, dates, lists and language names follow the page', () => {
    const day = new Date(2026, 11, 15);
    speak('de');
    expect(number(1234567.5)).toBe('1.234.567,5');
    expect(date(day, { dateStyle: 'long' })).toBe('15. Dezember 2026');
    expect(list(['A', 'B', 'C'])).toBe('A, B und C');
    expect(languageName('es')).toBe('Spanisch');
    speak('ko');
    expect(languageName('en')).toBe('영어');
    // Marathi pages have the digits 0 to 9, like the numbers people type and copy.
    speak('mr');
    expect(number(1234567.5)).toBe('12,34,567.5');
    speak('hi');
    expect(number(1234567.5)).toBe('12,34,567.5');
  });

  test('typed numbers: either decimal sign, and never another number', () => {
    const same = { '1.5': 1.5, '1,5': 1.5, '12,50': 12.5, ',5': 0.5, '5,': 5, '0,125': 0.125, '-3,2': -3.2, '\u22123.2': -3.2, '1,234.5': 1234.5, '1.234,5': 1234.5, '1 234,5': 1234.5, '1\u202f234,5': 1234.5, '1’234.50': 1234.5, '1,234,567': 1234567, '1.234.567': 1234567, '12,34,567': 1234567, '1234.567': 1234.567, '1234,567': 1234.567, '1.5e3': 1500, '1,5E-3': 0.0015, '1.234e3': 1234, ' 42 ': 42 };
    const unclear = ['', '-', ',', 'x', '1,2,3', '1.2.3', '1,234.5.6', '12 50', '1.23,456', '12,34.567,8', '1-2', '3 km', 'Infinity', 'NaN'];
    for (const language of ['en', 'es', 'pt-BR', 'fr', 'de', 'hi', 'mr', 'zh-Hans', 'ko']) {
      const point = !['es', 'pt-BR', 'fr', 'de'].includes(language);
      speak(language);
      for (const [typed, n] of Object.entries(same)) expect(parseNumber(typed), `${typed} in ${language}`).toBe(n);
      for (const typed of unclear) expect(parseNumber(typed), `"${typed}" in ${language}`).toBeNaN();
      // What the page writes is read back as the same number.
      for (const n of [0, 0.1, 1234.5, 1.234, 1234567.891, 0.000001, 8.8755]) for (const text of [plainNumber(n), number(n, { maximumFractionDigits: 10 })]) expect(parseNumber(text), `${text} in ${language}`).toBe(n);
      // The one that can mean two things.
      expect(parseNumber('1.234')).toBe(point ? 1.234 : 1234);
      expect(parseNumber('1,234')).toBe(point ? 1234 : 1.234);
      // With an exponent a comma that might group thousands is not guessed: 1234 or 1234000.
      expect(parseNumber('1,234e3'), language).toEqual(point ? NaN : 1234);
    }
  });

  test('a very long text that is not a number is refused at once', () => {
    speak('en');
    const from = performance.now();
    expect(parseNumber('0'.repeat(200_000) + 'x')).toBeNaN();
    expect(performance.now() - from).toBeLessThan(1000);
  });

  test('worker errors travel as codes; other errors keep their text', () => {
    // As posted: a copy, without the class.
    const sent = structuredClone(errorReply(new CodedError('downloadFailed', { status: '404' })));
    expect(errorText(sent)).toBe('The download failed (HTTP 404). Check your connection and try again.');
    expect(errorText(errorReply(new Error('Out of memory')))).toBe('Out of memory');
    addMessages('es', 'errors', { avifFailed: 'Falló la conversión a AVIF.' });
    speak('es');
    expect(errorText({ code: 'avifFailed' })).toBe('Falló la conversión a AVIF.');
  });

  test('the test language keeps values and tags', () => {
    expect(disguise('Merge {n} in <a>file</a>')).toMatch(/^\[Mérgé \{n\} íñ <a>fílé<\/a> ~+\]$/);
    expect(disguise({ one: 'a', other: 'b' })).toEqual({ one: '[á ~]', other: '[b ~]' });
  });
});

test('only the site\'s test build uses the test language', () => {
  const root = fileURLToPath(new URL('../../../', import.meta.url));
  const uses = ['packages/tools/src', 'src', 'design-system/components'].flatMap((dir) =>
    (readdirSync(root + dir, { recursive: true }) as string[])
      .filter((f) => /\.(tsx?|js|astro)$/.test(f) && !f.endsWith('i18n/test-language.ts'))
      .filter((f) => /from '[^']*test-language'|import\([^)]*test-language/.test(readFileSync(`${root}${dir}/${f}`, 'utf8'))));
  expect(uses).toEqual(['i18n/load.ts', 'lib/languages.ts']); // load.ts: in the test build only, which build-sw.mjs checks
});

test.describe('formats on an English page', () => {
  const count = async (page: import('@playwright/test').Page) => {
    await openTool(page, 'word-counter');
    await page.locator('textarea').first().fill('word '.repeat(1234));
    return page.locator('.stat b').first();
  };
  test.describe('German browser', () => {
    test.use({ locale: 'de-DE' });
    test('English number format', async ({ page }) => { await expect(await count(page)).toHaveText('1,234'); });
  });
  test.describe('Indian English browser', () => {
    test.use({ locale: 'en-IN' });
    test('keeps its own format', async ({ page }) => {
      await openTool(page, 'unit-converter');
      await page.locator('input').first().fill('1234567');
      await expect(page.locator('.tool-root')).toContainText('12,34,567');
    });
  });
});

test.describe('Slug Generator', () => {
  test('English is unchanged', async ({ page }) => {
    await openTool(page, 'slug-generator');
    const tool = page.locator('.tool-root');
    await expect(tool.getByLabel('Lowercase')).toBeChecked();
    await expect(tool.getByLabel('Drop small words (a, the, of…)')).not.toBeChecked();
    await expect(tool.getByLabel('Maximum length, 0 for none')).toHaveValue('0');
    await expect(tool.getByLabel('Titles, one per line')).toHaveValue(/Café Menus/);
    await expect(tool.getByRole('button', { name: 'Copy all' })).toBeVisible();
    await expect(tool.getByRole('button', { name: 'Copy', exact: true })).toHaveCount(3);
    await expect(tool).toContainText('Accents are removed (café → cafe), & becomes “and”, and letters from other scripts are kept.');
    await expect(tool.locator('td.mono').first()).toHaveText('10-tips-for-writing-better-cafe-menus-2026-edition');
  });

  test('test language: no plain English left, and it fits a phone', async ({ page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await page.setViewportSize({ width: 412, height: 900 });
    await page.goto('/tools/slug-generator/?lang=en-XA', { waitUntil: 'networkidle' });
    await expect(page.getByRole('button', { name: '[Çópý áll' })).toBeVisible();
    await page.getByRole('button', { name: '[Çópý áll' }).click();
    await expect(page.locator('.tool-root').getByRole('button', { name: '[Çópíéd' })).toBeVisible(); // for 1.5 s
    const texts = await page.locator('.tool-root').evaluate((root) => {
      const out: string[] = [];
      const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      while (walk.nextNode()) {
        const el = walk.currentNode.parentElement!;
        // What the person typed and the slugs made from it aren't translated.
        if (!el.closest('textarea, td.mono, style, script')) out.push(walk.currentNode.textContent!.trim());
      }
      for (const el of root.querySelectorAll('[aria-label], [placeholder], [title]')) for (const a of ['aria-label', 'placeholder', 'title']) out.push(el.getAttribute(a) ?? '');
      return out.filter((t) => /[a-z]/i.test(t));
    });
    expect(texts.length).toBeGreaterThan(8);
    // Code styles are names, the same in every language.
    const names = ['kebab-case', 'snake_case', 'dot.case'];
    expect(texts.filter((t) => !/^\[.*~\]$/.test(t) && !names.includes(t))).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  });
});
