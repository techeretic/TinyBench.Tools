// The source repository (TOOL-161). The "Star" button, the footer's source link and the request
// links appear when PUBLIC_TB_REPO_PUBLIC=1: the deploy and the container image set it since the
// repo went public on 2026-12-09 (TOOL-147).
import { APP } from './build';

export const REPO = 'techeretic/TinyBench.Tools';
export const REPO_URL = `https://github.com/${REPO}`;
export const REPO_PUBLIC = import.meta.env.PUBLIC_TB_REPO_PUBLIC === '1';
/** The star button: public repo, and not inside the macOS app. */
export const SHOW_STAR = REPO_PUBLIC && !APP;
/** Tool requests go to the repo's Discussions, category "Ideas", where requests can be upvoted (TOOL-149). Same rule as the star. */
export const REQUEST_URL = `${REPO_URL}/discussions/new?category=ideas`;
export const SHOW_REQUEST = REPO_PUBLIC && !APP;
/** Said wherever the request link appears: it opens another site and needs an account there. */
export const REQUEST_NOTE = 'Opens GitHub, where you need a free account. Nothing is sent from this site.';

let stars: Promise<number | null> | undefined;
/**
 * The star count, read once per build from the code host's API (CI passes GITHUB_TOKEN so the
 * shared runner IPs don't hit the anonymous rate limit). Null when it can't be read: the button
 * then shows no count. Visitors' browsers never call the API: the number is baked into the page.
 */
export function starCount(): Promise<number | null> {
  if (!SHOW_STAR) return Promise.resolve(null);
  return (stars ??= (async () => {
    try {
      const token = process.env.GITHUB_TOKEN;
      const res = await fetch(`https://api.github.com/repos/${REPO}`, {
        headers: { accept: 'application/vnd.github+json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
        signal: AbortSignal.timeout(10_000),
      });
      if (!res.ok) return null;
      const n = (await res.json()).stargazers_count;
      return typeof n === 'number' ? n : null;
    } catch {
      return null;
    }
  })());
}

/** 1234 → "1.2k", 15800 → "16k". */
export function formatStars(n: number): string {
  if (n < 1000) return String(n);
  const k = n / 1000;
  return `${k < 10 ? (Math.floor(k * 10) / 10).toString() : Math.round(k)}k`;
}
