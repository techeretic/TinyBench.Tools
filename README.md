# @pshetye/tools

74 privacy-first browser tools as React components: PDF, images, media, developer, text, design, security, utilities and AI. Every tool runs on the user's device. Files are never uploaded, and the only tools that use the network are the ones whose job is to send a request the user writes (API Tester, MCP Server Tester, AI Chat).

This package powers [prathamesh.tools](https://prathamesh.tools) and TinyBench.Tools.

## Requirements

The package ships **TypeScript source**, not a bundle, so the tools keep their Vite features: worker imports, `?url` assets and one lazy chunk per tool. You need:

- **Vite** (Astro works too) and **React 19**
- Node 22+

## Install

```sh
npm install @pshetye/tools
```

Vite config (in Astro, put this under `vite:`):

```ts
export default defineConfig({
  optimizeDeps: { exclude: ['@pshetye/tools'] },
  ssr: { noExternal: ['@pshetye/tools'] },
  worker: { format: 'es' },
});
```

Runtime files (pdf.js data, the qpdf WASM engine and Noto font chunks for non-Latin text in PDFs) are copied into your public folder by a CLI. Run it before dev and build:

```jsonc
// package.json
"scripts": {
  "predev": "tools-assets public",
  "prebuild": "tools-assets public"
}
```

Add `public/vendor/` and `public/qpdf-worker.js` to `.gitignore`.

## Use

```tsx
import '@pshetye/tools/styles/index.css';
import { configureTools, Tool, tools, categories } from '@pshetye/tools';

configureTools({
  siteName: 'TinyBench',
  origin: 'https://tinybench.tools',
  assetBase: '/',                            // where tools-assets output is served
  href: (t) => ('tool' in t ? `/tools/${t.tool}/` : `/${t.page}/`),
});

<Tool slug="merge-pdf" />                    // loads only that tool's code
```

Render tools on the client only (in Astro, `client:only="react"`).

The `tools` registry carries everything a site needs to build pages: name, icon, category, summary, description, keywords, how-to steps and FAQ.

### Entry points

| Import | What |
| --- | --- |
| `@pshetye/tools` | `configureTools`, `Tool`, `loaders`, registry (`tools`, `categories`, `toolBySlug`, `toolsIn`, …) |
| `@pshetye/tools/ds` | Design-system components (Button, Field, Panel, Dropzone, …) for site UI that should match the tools |
| `@pshetye/tools/components/<Name>` | Icon, ui, JsonView, KVTable, NetworkNote, SchemaForm, ChatMarkdown, SortableList |
| `@pshetye/tools/lib/<name>` | Tool logic (pdf, image, color, icons, …) |
| `@pshetye/tools/styles/*.css` | `index.css` = `tokens.css` + `base.css` + `components.css` + `utilities.css` |

## Theming

Every component reads design tokens (CSS custom properties) only, never fixed colors. To restyle every tool, load your own tokens after the package CSS, or instead of `tokens.css`:

```css
@import '@pshetye/tools/styles/base.css';
@import '@pshetye/tools/styles/components.css';
@import '@pshetye/tools/styles/utilities.css';
@import './my-tokens.css';   /* --color-*, --space-*, --radius-*, --font-*, … */
```

`tokens.css` defines the default themes as `[data-theme='light' | 'dark' | 'paper' | 'midnight' | 'contrast']` blocks on `<html>`.

## Development

```sh
npm install
npm run dev          # playground at http://localhost:4322: every tool at /tools/<slug>/
npm run typecheck
npm run check:ds     # design-system lint
npm run build && npm test   # Playwright against the built playground
```

Add `?theme=dark` (or any theme id) to a playground URL to check a theme.

### Adding a tool

1. Create `src/tools/impl/<slug>.tsx` with a default-exported React component. Use DS components from `src/components/ds`; no fixed-value inline styles (`check:ds` fails on them).
2. Add its entry to `src/tools/registry.ts`.
3. Add a Playwright test in `tests/`.
4. Release (below), then bump the version in the sites.

### Releasing

Bump `version` in package.json, commit, then push a matching tag:

```sh
npm version minor          # or patch/major: commits and tags vX.Y.Z
git push --follow-tags
```

`.github/workflows/release.yml` tests and publishes the tag to npm through trusted publishing.
