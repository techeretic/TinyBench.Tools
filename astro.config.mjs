import { defineConfig } from 'astro/config';
import react from '@astrojs/react';
import sitemap from '@astrojs/sitemap';
import { lastmodMap } from './scripts/lastmod.mjs';
import { thirdParty, thirdPartyCollector } from './scripts/third-party.mjs';

const SITE = 'https://tinybench.tools';
const lastmod = lastmodMap(SITE);

export default defineConfig({
  site: SITE,
  trailingSlash: 'always',
  integrations: [react(), thirdParty(), sitemap({
      filter: (page) => !page.includes('/og/') && !page.endsWith('.xml'),
      // Last-changed dates from git (TOOL-150).
      serialize(item) {
        const d = lastmod.get(item.url);
        return d ? { ...item, lastmod: d.toISOString() } : item;
      },
    })],
  // @pshetye/tools ships TypeScript source: Vite compiles it like our own code,
  // so its workers, ?url assets and per-tool chunks keep working.
  vite: {
    optimizeDeps: { exclude: ['@pshetye/tools'] },
    ssr: { noExternal: ['@pshetye/tools'] },
    worker: { format: 'es', plugins: () => [thirdPartyCollector()] },
    // Records the npm packages that reach the browser, for /credits/ (TOOL-160).
    plugins: [thirdPartyCollector()],
  },
});
