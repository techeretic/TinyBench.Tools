import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { resolve } from 'node:path';

// Dev/test harness: every tool at /tools/<slug>/, with the same markup a site page gives it
// (.tool-root around the tool, .tool-loading while its chunk loads).
export default defineConfig({
  root: resolve(import.meta.dirname),
  plugins: [react()],
  appType: 'spa',
  build: { outDir: 'dist', emptyOutDir: true, target: 'es2022' },
  worker: { format: 'es' },
  preview: { port: 4322, strictPort: true },
  server: { port: 4322, strictPort: true },
});
