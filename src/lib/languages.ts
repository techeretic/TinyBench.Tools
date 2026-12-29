// The site's languages, at build time (docs/i18n.md, #62). For Astro files only: this holds every
// translation, and a browser must get only its own page's (#tb-page in Base.astro).
//
// A language is built when it is `live` in the library's languages.js, or named in PUBLIC_TB_LANGS
// (es,fr) while working on it. PUBLIC_TB_TEST_LANG=1 adds the test language (npm run build:langs).
import { configureTools, toolsConfig } from '@pshetye/tools/config';
import { addMessages, type Catalog } from '@pshetye/tools/i18n';
import { LANGUAGES, prefixOf } from '@pshetye/tools/i18n/languages.js';
import { TEST_LANGUAGE, disguise } from '@pshetye/tools/i18n/test-language';
import { liveCategories, tools } from '@pshetye/tools/registry';
import { liveFlows } from '@pshetye/tools/flows';
import { englishTexts, isComplete, localize, type Localized, type RegistryTexts } from '@pshetye/tools/i18n/registry';
import { hasPage, setNames, setPages, type Names, type PageData, type Pages } from '../../design-system/components/page';
import { categoryPath, toolPath } from '../../design-system/components/links';

const english = byId(import.meta.glob<Catalog>('../i18n/en/*.ts', { eager: true, import: 'default' }));
const translated = import.meta.glob<Catalog>(['../i18n/*/*.json', '!**/status.json'], { eager: true, import: 'default' });
const statuses = import.meta.glob<Record<string, Record<string, string>>>(['../i18n/*/status.json', '../../packages/tools/src/i18n/*/status.json'], { eager: true, import: 'default' });
const toolFiles = Object.keys(import.meta.glob('../../packages/tools/src/i18n/*/*.json'));
/** Library text that the site shows outside a tool: file sizes and model names in Settings, and the flows'
 *  ready-made names on the Flows page. No site file has these names. */
const shared = byId(import.meta.glob<Catalog>('../../packages/tools/src/i18n/en/{ui,model-names,image-flows,pdf-flows,make-your-own}.ts', { eager: true, import: 'default' }));
const sharedTranslated = import.meta.glob<Catalog>('../../packages/tools/src/i18n/*/{ui,model-names,image-flows,pdf-flows,make-your-own}.json', { eager: true, import: 'default' });
const registries = import.meta.glob<RegistryTexts>('../../packages/tools/src/i18n/*/registry.json', { eager: true, import: 'default' });

function byId(files: Record<string, Catalog>): Record<string, Catalog> {
  return Object.fromEntries(Object.entries(files).map(([f, texts]) => [f.replace(/^.*\/|\.\w+$/g, ''), texts]));
}

const asked = (import.meta.env.PUBLIC_TB_LANGS ?? '').toLowerCase().split(',');
export const languages = LANGUAGES.filter((l) => l.live || asked.includes(l.code.toLowerCase()));
if (import.meta.env.PUBLIC_TB_TEST_LANG === '1') languages.push({ code: TEST_LANGUAGE, name: 'Tést', live: false });
export const translations = languages.filter((l) => l.code !== 'en');

// ---------- Which pages each language has ----------

/** Pages with one message file each. Credits and What's new stay in English. */
const FILES: Record<string, string> = { '/': 'home', '/flows/': 'flows', '/settings/': 'settings', '/privacy/': 'privacy', '/about/': 'about', '/self-host/': 'self-host' };
const flowPath = (slug: string) => `/flows/${slug}/`;
/** Every page that can be translated, by its English path. */
export const englishPages = [
  ...Object.keys(FILES),
  ...liveCategories.map((c) => categoryPath(c.id)),
  ...tools.map((t) => toolPath(t.slug)),
  ...liveFlows.map((f) => flowPath(f.slug)),
];

const texts = new Map<string, Record<string, Catalog>>();
const pagesOf = new Map<string, Pages>();
const namesOf = new Map<string, Names>();
const localized = new Map<string, Localized>([['en', localize({})]]);

/** The tool the test language leaves in English, to test pages that aren't translated yet. */
export const UNTRANSLATED = 'video-to-gif';
const testRegistry = () => {
  const texts = disguiseAll(englishTexts()) as RegistryTexts;
  delete texts.tools![UNTRANSLATED];
  return texts;
};

/** All text in the test language; a name of a shared question isn't text. */
const disguiseAll = (x: unknown, key = ''): unknown =>
  typeof x === 'string' ? disguise(x)
    : Array.isArray(x) ? x.map((v) => (key === 'faq' && typeof v === 'string' ? v : disguiseAll(v)))
      : Object.fromEntries(Object.entries(x as object).map(([k, v]) => [k, disguiseAll(v, k)]));
for (const { code } of translations) {
  const own = code === TEST_LANGUAGE
    ? Object.fromEntries(Object.entries({ ...english, ...shared }).map(([id, c]) => [id, Object.fromEntries(Object.entries(c).map(([k, m]) => [k, disguise(m)]))]))
    : byId(Object.fromEntries(Object.entries({ ...sharedTranslated, ...translated }).filter(([f]) => f.includes(`/${code}/`))));
  texts.set(code, own);
  for (const [id, c] of Object.entries(own)) addMessages(code, id, c);

  const registryTexts = code === TEST_LANGUAGE ? testRegistry()
    : Object.entries(registries).find(([f]) => f.includes(`/i18n/${code}/`))?.[1] ?? {};
  localized.set(code, localize(registryTexts));
  const names: Names = {
    tools: Object.fromEntries(Object.entries(registryTexts.tools ?? {}).flatMap(([slug, t]) => (t.name ? [[slug, t.name]] : []))),
    categories: Object.fromEntries(Object.entries(registryTexts.categories ?? {}).flatMap(([id, c]) => (c.name ? [[id, c.name]] : []))),
    flows: Object.fromEntries(Object.entries(registryTexts.flows ?? {}).map(([slug, { name, steps }]) => [slug, { name, steps }])),
  };
  setNames(code, names);
  namesOf.set(code, names);

  // A tool or flow needs its page text, the frame around it, and its own interface in the language.
  const ready = (slug: string) => isComplete(registryTexts, slug) && (code === TEST_LANGUAGE || toolFiles.some((f) => f.endsWith(`/i18n/${code}/${slug}.json`)));
  const pages: Pages = !own.shell ? [] : Object.keys(FILES).filter((p) => own[FILES[p]]);
  if (pages.length && own.category) pages.push(...liveCategories.filter((c) => registryTexts.categories?.[c.id]).map((c) => categoryPath(c.id)));
  if (pages.length && own.tool) {
    pages.push(...(tools.every((t) => ready(t.slug)) ? ['/tools/*'] : tools.filter((t) => ready(t.slug)).map((t) => toolPath(t.slug))));
    pages.push(...liveFlows.filter((f) => ready(f.slug)).map((f) => flowPath(f.slug)));
  }
  setPages(code, pages);
  pagesOf.set(code, pages);
}

/** getStaticPaths entries for one page: one per language that has it. English has no prefix. */
export const versions = <P extends Record<string, string> = Record<never, string>>(path: string, params?: P) =>
  languages.filter((l) => hasPage(l.code, path)).map((l) => ({ params: { ...params, lang: prefixOf(l.code).slice(1) || undefined } as P & { lang: string | undefined } }));

// ---------- The page being built ----------

/** Has a person read this page in its language? Its own text and, for a tool, the tool's. English is. */
export function reviewed(pathname: string): boolean {
  const { code, path } = split(pathname);
  if (code === 'en') return true;
  const status = Object.assign({}, ...Object.entries(statuses).filter(([f]) => f.includes(`/i18n/${code}/`)).map(([, s]) => s)) as Record<string, Record<string, string>>;
  const [, kind, id] = path.split('/');
  const states = (file: string, start = '') => Object.entries(status[file] ?? {}).filter(([k]) => k.startsWith(start)).map(([, v]) => v);
  const own = kind === 'tools' || (kind === 'flows' && id) ? [...states('registry', `${kind}.${id}.`), ...states(id)]
    : kind === 'category' ? states('registry', `categories.${id}.`) : states(FILES[path] ?? 'shell');
  return own.length > 0 && own.every((s) => s.startsWith('reviewed:'));
}

/** The language of an address, and the same page's English path. */
export function split(pathname: string): { code: string; path: string } {
  const l = translations.find((x) => pathname.startsWith(`${prefixOf(x.code)}/`));
  return l ? { code: l.code, path: pathname.slice(prefixOf(l.code).length) } : { code: 'en', path: pathname };
}

/** The same page in each language. Where a language doesn't have it, its home page. */
export interface Version { code: string; name: string; href: string; same: boolean }
export const versionsOf = (path: string): Version[] => languages.length < 2 ? [] : languages
  .filter((l) => hasPage(l.code, '/'))
  .map((l) => ({ code: l.code, name: l.name, same: hasPage(l.code, path), href: prefixOf(l.code) + (hasPage(l.code, path) ? path : '/') }));

/** The registry in the language of the page being built. */
export const registry = (): Localized => localized.get(toolsConfig().language)!;

/** Runs `say` with the text of another language. */
export function inLanguage<T>(code: string, say: () => T): T {
  const { language } = toolsConfig();
  configureTools({ language: code });
  try { return say(); } finally { configureTools({ language }); }
}

/** #tb-page: the messages named in `ids`, for the page's scripts. Nothing on English pages. */
export function pageData(code: string, ids: string[]): string | undefined {
  if (code === 'en') return undefined;
  const own = texts.get(code) ?? {};
  const data: PageData = { language: code, pages: pagesOf.get(code) ?? [], names: namesOf.get(code)!, messages: Object.fromEntries(ids.filter((id) => own[id]).map((id) => [id, own[id]])) };
  return JSON.stringify(data).replaceAll('<', '\\u003c');
}
