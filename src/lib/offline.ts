// Each tool's offline tier (#21), from the registry's `network` and `offline` marks.
// scripts/offline-tiers.mjs keeps `offline` in step with the code's import graph.
import { tools, type ToolMeta } from '@pshetye/tools/registry';

/** ready: works offline once the site is saved. partly: the same, except one feature needs a
 * one-time download. download: the tool's main job needs a one-time download first. online: it
 * sends requests to an address you enter. */
export type Tier = 'ready' | 'partly' | 'download' | 'online';

export function tier(t: ToolMeta): Tier {
  if (t.network) return 'online';
  if (!t.offline) return 'ready';
  return t.offline.for ? 'partly' : 'download';
}

/** One sentence for the tool page. */
export function offlineText(t: ToolMeta): string {
  switch (tier(t)) {
    case 'online': return 'Needs a connection to reach the address you enter. A server on your own machine works with no internet.';
    case 'download': return `Works offline after a one-time download of ${t.offline!.needs}.`;
    case 'partly': return `Works offline. ${t.offline!.for} needs a one-time download of ${t.offline!.needs}.`;
    default: return 'Works offline. The site saves itself for offline use on your first visit.';
  }
}

/** Shown as a mark in tool lists; tools that are simply ready get none. */
export const MARK: Partial<Record<Tier, string>> = {
  download: 'Needs a one-time download to work offline',
  online: 'Needs a connection',
};

export const counts = {
  total: tools.length,
  /** Ready from the first visit (tools with one optional download count here too). */
  ready: tools.filter((t) => ['ready', 'partly'].includes(tier(t))).length,
  download: tools.filter((t) => tier(t) === 'download').length,
  online: tools.filter((t) => tier(t) === 'online').length,
};
