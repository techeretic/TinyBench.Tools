/** Light/dark: saved choice, else the system setting. Sets data-scheme on <html>. */
export type Scheme = 'light' | 'dark';
const KEY = 'tb-scheme';
export function initialScheme(): Scheme {
  const saved = localStorage.getItem(KEY);
  if (saved === 'light' || saved === 'dark') return saved;
  return matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}
export function applyScheme(s: Scheme, save = false) {
  document.documentElement.dataset.scheme = s;
  if (save) localStorage.setItem(KEY, s);
}
