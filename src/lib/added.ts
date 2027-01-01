// When each tool was added, from git history (TOOL-155): the first commit that created its code,
// packages/tools/src/tools/impl/<slug>.tsx (src/tools/impl/<slug>.tsx before the library moved here).
// Feeds the "New" badge and the launch entry on /whats-new/. Read once per build.
// Without git history (a shallow clone) no tool has a date, so none is marked new.
import { execFileSync } from 'node:child_process';
import { tools, type ToolMeta } from '@pshetye/tools/registry';

/** The site went live (README "TinyBench.Tools is live", fc4797a). Tools from before it are the launch set. */
export const LAUNCHED = '2026-12-07T20:51:11Z';
/** A tool added after launch is "New" for this many days. */
export const NEW_DAYS = 30;
/** And only the latest few are: a badge on every third tool says nothing. */
export const NEW_MAX = 8;

function readAdded(): Map<string, Date> {
  const map = new Map<string, Date>();
  let out = '';
  try {
    out = execFileSync('git', ['log', '--diff-filter=A', '--format=@%cI', '--name-only', '--', 'packages/tools/src/tools/impl', 'src/tools/impl'], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  } catch {
    return map;
  }
  let when: Date | undefined;
  for (const line of out.split('\n')) {
    if (line.startsWith('@')) when = new Date(line.slice(1));
    else {
      const m = /impl\/([a-z0-9-]+)\.tsx$/.exec(line.trim());
      // git log runs newest first: the last date seen for a slug is its first add.
      if (m && when) map.set(m[1], when);
    }
  }
  return map;
}

export const addedAt: Map<string, Date> = readAdded();

/** Pure rule, tested on its own: added after launch and within NEW_DAYS of `now`. */
export function isNew(added: Date | undefined, now: Date, launched = new Date(LAUNCHED), days = NEW_DAYS): boolean {
  if (!added || added <= launched) return false;
  return now.getTime() - added.getTime() < days * 24 * 3600 * 1000;
}

/** The newest NEW_MAX of `slugs` that are new at `now`. */
export function latest(added: Map<string, Date>, slugs: string[], now: Date): string[] {
  return slugs.filter((s) => isNew(added.get(s), now)).sort((a, b) => added.get(b)!.getTime() - added.get(a)!.getTime()).slice(0, NEW_MAX);
}

/** Tools that were on the site at launch. */
export const launchTools: ToolMeta[] = tools.filter((t) => {
  const d = addedAt.get(t.slug);
  return d !== undefined && d <= new Date(LAUNCHED);
});

/** Slugs to mark "New" in this build. The site rebuilds daily, so badges expire on time. */
export const newSlugs: string[] = latest(addedAt, tools.map((t) => t.slug), new Date());
