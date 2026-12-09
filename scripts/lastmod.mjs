// Sitemap last-changed dates from git history (TOOL-150), so search engines come back after a change.
// Tool page: last commit to the tool's code (packages/tools/src/tools/impl/<slug>.tsx; before the
// library moved here it lived at src/tools/impl/<slug>.tsx). Category page: its newest tool.
// Home: the newest of everything. Other pages: their source file.
// Without git history (a shallow clone) entries simply get no date.
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { tools, liveCategories } from '@pshetye/tools/registry';

const last = (...paths) => {
  try {
    const out = execFileSync('git', ['log', '-1', '--no-merges', '--format=%cI', '--', ...paths], { encoding: 'utf8' }).trim();
    if (out) return new Date(out);
    // Not committed yet (a new tool in progress): it changed just now.
    const existing = paths.filter((f) => existsSync(f));
    const tracked = existing.length && execFileSync('git', ['ls-files', '--', ...existing], { encoding: 'utf8' }).trim();
    return existing.length && !tracked ? new Date() : undefined;
  } catch {
    return undefined;
  }
};
const newest = (dates) => dates.filter(Boolean).sort((a, b) => b - a)[0];

export function lastmodMap(site) {
  const map = new Map();
  const toolDate = new Map(tools.map((t) => [t.slug, last(`packages/tools/src/tools/impl/${t.slug}.tsx`, `src/tools/impl/${t.slug}.tsx`)]));
  for (const t of tools) map.set(`${site}/tools/${t.slug}/`, toolDate.get(t.slug));
  for (const c of liveCategories) map.set(`${site}/category/${c.id}/`, newest(tools.filter((t) => t.category === c.id).map((t) => toolDate.get(t.slug))));
  map.set(`${site}/`, newest([...toolDate.values(), last('src/pages/index.astro', 'src/components', 'design-system')]));
  for (const page of ['privacy', 'settings', 'about', 'self-host']) map.set(`${site}/${page}/`, last(`src/pages/${page}.astro`));
  // Credits: the page, and the dependency list and model catalog it is generated from.
  map.set(`${site}/credits/`, last('src/pages/credits.astro', 'package-lock.json', 'packages/tools/src/lib/ai-catalog.js'));
  map.set(`${site}/whats-new/`, last('src/pages/whats-new.astro', 'src/data/whats-new.ts'));
  return map;
}
