// The languages TinyBench knows about (docs/i18n.md). Plain JS, so build scripts can read it.
// `live: true` puts a language on the live site: its pages, the picker, the sitemap and search
// engines. Don't set it before the language is translated and checked (#69, #71).

/** @type {import('./languages').Language[]} */
export const LANGUAGES = [
  { code: 'en', name: 'English', live: true },
  { code: 'es', name: 'Español', live: true },
  { code: 'pt-BR', name: 'Português (Brasil)', live: true },
  { code: 'fr', name: 'Français', live: true },
  { code: 'de', name: 'Deutsch', live: true },
  { code: 'hi', name: 'हिन्दी', live: true },
  { code: 'mr', name: 'मराठी', live: true },
  { code: 'zh-Hans', name: '简体中文', live: true },
  { code: 'ko', name: '한국어', live: true },
];

/** @param {string} code '' for English, '/es' for Spanish. */
export const prefixOf = (code) => (code === 'en' ? '' : `/${code.toLowerCase()}`);
