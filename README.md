# TinyBench.Tools

**Tiny tools for everyday work.** 74 browser tools for PDFs, images, code, text and more. Every tool runs on your device: no uploads, no accounts, works offline.

This repo is the **tinybench.tools** website. The tools themselves come from the [`@pshetye/tools`](https://github.com/techeretic/tools) library. This site adds the TinyBench design, pages, search and offline support.

## Design

Direction: **Swiss Blocks**, with the **command palette search** from the Command direction.
- Bold Space Grotesk headlines, a strict 12-column grid, and solid color blocks per category.
- A side panel for browsing, plus a keyboard command palette (⌘K, `/`) for jumping straight to a tool.

Design canvas and decisions are tracked in Jira (space TOOL, epic TOOL-75).

## Layout

| Path | What |
|---|---|
| `src/` | The Astro site: pages, layout, tool host, file drop, social card template |
| `design-system/` | Tokens, component styles and React shell pieces (side panel, search palette, category blocks, tool band), plus a preview app |
| `public/` | Icons, manifest, `CNAME`. `tools-assets` copies the PDF engine and fonts into `public/vendor/` (gitignored) |
| `scripts/` | Post-build: social cards (`og-cards.mjs`) and the offline service worker (`build-sw.mjs`); `make-icons.mjs` renders the PNG icons |
| `tests/` | Browser tests against the production build |

## Develop

Needs Node 22.

```sh
npm ci
npm run dev                  # site at localhost:4321
npm run build && npm test    # production build, then the browser tests (port 4331)
npm run dev:ds               # design-system preview at localhost:4330
npm run icons                # after changing the mark in scripts/make-icons.mjs
```

A push to `main` runs the type check, the build and every test, then deploys to GitHub Pages at [tinybench.tools](https://tinybench.tools).

## Updating the tools

The tools come from npm. After a new `@pshetye/tools` release: `npm i @pshetye/tools@^X.Y.Z`, then build and test.
