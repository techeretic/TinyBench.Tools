# TinyBench.Tools

**Tiny tools for everyday work.** 104 browser tools for PDFs, images, code, text and more. Every tool runs on your device: no uploads, no accounts, works offline.

This repo is the **tinybench.tools** website. The tools themselves live in this repo too, as the `@pshetye/tools` workspace package in `packages/tools`. The site adds the TinyBench design, pages, search and offline support.

## Design

Direction: **Swiss Blocks**, with the **command palette search** from the Command direction.
- Bold Space Grotesk headlines, a strict 12-column grid, and solid color blocks per category.
- A side panel for browsing, plus a keyboard command palette (⌘K, `/`) for jumping straight to a tool.

Ticket numbers such as TOOL-75 in commits and code comments point to the maintainer's private tracker; the commit messages and comments next to them say what changed and why.

## Layout

| Path | What |
|---|---|
| `src/` | The Astro site: pages, layout, tool host, file drop, social card template |
| `packages/tools/` | The tools library: every tool, its registry entry (SEO text), tests and playground. See its README |
| `design-system/` | Tokens, component styles and React shell pieces (side panel, search palette, category blocks, tool band), plus a preview app |
| `public/` | Icons, manifest, `CNAME`. `tools-assets` copies the PDF engine and fonts into `public/vendor/` (gitignored) |
| `scripts/` | Post-build: social cards (`og-cards.mjs`) and the offline service worker (`build-sw.mjs`); `make-icons.mjs` renders the PNG icons |
| `tests/` | Browser tests against the production build |

The Mac app, which ships this site inside a native window, lives in its own repo, TinyBench.macOS.

## Develop

Needs Node 22.

```sh
npm ci
npm run dev                  # site at localhost:4321
npm run build && npm test    # production build, then the browser tests in Chromium (port 4331)
npm run test:browsers        # the top 10 tools in Firefox, WebKit, iPhone and Android (nightly in CI)
npm run dev:ds               # design-system preview at localhost:4330
npm run icons                # after changing the mark in scripts/make-icons.mjs
```

A push to `main` runs the type check, the build and every test, then deploys to GitHub Pages at [tinybench.tools](https://tinybench.tools).

## Self-host

The Docker image serves the same site from your own machine, with no visit counter, and it makes no requests to other sites on its own. It's about 33 MB, for amd64 and arm64.

```sh
docker run -d -p 8080:80 --name tinybench ghcr.io/techeretic/tinybench
```

Then open http://localhost:8080. Or use [`docker-compose.yml`](docker-compose.yml): `docker compose up -d`. To build the image yourself: `docker build -t tinybench .`

- **Offline:** browsers only run the offline service worker on `localhost` or over HTTPS. To use TinyBench offline from other devices, put it behind your HTTPS reverse proxy (Caddy, Traefik, nginx); any domain or port works.
- **Server:** [static-web-server](https://static-web-server.net) with the settings in `docker/sws.toml`: correct types for `.wasm` and workers, long caching for hashed files, `no-cache` for everything else. No tool needs cross-origin isolation headers.
- **Updates:** images are published for each release tag (`v*`) as `X.Y.Z`, `X.Y` and `latest`. Pull and restart to update.
- The image is private until the repository is public; until then, `docker login ghcr.io` first.

CI (`.github/workflows/docker.yml`) builds the image, starts it and runs the browser tests against it before publishing.

## Changing the tools

Edit `packages/tools` and push to `main`; there is nothing to publish. The deploy runs the library's checks and tests alongside the site's:

```sh
npm run typecheck:tools && npm run check:ds && npm run build:tools && npm run test:tools
npm run dev:tools            # tools playground at localhost:4322
```

## License

[Functional Source License 1.1, Apache 2.0 future](LICENSE.md) (FSL-1.1-ALv2): source available. You can read, run, change and share the code for anything except a competing commercial product or service, and each version becomes Apache-2.0 two years after its release. See [NOTICE](NOTICE). Third-party libraries, fonts and AI models keep their own licences (listed on the site's Credits page). The licence gives no rights to the TinyBench name or logo.
