// The registry in other languages (#63), search in them (#65) and scripts/translations.mjs (#67).
import { tools, sharedFaqs, offlineNotes } from '@pshetye/tools/registry';
import { englishTexts, isComplete, localize } from '@pshetye/tools/i18n/registry';
import { fold, searchTools, searchWords, type SearchItem } from '../design-system/components/search';
import { check, english, flat, report, stamp, translation } from '../scripts/translations.mjs';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test, expect } from './helpers';

const merge = {
  name: 'Unir PDF', summary: 'Une varios PDF.', description: 'Une varios PDF en uno.', keywords: ['unir', 'juntar'],
  howTo: ['Añade los PDF.'], about: ['Une varios PDF.'], faq: ['privacy', { q: '¿Hay límite?', a: 'No.' }],
};
const privacy = { q: '¿Se suben mis datos?', a: 'No.' };

test.describe('registry in another language', () => {
  test('without a translation it is the English registry', () => {
    expect(localize({}).tools).toEqual(tools);
    expect(localize(englishTexts()).tools).toEqual(tools);
    expect(localize({}).offlineNotes).toEqual(offlineNotes);
  });

  test('translated text, shared questions once, and English for the rest', () => {
    const es = localize({ tools: { 'merge-pdf': merge }, faq: { privacy } });
    const own = es.tools.find((t) => t.slug === 'merge-pdf')!;
    expect(own).toMatchObject({ name: 'Unir PDF', icon: 'merge', category: 'pdf' });
    expect(own.faq).toEqual([privacy, { q: '¿Hay límite?', a: 'No.' }]);
    const other = es.tools.find((t) => t.slug === 'split-pdf')!;
    expect(other.name).toBe('Split PDF');
    expect(other.faq).toContainEqual(privacy);
    expect(tools.find((t) => t.slug === 'merge-pdf')!.faq![0]).toBe(sharedFaqs.privacy); // English untouched
  });

  test('complete only with every part, shared questions included', () => {
    expect(isComplete({ tools: { 'merge-pdf': merge }, faq: { privacy } }, 'merge-pdf')).toBe(true);
    expect(isComplete({ tools: { 'merge-pdf': merge } }, 'merge-pdf')).toBe(false);
    const { about, ...partly } = merge;
    expect(isComplete({ tools: { 'merge-pdf': partly }, faq: { privacy } }, 'merge-pdf')).toBe(false);
    expect(isComplete({}, 'merge-pdf')).toBe(false);
  });

  test('every offline note is used, and every tool names one that exists', () => {
    const used = new Set(tools.flatMap((t) => (t.offline ? [t.offline.note] : [])));
    expect([...used, 'ready', 'online'].sort()).toEqual(Object.keys(offlineNotes).sort());
  });
});

test.describe('search', () => {
  const item = (slug: string, name: string, keywords: string[] = [], more: Partial<SearchItem> = {}): SearchItem => ({ slug, name, keywords, category: 'pdf', summary: '', ...more });
  const list = [
    item('merge-pdf', 'Unir PDF', ['juntar'], { english: 'Merge PDF' }),
    item('password-generator', 'Generador de contraseñas', ['contraseña segura'], { english: 'Password Generator' }),
    item('jwt-decoder', 'JWT Decoder', ['token']),
  ];
  const find = (q: string, l = list) => searchTools(l, q).map((t) => t.slug);

  test('accents don\'t matter', () => {
    expect(find('contrasena')).toEqual(['password-generator']);
    expect(find('CONTRASEÑA')).toEqual(['password-generator']);
  });
  test('English names work in every language, and untranslated tools are found', () => {
    expect(find('merge pdf')).toEqual(['merge-pdf']);
    expect(find('jwt')).toEqual(['jwt-decoder']);
  });
  test('own name first, then search words', () => {
    expect(find('juntar')).toEqual(['merge-pdf']);
    expect(find('gen')).toEqual(['password-generator']);
  });
  test('everyday wording, word by word, in every language', async () => {
    const { LANGUAGES } = await import('@pshetye/tools/i18n/languages.js');
    const { default: search } = await import('../src/i18n/en/search');
    const QUERIES: Record<string, Record<string, string>> = {
      en: {
        'make pdf smaller': 'compress-pdf', 'combine pdf': 'merge-pdf', 'how do i join two pdfs': 'merge-pdf', 'shrink photo': 'image-compressor', 'resize photo': 'image-resizer',
        'remove bg': 'background-remover', 'convert heic to jpg': 'heic-raw-converter', 'heic jpg': 'heic-raw-converter', 'remove location from photo': 'remove-image-metadata',
        'reduce file size': 'compress-pdf', 'make my video smaller': 'compress-video', 'sign a document': 'sign-pdf', 'cut a song': 'audio-trimmer', 'jpg to pdf': 'images-to-pdf',
      },
      es: { 'hacer pdf más pequeño': 'compress-pdf', 'quitar el fondo de mi foto': 'background-remover', 'firmar documento': 'sign-pdf' },
      'pt-BR': { 'deixar pdf menor': 'compress-pdf', 'tirar fundo da foto': 'background-remover', 'assinar documento': 'sign-pdf' },
      fr: { 'rendre un pdf plus petit': 'compress-pdf', 'enlever le fond d’une photo': 'background-remover', 'signer un document': 'sign-pdf' },
      de: { 'pdf kleiner machen': 'compress-pdf', 'hintergrund vom foto entfernen': 'background-remover', 'dokument unterschreiben': 'sign-pdf' },
      hi: { 'pdf छोटा करें': 'compress-pdf', 'फोटो का बैकग्राउंड हटाएं': 'background-remover', 'वीडियो काटें': 'trim-video' },
      mr: { 'pdf लहान करा': 'compress-pdf', 'फोटोचे बॅकग्राउंड काढा': 'background-remover', 'व्हिडिओ कापा': 'trim-video' },
      'zh-Hans': { '把pdf变小': 'compress-pdf', '去掉照片背景': 'background-remover', '剪切视频': 'trim-video' },
      ko: { 'pdf 작게': 'compress-pdf', 'pdf를 합치기': 'merge-pdf', '문서에 서명': 'sign-pdf' },
    };
    for (const { code } of LANGUAGES) {
      expect(QUERIES[code], `${code} needs everyday searches here`).toBeDefined();
      const own = code === 'en' ? { search, tools: {} } : { search: translation(code).texts.site.search, tools: JSON.parse(readFileSync(`packages/tools/src/i18n/${code}/registry.json`, 'utf8')).tools };
      const all = localize({ tools: own.tools }).tools.map((t, i) => ({ ...t, english: tools[i].name }));
      const words = searchWords(own.search.searchSkip, own.search.searchSame);
      for (const [q, slug] of Object.entries(QUERIES[code])) expect(searchTools(all, q, [], words)[0]?.slug, `${code}: ${q}`).toBe(slug);
      expect(searchTools(all, 'zzzz pdf', [], words), 'every word counts').toEqual([]);
    }
  });
  test('Hindi keeps its marks, and Chinese works without spaces', () => {
    expect(fold('d’un')).toBe(fold("d'un")); // phones type the curly one
    expect(fold('हिन्दी')).toBe('हिन्दी'.normalize('NFC'));
    expect(find('合并', [item('merge-pdf', '在线合并PDF')])).toEqual(['merge-pdf']);
    expect(find('병합', [item('merge-pdf', 'PDF 병합')])).toEqual(['merge-pdf']);
  });
});

test.describe('translation files', () => {
  test('the ones in the repository have no mistakes', async () => {
    const { LANGUAGES } = await import('@pshetye/tools/i18n/languages.js');
    const en = await english();
    expect(LANGUAGES.filter((l) => l.code !== 'en').flatMap((l) => check(en, l.code, translation(l.code)))).toEqual([]);
  });

  /** A language with these files, in a folder of its own. */
  const spanish = (files: Record<string, unknown>) => {
    const root = mkdtempSync(join(tmpdir(), 'tb-translations-'));
    const dirs = { tools: join(root, 'tools'), site: join(root, 'site') };
    for (const [f, texts] of Object.entries(files)) {
      const file = join(dirs[f.split('/')[0] as 'tools' | 'site'], 'es', f.split('/')[1]);
      mkdirSync(join(file, '..'), { recursive: true });
      writeFileSync(file, JSON.stringify(texts));
    }
    return translation('es', dirs);
  };

  test('finds each kind of mistake', async () => {
    const en = await english();
    const mistakes = check(en, 'es', spanish({
      'site/nowhere.json': { a: 'b' },
      'site/home.json': { search: 'Buscar herramientas', step1: '<b>Abre</b> una <i>herramienta</i>', title: '', nope: 'x' },
      'site/settings.json': { restored: { one: 'Se restauró {n}.', few: '{n}' }, light: { other: 'Claro' }, deleteModel: 'Borrar {model} {model}' },
      'tools/registry.json': { tools: { 'merge-pdf': { faq: ['privacidad'] }, nope: { name: 'x' } } },
      'site/status.json': { home: { search: 'perfect' } },
    }));
    expect(mistakes).toEqual([
      'es/registry.json tools.merge-pdf.faq: no shared question "privacidad"',
      'es/registry.json tools.nope.name: not in the English file',
      'es/home.json search: {n} is missing',
      'es/home.json step1: </i> <i> isn\'t in the English',
      'es/home.json title: empty text',
      'es/home.json nope: not in the English file',
      'es/nowhere.json: there is no English file with this name',
      'es/settings.json restored: a plural needs "other"',
      'es/settings.json restored: this language has no plural form "few" (it has many, one, other)',
      'es/settings.json light: English has a text here, this is a plural',
      'es/settings.json deleteModel: a value or tag is used twice',
      'es/status.json home search: "perfect" isn\'t a state and a hash',
    ]);
    const good = { 'site/settings.json': { restored: { one: 'Se restauró un elemento.', many: '{n} de elementos.', other: '{n} elementos.' } }, 'tools/registry.json': { tools: { 'merge-pdf': merge }, faq: { privacy } } };
    expect(check(en, 'es', spanish(good))).toEqual([]);
  });

  test('a line break written as \\n stays those two characters', async () => {
    const en = await english();
    const escapes = (text: string) => check(en, 'es', spanish({ 'tools/find-replace.json': { escapes: text } }));
    expect(escapes('Leer <code>\\n</code> y <code>\\t</code> como salto de línea y tabulación')).toEqual([]);
    expect(escapes('Leer <code>\n</code> y <code>\\t</code> como salto de línea y tabulación')).toHaveLength(1);
  });

  test('a tool is called the same everywhere', async () => {
    const en = await english();
    const names = { 'tools/registry.json': { tools: { 'unlock-pdf': { name: 'Desbloquear PDF' } } } };
    const locked = (text: string) => check(en, 'es', spanish({ ...names, 'tools/pdf.json': { locked: text } }));
    expect(locked('Quita antes la contraseña con Desbloquear PDF.')).toEqual([]);
    for (const wrong of ['Quita antes la contraseña con Unlock PDF.', 'Quita antes la contraseña.']) {
      expect(locked(wrong)).toEqual(['es/pdf.json locked: "Unlock PDF" is called "Desbloquear PDF" in this language']);
    }
  });

  test('complete, partly done and out of date', async () => {
    const en = await english();
    const row = (t: ReturnType<typeof translation>, name: string, source = en) => report(source, t).find((r) => r.name === name)!.verdict;
    const ui = Object.fromEntries(Object.entries(en.tools['slug-generator']).map(([k, m]) => [k, m]));
    const page = englishTexts().tools['slug-generator'];
    const es = spanish({ 'tools/slug-generator.json': ui, 'tools/registry.json': { tools: { 'slug-generator': page, 'merge-pdf': { name: 'Unir PDF' } } } });
    expect(row(es, 'slug-generator')).toMatch(/^out of date/); // never stamped
    es.status = stamp(en, es, 'draft');
    expect(row(es, 'slug-generator')).toBe('draft');
    expect(row(es, 'merge-pdf')).toMatch(/^partly done \(1 of \d+\)/);
    expect(row(es, 'split-pdf')).toMatch(/^not started/);

    // Reviewing one part, then checking everything, keeps the review.
    es.status = stamp(en, es, 'reviewed', ['registry:tools.slug-generator']);
    es.status = stamp(en, es, 'checked');
    expect(es.status.tools.registry['tools.slug-generator.name']).toMatch(/^reviewed:/);
    expect(row(es, 'slug-generator')).toBe('checked');

    // The English changes: only that message is out of date, and stamping it starts over.
    const changed = structuredClone(en);
    changed.tools.registry['tools.slug-generator.name'] = 'Slug Maker';
    expect(row(es, 'slug-generator', changed)).toMatch(/^out of date \(1 of/);
    es.status = stamp(changed, es, 'draft');
    expect(es.status.tools.registry['tools.slug-generator.name']).toMatch(/^draft:/);
  });

  test('plain text is found wherever a person would read it, and nowhere else', async () => {
    const { plainText } = await import('../packages/tools/scripts/check-text.mjs');
    const found = (code: string) => plainText('x.tsx', code).map((p: { text: string }) => p.text);
    for (const code of ['<p>Drop a file</p>', '<p>{busy ? `Reading ${n}` : t("a")}</p>', '<input placeholder="Find" />', '<b aria-label={on ? "Hide" : t("a")} />', "x = [{ value: 'a', label: 'Width' }]", "throw new Error('Too big')", "setError('Too big')", '<p>{n} files</p>']) {
      expect(found(code), code).toHaveLength(1);
    }
    for (const code of ['<p>{t("drop")}</p>', '<p className="muted small">{n} × {m}</p>', "x = [{ value: 'png', label: 'PNG' }]", '<p>→ {a}</p>', "throw new Error('raw'); // text-ok: caught below", "const s = 'Hello world'", '<option value="jpg">JPEG</option>']) {
      expect(found(code), code).toEqual([]);
    }
  });

  test('flat names', () => {
    expect(flat({ tools: { a: { name: 'A', howTo: ['1'] } }, faq: { p: { q: 'q', a: 'a' } } })).toEqual({ 'tools.a.name': 'A', 'tools.a.howTo': ['1'], 'faq.p': { q: 'q', a: 'a' } });
  });
});
