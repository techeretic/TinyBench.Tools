/**
 * Favorites, recently used tools and preferences, kept in this browser only (localStorage).
 * Every key TinyBench writes starts with "tb-"; the library's tools keep their own data
 * under "pa:" keys. Changes fire a "tb:storage" event so open components can refresh.
 */
import { t } from './text';

const FAV = 'tb-favorites';
const RECENT = 'tb-recent';
const REMEMBER = 'tb-remember-recent'; // 'off' turns history off
export const SCHEME = 'tb-scheme';
export const LANGUAGE = 'tb-lang'; // the language picked or kept: LanguagePicker.astro, LanguageOffer.astro
export const CHECKED = 'tb-copy-checked'; // '1' once "Check your copy" is closed: home/CheckCopy.tsx
const MAX_RECENT = 8;
const CORE = new Set([FAV, RECENT, REMEMBER, SCHEME, LANGUAGE, CHECKED]);

const get = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } };
const set = (k: string, v: string | null) => {
  try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch { /* storage blocked or full */ }
  window.dispatchEvent(new Event('tb:storage'));
};
function list(k: string): string[] {
  try { const v = JSON.parse(get(k) || '[]'); return Array.isArray(v) ? v.filter((x) => typeof x === 'string') : []; } catch { return []; }
}

export const getFavorites = () => list(FAV);
export const isFavorite = (slug: string) => list(FAV).includes(slug);
export function toggleFavorite(slug: string): boolean {
  const favs = list(FAV);
  const on = !favs.includes(slug);
  set(FAV, JSON.stringify(on ? [slug, ...favs] : favs.filter((s) => s !== slug)));
  return on;
}
export const clearFavorites = () => set(FAV, null);

export const rememberRecent = () => get(REMEMBER) !== 'off';
export function setRememberRecent(on: boolean) {
  set(REMEMBER, on ? null : 'off');
  if (!on) set(RECENT, null);
}
export const getRecent = () => list(RECENT);
export function pushRecent(slug: string) {
  if (!rememberRecent()) return;
  set(RECENT, JSON.stringify([slug, ...list(RECENT).filter((s) => s !== slug)].slice(0, MAX_RECENT)));
}
export const clearRecent = () => set(RECENT, null);

/** Subscribe to changes from this tab and others. Returns the unsubscribe function. */
export function onPersonalChange(fn: () => void) {
  const onStorage = (e: StorageEvent) => { if (!e.key || ours(e.key)) fn(); };
  window.addEventListener('tb:storage', fn);
  window.addEventListener('storage', onStorage);
  return () => { window.removeEventListener('tb:storage', fn); window.removeEventListener('storage', onStorage); };
}

/* ---------- All local data ---------- */
const ours = (k: string) => /^(tb[-:]|pa:)/.test(k);
export const siteKeys = () => { try { return Object.keys(localStorage).filter(ours).sort(); } catch { return []; } };
/** Data the tools saved: drafts, history, saved details. */
export const toolKeys = () => siteKeys().filter((k) => !CORE.has(k));
/** Approximate bytes (localStorage keeps UTF-16). */
export const bytesOf = (keys: string[]) => keys.reduce((n, k) => n + (k.length + (get(k)?.length ?? 0)) * 2, 0);
export function removeKeys(keys: string[]) { keys.forEach((k) => { try { localStorage.removeItem(k); } catch { /* ignore */ } }); window.dispatchEvent(new Event('tb:storage')); }

export interface Backup { app: 'TinyBench.Tools'; version: 1; exported: string; data: Record<string, string> }
export function exportData(): Backup {
  return { app: 'TinyBench.Tools', version: 1, exported: new Date().toISOString(), data: Object.fromEntries(siteKeys().map((k) => [k, get(k)!])) };
}
/** Restores a backup made by exportData. Returns how many entries were written. */
export function importData(json: unknown): number {
  const b = json as Partial<Backup> | null;
  if (b?.app !== 'TinyBench.Tools' || !b.data || typeof b.data !== 'object') throw new Error(t('backupWrong'));
  const entries = Object.entries(b.data).filter(([k, v]) => ours(k) && typeof v === 'string' && v.length < 2_000_000);
  for (const [k, v] of entries) { try { localStorage.setItem(k, v as string); } catch { throw new Error(t('backupFull')); } }
  window.dispatchEvent(new Event('tb:storage'));
  return entries.length;
}
