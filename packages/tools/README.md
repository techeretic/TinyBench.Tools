<p align="center">
  <img src="docs/banner.svg" alt="@pshetye/tools: 107 private tools that run in your browser" width="100%">
</p>

<p align="center">
  <a href="https://tinybench.tools"><img src="https://img.shields.io/badge/try_it-tinybench.tools-4f46e5?style=flat-square" alt="Try it at tinybench.tools"></a>
  <img src="https://img.shields.io/badge/tools-107-db2777?style=flat-square" alt="107 tools">
  <img src="https://img.shields.io/badge/uploads-zero-047857?style=flat-square" alt="Zero uploads">
  <img src="https://img.shields.io/badge/works-offline-0e7490?style=flat-square" alt="Works offline">
  <img src="https://img.shields.io/badge/React-19-61dafb?style=flat-square" alt="React 19">
  <img src="https://img.shields.io/badge/Vite-ready-b45309?style=flat-square" alt="Vite ready">
</p>

<p align="center">
  <b>A small workbench of everyday tools: PDF, images, media, developer, text, design, security and AI.</b><br>
  Every tool is a lazy-loaded React component that does its work <i>on the user's device</i>.
</p>

---

> [!TIP]
> ### 🛠️ TinyBench.Tools is live
> Every tool in this package, with a fresh design, at **[tinybench.tools](https://tinybench.tools)**.
> Free, no account, nothing uploaded, and it works offline.
>
> Since TOOL-140 this library lives inside the TinyBench.Tools repo (`packages/tools`, an npm workspace) and is no longer published to npm. The site imports it as `@pshetye/tools`.

## ✨ Why it's different

| | |
| --- | --- |
| 🔒 **Private by design** | Files never leave the browser. There's no server to upload to. |
| ✈️ **Offline-friendly** | No CDN scripts: pdf.js, the qpdf engine and fonts ship with the package. |
| ⚡ **Lazy by default** | Each tool is its own chunk, so a page loads only the tool it shows. |
| 🎨 **Themeable** | Every component reads design tokens. Swap one CSS file and every tool follows. |
| 🧩 **Drop-in** | `<Tool slug="merge-pdf" />` plus a registry with names, icons, how-tos and FAQs for building pages. |

## 🧰 What's in the box

| | Category | Tools |
| --- | --- | --- |
| 📄 | **PDF** (16) | Merge · Split · Organize Pages · Compress · Images to PDF · PDF to Images · Rotate · Page Numbers · Watermark · Sign & Fill · Redact · Protect · Unlock · PDF to Text · Make PDF Searchable · Metadata Editor |
| 💻 | **Developer** (23) | JSON Formatter · JSON Query · Base64 · URL Encode · JWT Decoder · Regex Tester · Diff Checker · UUID Generator · CSV Viewer & Converter · API Tester · Timestamp Converter · YAML ⇄ JSON · SQL Formatter · XML Formatter & XPath · Cron Explainer · cURL Converter · HTML Entities · JSON to TypeScript · Subnet Calculator · chmod Calculator · Number Base Converter · JSON Schema Validator · Fake Data Generator |
| ✍️ | **Text** (7) | Word Counter · Case Converter · Text Cleaner · Find and Replace · Markdown Editor · Lorem Ipsum · Slug Generator |
| 🎨 | **Design** (6) | Color Converter · Contrast Checker · SVG Optimizer · Gradient Generator · Palette Generator · Box Shadow Generator |
| 🖼️ | **Images** (23) | Photo Editor · Collage Maker · Passport & ID Photo · Add Text & Watermark · Image Compare · Image Splitter · HEIC & RAW Converter · Photo Noise Remover · Screenshot Beautifier · Background Remover · Object Eraser · Portrait Blur · Blur Faces & Plates · Image to Text (OCR) · Image Upscaler · Compressor · Converter · Resizer · Fit This Upload · Crop & Rotate · Color Picker · EXIF Viewer & Remover · Favicon Generator |
| 🧮 | **Utilities** (7) | QR Code · Unit Converter · Focus Timer · Date Calculator · Time Zone Converter · Invoice Generator · Barcode Generator |
| 🛡️ | **Security** (7) | Find Personal Info · Password Generator · Certificate Decoder · SSH Key Generator · Hash Generator · Encrypt / Decrypt · TOTP / 2FA Codes |
| 🎬 | **Media** (9) | Compress Video · Trim & Cut Video · Convert Video · Extract Audio from Video · Audio Trimmer · Noise Remover · Voice Recorder · Screen Recorder · Video to GIF |
| 🤖 | **AI** (9) | Transcribe Audio & Video · Ask Your Documents · Summarize & Rewrite · Translate · Text to Speech · Alt Text Generator · Token Counter · AI Chat · MCP Server Tester |

> Only three tools touch the network, and only because sending a request you write is their job: **API Tester**, **MCP Server Tester** and **AI Chat**. Each one says so on screen.

Plus **flows** (`@pshetye/tools/flows`): ready-made chains of tools, run on many files at once. **Image Flows** and **PDF Flows** work on one kind of file; **Make your own flow** chains image, PDF and text steps and saves the result in the browser. Flows aren't counted as tools. `<Tool slug="image-flows" />` renders it, and `flows` / `liveFlows` list them for a site's own Flows section.

## 🚀 Quick start

In TinyBench.Tools it is already a workspace dependency (`"@pshetye/tools": "*"` plus `"workspaces": ["packages/*"]`), so `npm install` at the repo root links it. What a site needs:

**1. Tell Vite to compile the package.** It ships TypeScript source, so its workers, `?url` assets and per-tool chunks keep working. In Astro, put this under `vite:`.

```ts
export default defineConfig({
  optimizeDeps: { exclude: ['@pshetye/tools'] },
  ssr: { noExternal: ['@pshetye/tools'] },
  worker: { format: 'es' },
});
```

**2. Copy the runtime files** (pdf.js data, the qpdf WASM engine, Noto font chunks, the on-device AI runtime and the small AI models) into your public folder:

```jsonc
// package.json
"scripts": {
  "predev": "tools-assets public",
  "prebuild": "tools-assets public"
}
```

Add `public/vendor/`, `public/models/` and `public/qpdf-worker.js` to `.gitignore`. If your site has an offline service worker, cache `vendor/ort/` (a 28 MB engine) and `models/` on use, not at install.

**3. Render a tool:**

```tsx
import '@pshetye/tools/styles/index.css';
import { configureTools, Tool } from '@pshetye/tools';

configureTools({
  siteName: 'TinyBench',
  origin: 'https://tinybench.tools',
  assetBase: '/',                     // where tools-assets output is served
  href: (t) => ('tool' in t ? `/tools/${t.tool}/` : `/${t.page}/`),
});

export const Page = () => <Tool slug="merge-pdf" />;
```

Render tools on the client only (in Astro, `client:only="react"`). Requires **React 19**, **Vite** (or Astro) and **Node 22+**.

Render tools through `<Tool>`: besides lazy loading, it connects each tool's visible labels to their controls for screen readers, and opens files handed over from another page. To hand files to a tool (say, from a "drop any file" page), call `await handOffFiles(slug, files)` and then navigate to that tool's page: its drop area takes them, or a text tool gets the file's text. Dropped files are kept in this browser's IndexedDB for 10 minutes (`keepFiles`, then `handOffTo(slug)` for each tool chosen), so the user can try more than one tool; after that they're deleted. Call `purgeExpiredFiles()` on every page load and `clearKeptFiles()` from "erase my data" buttons. AI tools run their models on the device: the model downloads once, after the user presses Download under a visible notice, and is kept in the browser's private file storage (OPFS). Show a "Downloaded AI models" list in your settings page with `listSavedModels()` and `deleteModel(id)` (listen with `onModelsChange`), and call `clearModels()` from "erase my data" buttons. If you render from `loaders` yourself, call `observeLabels(element)` on the element that holds the tool. Every tool passes an automated WCAG 2.1 AA scan in light and dark (`tests/a11y.spec.ts`).

## 📦 Entry points

| Import | What you get |
| --- | --- |
| `@pshetye/tools` | `configureTools`, `Tool`, `loaders`, `observeLabels`, `handOffFiles`, the AI model API (`useModel`, `ModelPanel`, `ModelSession`, `listSavedModels`, `deleteModel`, `clearModels`), and the registry (`tools`, `categories`, `toolBySlug`, `toolsIn`, …) |
| `@pshetye/tools/registry` | Just the data: plain JS, so build scripts in Node can read it too |
| `@pshetye/tools/ds` | Design-system components (Button, Field, Panel, Dropzone, …) so your site UI matches the tools |
| `@pshetye/tools/components/<Name>` | Icon, ui, JsonView, KVTable, NetworkNote, ModelPanel, SchemaForm, ChatMarkdown, SortableList |
| `@pshetye/tools/lib/<name>` | Tool logic (pdf, image, color, icons, …) |
| `@pshetye/tools/styles/*.css` | `index.css` = `tokens.css` + `base.css` + `components.css` + `utilities.css` |

## 🎨 Theming

Components never hard-code a color: they read tokens (`--color-*`, `--space-*`, `--radius-*`, `--font-*`, …). Bring your own look by loading your tokens instead of the defaults:

```css
@import '@pshetye/tools/styles/base.css';
@import '@pshetye/tools/styles/components.css';
@import '@pshetye/tools/styles/utilities.css';
@import './my-tokens.css';
```

Besides colors, a theme can restyle lines and type without touching any component:

| Token | Default | Used by |
|---|---|---|
| `--border-w` | `1px` | panels, rules, dividers, tables |
| `--control-border-w` / `--color-control-border` | `1px` / `--color-border` | buttons, inputs, selects, segmented controls |
| `--dropzone-border-w` | `2px` | file drop areas |
| `--control-h` / `--control-h-sm` | `34px` / `32px` | button and segmented-control height |
| `--font-display` / `--heading-tracking` | `--font-sans` / `-0.01em` | `h1`–`h3` |
| `--radius-sm` … `--radius-xl` | `6`–`16px` | corners (set to `0` for a square look) |

The default `tokens.css` comes with five themes, set on `<html data-theme="…">`: **light**, **dark**, **paper**, **midnight** and **contrast**.

## 🧑‍💻 Development

```sh
npm install
npm run dev                 # playground at http://localhost:4322: every tool at /tools/<slug>/
npm run typecheck
npm run check:ds            # design-system lint: no hard-coded colors or fixed inline styles
npm run build && npm test   # Playwright against the built playground (~230 tests)
```

Add `?theme=dark` (or any theme id) to a playground URL to try a theme. `/ai-selftest/` runs the on-device AI path end to end with a tiny test model, and shows whether the browser uses WebGPU or WebAssembly.

### 🤖 Adding an AI tool

1. Add the model to `src/lib/ai-catalog.js`: a plain description as its name, the repo and pinned revision, and every file's exact size and SHA-256. Under ~50 MB → `source: 'site'` (the site serves it; `tools-assets` fetches and checks it at build time); larger → `source: 'hub'` (decision TOOL-139).
2. In the tool: `const model = useModel(id)`, render `<ModelPanel model={model} />` above the tool's own UI, and once `model.status === 'ready'` run it with `ModelSession.open(model.spec, model.backend!)` (a worker; WebGPU when available, WebAssembly otherwise).
3. Say in the tool's FAQ what downloads, how big, and that files stay on the device.

### ➕ Adding a tool

The quickest start is `npm run new-tool -- <slug> --name "Tool Name" --category <category>` from the repo root, which does steps 1 to 3 for you; [CONTRIBUTING.md](../../CONTRIBUTING.md) has the full walk-through. By hand:

1. Create `src/tools/impl/<slug>.tsx` with a default-exported React component built from `src/components/ds`.
2. Add its entry to `src/tools/registry.js`: name, icon, category, summary, description, keywords, how-to and FAQ.
3. Add a Playwright test in `tests/`. The smoke test already checks that it renders and fits a phone screen.
4. Record its size for the site: `npm run measure -- <slug>` from the repo root, against a running preview (see [CONTRIBUTING.md](../../CONTRIBUTING.md#5-size-it-for-the-site)).
5. Push to main: the deploy runs the library's checks and tests and the site's, then publishes tinybench.tools.

### 🔗 Adding a flow

Flows live in `src/flows/`, not in the tool list:

1. Add its entry to `src/flows/registry.js` with `status: 'planned'` and the issue number. The site's `/flows/` page and the home page's Flows box list it as coming soon.
2. When it works, create `src/flows/impl/<slug>.tsx` (a default-exported React component), set `status: 'live'`, and fill in the description, keywords, how-to and FAQ. Shared recipe and step code is in `src/lib/flow.ts` and `src/lib/flow-run.ts`; [docs/flows.md](../../docs/flows.md) explains the design.

3. Add a Playwright test (`openFlow(page, '<slug>')` in `tests/helpers.ts`), and from the repo root run `npm run measure -- <slug>` against a running preview.

To make a tool a **step** of Make your own flow: move its work into `src/lib` (the tool imports it from there too), then add the step to `STEP_IO` and `cleanStep` in `src/lib/own-flow.ts`, its form to `src/flows/steps/own-step-options.tsx`, its case to `src/lib/own-flow-run.ts`, and its name to `src/i18n/en/make-your-own.ts`. A step never uses the network.

### 🚢 Shipping

No releases. A push to TinyBench.Tools `main` runs, in its deploy workflow, this package's typecheck, design-system check, playground build and tests next to the site's own, and deploys when all pass. From the repo root: `npm run typecheck:tools`, `npm run check:ds`, `npm run build:tools`, `npm run test:tools`.

---

<p align="center">
  Made with ☕ by <a href="https://prathamesh.dev">Prathamesh Shetye</a> · Powers <a href="https://tinybench.tools"><b>TinyBench.Tools</b></a>
</p>
