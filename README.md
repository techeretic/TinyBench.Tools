<p align="center">
  <a href="https://tinybench.tools">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="docs/readme/home-dark.png">
      <img src="docs/readme/home-light.png" alt="TinyBench.Tools home page: The toolbox you actually own. 106 tools, 0 bytes uploaded, and a Self-host TinyBench button." width="100%">
    </picture>
  </a>
</p>

<h1 align="center">TinyBench<span>.</span>Tools</h1>

<p align="center">
  <b>The toolbox you actually own.</b><br>
  106 tools for PDFs, images, media, code, text and on-device AI.<br>
  Use them in your browser, take them offline, or <a href="https://tinybench.tools/self-host/">run them on your own server</a>. Nothing is uploaded, there's no account, and it's free forever.
</p>

<p align="center">
  <a href="https://tinybench.tools"><img src="https://img.shields.io/badge/try_it-tinybench.tools-e5372b?style=flat-square" alt="Try it at tinybench.tools"></a>
  <img src="https://img.shields.io/badge/tools-106-111111?style=flat-square" alt="106 tools">
  <img src="https://img.shields.io/badge/uploads-0_bytes-111111?style=flat-square" alt="0 bytes uploaded">
  <img src="https://img.shields.io/badge/works-offline-111111?style=flat-square" alt="Works offline">
  <a href="#-self-host"><img src="https://img.shields.io/badge/self--host-docker-111111?style=flat-square" alt="Self-host with Docker"></a>
  <a href="LICENSE.md"><img src="https://img.shields.io/badge/license-FSL--1.1--ALv2-111111?style=flat-square" alt="License: FSL-1.1-ALv2"></a>
</p>

---

## ✨ Why it's different

| | |
| --- | --- |
| 🔒 **Nothing leaves your device** | Every tool does its work in your browser. There's no server to upload to. |
| 📟 **Proof on every page** | Each tool page shows a live count of the bytes it sends. It stays at 0. |
| ✈️ **Works offline** | After one visit most tools work with Wi-Fi off; AI tools and a few others need a one-time download first, and each tool's page says which. Install it like an app. |
| 🤖 **AI that runs locally** | Background removal, transcription, translation, OCR and more run on your device. Models download only when you ask. |
| 🙅 **No account, no ads** | Open a tool and use it. Favorites and recent tools stay in your browser. |
| 🏠 **Self-hostable** | One small Docker image serves the whole site from your own machine. |

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/readme/tool-dark.png">
    <img src="docs/readme/tool-light.png" alt="A tool page: QR Code Generator with the side panel of categories and the live 'Uploaded from this page: 0 bytes' counter." width="100%">
  </picture>
</p>

## 🧰 What's inside

| | Category | Tools |
| --- | --- | --- |
| 📄 | **PDF** (16) | Merge · Split · Organize Pages · Compress · Images to PDF · PDF to Images · Rotate · Page Numbers · Watermark · Sign & Fill · Redact · Protect · Unlock · PDF to Text · Make PDF Searchable · Metadata Editor |
| 💻 | **Developer** (23) | JSON Formatter · JSON Query · Base64 · URL Encode · JWT Decoder · Regex Tester · Diff Checker · UUID Generator · CSV Viewer & Converter · API Tester · Timestamp Converter · YAML ⇄ JSON · SQL Formatter · XML Formatter & XPath · Cron Explainer · cURL Converter · HTML Entities · JSON to TypeScript · Subnet Calculator · chmod Calculator · Number Base Converter · JSON Schema Validator · Fake Data Generator |
| 🖼️ | **Images** (22) | Photo Editor · Collage Maker · Passport & ID Photo · Add Text & Watermark · Image Compare · Image Splitter · HEIC & RAW Converter · Photo Noise Remover · Screenshot Beautifier · Background Remover · Object Eraser · Portrait Blur · Blur Faces & Plates · Image to Text (OCR) · Image Upscaler · Compressor · Converter · Resizer · Crop & Rotate · Color Picker · EXIF Viewer & Remover · Favicon Generator |
| 🎬 | **Media** (9) | Compress Video · Trim & Cut Video · Convert Video · Extract Audio · Audio Trimmer · Noise Remover · Voice Recorder · Screen Recorder · Video to GIF |
| 🤖 | **AI** (9) | Transcribe Audio & Video · Ask Your Documents · Summarize & Rewrite · Translate · Text to Speech · Alt Text Generator · Token Counter · AI Chat · MCP Server Tester |
| ✍️ | **Text** (7) | Word Counter · Case Converter · Text Cleaner · Find and Replace · Markdown Editor · Lorem Ipsum · Slug Generator |
| 🎨 | **Design** (6) | Color Converter · Contrast Checker · SVG Optimizer · Gradient Generator · Palette Generator · Box Shadow Generator |
| 🛡️ | **Security** (7) | Find Personal Info · Password Generator · Certificate Decoder · SSH Key Generator · Hash Generator · Encrypt / Decrypt · TOTP / 2FA Codes |
| 🧮 | **Utilities** (7) | QR Code · Unit Converter · Focus Timer · Date Calculator · Time Zone Converter · Invoice Generator · Barcode Generator |

> [!NOTE]
> Only three tools use the network, because sending a request you write is their job: **API Tester**, **MCP Server Tester** and **AI Chat**. Each one says so on screen, and its byte counter shows what it sent.

## 🏠 Self-host

The Docker image serves the same site from your own machine. It has no visit counter and makes no requests to other sites on its own. About 33 MB, for amd64 and arm64.

```sh
docker run -d -p 8080:80 --name tinybench ghcr.io/techeretic/tinybench
```

Then open http://localhost:8080. Or use [`docker-compose.yml`](docker-compose.yml): `docker compose up -d`. To build it yourself: `docker build -t tinybench .`

**From other devices, use HTTPS.** Browsers allow the AI tools (they save models on the device) and offline use only on `https://` or `localhost`. At a plain `http://` network address, like `http://192.168.1.20:8080`, the other tools work but the AI tools won't run. Put the container behind your HTTPS reverse proxy (Caddy, Traefik, nginx); any domain or port works.

<details>
<summary><b>Details: offline use, server, updates</b></summary>

- **Offline:** the offline service worker, like the AI tools' model storage, needs `localhost` or HTTPS (see above).
- **Server:** [static-web-server](https://static-web-server.net) with the settings in `docker/sws.toml`: correct types for `.wasm` and workers, long caching for hashed files, `no-cache` for everything else. No tool needs cross-origin isolation headers.
- **Updates:** images are published for each release tag (`v*`) as `X.Y.Z`, `X.Y` and `latest`. Pull and restart to update. To stay on one version, use its tag, like `ghcr.io/techeretic/tinybench:1.0.0`; [Releases](https://github.com/techeretic/TinyBench.Tools/releases) lists them.
- CI (`.github/workflows/docker.yml`) builds the image, starts it and runs the browser tests against it before publishing.

</details>

## 🧑‍💻 Develop

> [!TIP]
> **Want to add a tool?** `npm run new-tool -- <slug> --name "Tool Name" --category <category>` creates a working starter, and **[CONTRIBUTING.md](CONTRIBUTING.md)** walks you from there to a pull request.

Needs Node 22.23.4 or later.

```sh
npm ci
npm run dev                  # site at localhost:4321
npm run test:changed         # builds, then only the tests your change can affect (--dry shows the plan)
npm run build && npm test    # production build, then every site browser test in Chromium (port 4331)
npm run test:browsers        # the top 10 tools in Firefox, WebKit, iPhone and Android (nightly in CI)
npm run dev:tools            # tools playground at localhost:4322
npm run dev:ds               # design-system preview at localhost:4330
```

The tools live in [`packages/tools`](packages/tools) (imported as `@pshetye/tools`); edit them there and push. Every push to `main`, and every pull request, runs the type checks, the design-system check, both builds and the browser tests the change can affect; the daily run tests everything. Pushes to `main` then deploy to [tinybench.tools](https://tinybench.tools).

```sh
npm run typecheck:tools && npm run check:ds && npm run build:tools && npm run test:tools
```

<details>
<summary><b>Repository layout</b></summary>

| Path | What |
|---|---|
| `src/` | The Astro site: pages, layout, tool host, file drop, social card template |
| `packages/tools/` | The tools library: every tool, its registry entry (SEO text), tests and playground. See its README |
| `design-system/` | Tokens, component styles and React shell pieces (side panel, search palette, category blocks, tool band), plus a preview app |
| `public/` | Icons, manifest, `CNAME`. `tools-assets` copies the PDF engine, AI runtime and fonts into `public/vendor/` (gitignored) |
| `scripts/` | Build steps: social cards, offline service worker, sitemap dates, third-party notices, icons |
| `tests/` | Browser tests against the production build |

</details>

<details>
<summary><b>Design</b></summary>

**Swiss Blocks** with a **command palette**: bold Space Grotesk headlines, a strict 12-column grid and a solid color block per category; a side panel for browsing, and ⌘K or `/` to jump straight to a tool. Light and dark.

</details>

Want a tool that isn't here? [Request it in Discussions](https://github.com/techeretic/TinyBench.Tools/discussions/new?category=ideas), or vote for someone else's request: the most wanted ones are built first.

Work is tracked in [GitHub Issues](https://github.com/techeretic/TinyBench.Tools/issues). Before 2026-12-09 it lived in a private tracker, so older commits and code comments mention ticket numbers like TOOL-75; the commit message or comment next to each one says what changed and why. See [#11](https://github.com/techeretic/TinyBench.Tools/issues/11) for the move.

<a id="roadmap"></a>
## 🗺️ Roadmap

**Next**
- Getting more pages into Google search ([#25](https://github.com/techeretic/TinyBench.Tools/issues/25))
- Checking the ID Photo Maker presets for India, the UK and Canada against official sources ([#1](https://github.com/techeretic/TinyBench.Tools/issues/1))
- New tools: [Hex Viewer](https://github.com/techeretic/TinyBench.Tools/issues/6), [Color Blindness Simulator](https://github.com/techeretic/TinyBench.Tools/issues/7), [Unicode Inspector](https://github.com/techeretic/TinyBench.Tools/issues/8), [Table Maker](https://github.com/techeretic/TinyBench.Tools/issues/9), [Loan Calculator](https://github.com/techeretic/TinyBench.Tools/issues/10)
- Good first issues, open to anyone: [#3](https://github.com/techeretic/TinyBench.Tools/issues/3), [#4](https://github.com/techeretic/TinyBench.Tools/issues/4), [#5](https://github.com/techeretic/TinyBench.Tools/issues/5)

**Considering, if people ask for it**
- One image workflow: remove photo details, compress, then download them all as a ZIP
- Tools for homelabs: Docker Compose checker, certificate viewer, CIDR calculator, cron explainer
- Renaming tools to match what people search for ([#2](https://github.com/techeretic/TinyBench.Tools/issues/2), after January 2027)

**Won't do**
- Accounts, ads or a paid tier. TinyBench is free forever.
- Uploading your files to a server. Tools run on your device.
- Adding tools just to grow the count

Ask for something or vote in [Discussions](https://github.com/techeretic/TinyBench.Tools/discussions/categories/ideas).

## 🔐 Security

Found a vulnerability? Please report it privately: see [SECURITY.md](.github/SECURITY.md).

## 📜 License

**Source available** under the [Functional Source License 1.1, Apache 2.0 future](LICENSE.md) (FSL-1.1-ALv2). You can read, run, change and share the code for anything except a competing commercial product or service, and each version becomes Apache-2.0 two years after its release. See [NOTICE](NOTICE). The licence gives no rights to the TinyBench name or logo.

TinyBench is built on a lot of open-source work: the libraries, fonts and AI models it uses keep their own licences, listed on the [Credits](https://tinybench.tools/credits/) page.

<p align="center"><sub>Made by <a href="https://prathamesh.dev">Prathamesh Shetye</a>.</sub></p>
