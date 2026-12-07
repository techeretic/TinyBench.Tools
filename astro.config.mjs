import { defineConfig } from 'astro/config';
import react from '@astrojs/react';
import sitemap from '@astrojs/sitemap';

export default defineConfig({
  site: 'https://tinybench.tools',
  trailingSlash: 'always',
  integrations: [react(), sitemap({ filter: (page) => !page.includes('/og/') })],
  // @pshetye/tools ships TypeScript source: Vite compiles it like our own code,
  // so its workers, ?url assets and per-tool chunks keep working.
  vite: {
    optimizeDeps: { exclude: ['@pshetye/tools'] },
    ssr: { noExternal: ['@pshetye/tools'] },
    worker: { format: 'es' },
  },
});
