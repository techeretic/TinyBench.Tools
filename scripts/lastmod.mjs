// Sitemap last-changed dates from git history (TOOL-150), so search engines come back after a change.
// Tool page: last commit to the tool's code (packages/tools/src/tools/impl/<slug>.tsx; before the
// library moved here it lived at src/tools/impl/<slug>.tsx). Category page: its newest tool.
// Home: the newest of everything. Other pages: their source file.
// A page's text is in src/i18n/en/<page>.ts. A translated page has its English page's date, or its
// translation's if that is later. A commit that only moves code around, with the same text on the
// pages, says "Lastmod: unchanged" in its message and is skipped.
// Without git history (a shallow clone) entries simply get no date.
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import { tools, liveCategories } from '@pshetye/tools/registry';
import { liveFlows } from '@pshetye/tools/flows';
import { LANGUAGES, prefixOf } from '@pshetye/tools/i18n/languages.js';

const last = (...paths) => {
  try {
    const out = execFileSync('git', ['log', '-1', '--no-merges', '--invert-grep', '--grep=^Lastmod: unchanged', '--format=%cI', '--', ...paths], { encoding: 'utf8' }).trim();
    if (out) return new Date(out);
    // Not committed yet (a new tool in progress): it changed just now.
    const existing = paths.filter((f) => existsSync(f));
    const tracked = existing.length && execFileSync('git', ['ls-files', '--', ...existing], { encoding: 'utf8' }).trim();
    return existing.length && !tracked ? new Date() : undefined;
  } catch {
    return undefined;
  }
};
// A site page: where it is, where it was before #62, and its text.
const page = (file, text = file) => [`src/pages/[...lang]/${file}.astro`, `src/pages/${file}.astro`, `src/i18n/en/${text}.ts`];
const newest = (dates) => dates.filter(Boolean).sort((a, b) => b - a)[0];

export function lastmodMap(site) {
  const map = new Map();
  const toolDate = new Map(tools.map((t) => [t.slug, last(`packages/tools/src/tools/impl/${t.slug}.tsx`, `src/tools/impl/${t.slug}.tsx`)]));
  for (const t of tools) map.set(`${site}/tools/${t.slug}/`, toolDate.get(t.slug));
  for (const c of liveCategories) map.set(`${site}/category/${c.id}/`, newest(tools.filter((t) => t.category === c.id).map((t) => toolDate.get(t.slug))));
  map.set(`${site}/`, newest([...toolDate.values(), last(...page('index', 'home'), 'src/components', 'design-system')]));
  for (const p of ['privacy', 'settings', 'about', 'self-host']) map.set(`${site}/${p}/`, last(...page(p)));
  // Credits: the page, and the dependency list and model catalog it is generated from.
  map.set(`${site}/credits/`, last('src/pages/credits.astro', 'package-lock.json', 'packages/tools/src/lib/ai-catalog.js'));
  map.set(`${site}/apps/`, last('src/pages/[...apps].astro'));
  // The phone apps' privacy policies.
  for (const f of readdirSync('src/app-privacy')) map.set(`${site}/privacy/${f.replace('.md', '')}/`, last(`src/app-privacy/${f}`));
  // Flows: a flow page is its component; the section page is its own file or its newest flow.
  const flowDate = new Map(liveFlows.map((f) => [f.slug, last(`packages/tools/src/flows/impl/${f.slug}.tsx`, 'packages/tools/src/lib/flow.ts', 'packages/tools/src/lib/flow-run.ts')]));
  for (const f of liveFlows) map.set(`${site}/flows/${f.slug}/`, flowDate.get(f.slug));
  map.set(`${site}/flows/`, newest([...flowDate.values(), last(...page('flows/index', 'flows'), 'packages/tools/src/flows/registry.js')]));
  map.set(`${site}/whats-new/`, last('src/pages/whats-new.astro', 'src/data/whats-new.ts'));

  // The same page in other languages.
  const files = { '/': 'home', '/flows/': 'flows', '/settings/': 'settings', '/privacy/': 'privacy', '/about/': 'about', '/self-host/': 'self-host' };
  for (const { code } of LANGUAGES.filter((l) => l.code !== 'en' && existsSync(`src/i18n/${l.code}`))) {
    for (const [url, date] of [...map]) {
      const path = url.slice(site.length);
      const slug = /^\/(?:tools|flows)\/([^/]+)\/$/.exec(path)?.[1];
      const file = slug ? `packages/tools/src/i18n/${code}/${slug}.json` : files[path] && `src/i18n/${code}/${files[path]}.json`;
      map.set(site + prefixOf(code) + path, newest([date, file && last(file)]));
    }
  }
  return map;
}
