<p align="center">
  <a href="https://tinybench.tools">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="docs/readme/home-dark.png">
      <img src="docs/readme/home-light.png" alt="TinyBench.Tools home page: What do you need to do? A search, ten common jobs, and a place to drop a file." width="100%">
    </picture>
  </a>
</p>

<h1 align="center">TinyBench<span>.</span>Tools</h1>

<p align="center">
  <b>The toolbox you actually own.</b><br>
  107 tools for PDFs, images, media, code, text and on-device AI.<br>
  Use them in your browser, take them offline, or <a href="https://tinybench.tools/self-host/">run them on your own server</a>. Your files stay on your device unless you choose to send them, there's no account, and it's free forever.
</p>

<p align="center">
  <a href="https://tinybench.tools"><img src="https://img.shields.io/badge/try_it-tinybench.tools-e5372b?style=flat-square" alt="Try it at tinybench.tools"></a>
  <img src="https://img.shields.io/badge/tools-107-111111?style=flat-square" alt="107 tools">
  <img src="https://img.shields.io/badge/uploads-0_bytes-111111?style=flat-square" alt="0 bytes uploaded">
  <img src="https://img.shields.io/badge/works-offline-111111?style=flat-square" alt="Works offline">
  <a href="LICENSE.md"><img src="https://img.shields.io/badge/license-FSL--1.1--ALv2-111111?style=flat-square" alt="License: FSL-1.1-ALv2"></a>
</p>

<p align="center">
  🏠 <b>It's a website you can also run yourself.</b> Start it with one Docker command, or install it from the community apps on TrueNAS and Unraid.<br>
  <a href="#-self-host"><img src="https://img.shields.io/badge/self--host-docker-2b6cb0?style=for-the-badge" alt="Self-host with Docker"></a>
  <a href="#on-truenas"><img src="https://img.shields.io/badge/TrueNAS-community_app-2b6cb0?style=for-the-badge" alt="TrueNAS: community app"></a>
  <a href="#on-unraid"><img src="https://img.shields.io/badge/Unraid-community_apps-2b6cb0?style=for-the-badge" alt="Unraid: Community Apps"></a>
</p>

---

## ✨ Why it's different

| | |
| --- | --- |
| 🔒 **Your files stay on your device** | The tools do their work in your browser. A few, such as API Tester and AI Chat, send what you enter to a server you choose, and they say so. |
| 📟 **Proof on every page** | Each tool page shows a live count of the bytes it sends. It stays at 0 unless you choose to send something. |
| ✈️ **Works offline** | After one visit most tools work with Wi-Fi off; AI tools and a few others need a one-time download first, and each tool's page says which. Install it like an app. |
| 🤖 **AI that runs locally** | Background removal, transcription, translation, OCR and more run on your device. Models download only when you ask. |
| 🙅 **No account, no ads** | Open a tool and use it. Favorites and recent tools stay in your browser. |
| 🌐 **In nine languages** | Every tool and flow is also [in Spanish](https://tinybench.tools/es/), [in Brazilian Portuguese](https://tinybench.tools/pt-br/), [in German](https://tinybench.tools/de/), [in French](https://tinybench.tools/fr/), [in Hindi](https://tinybench.tools/hi/), [in Marathi](https://tinybench.tools/mr/), [in Simplified Chinese](https://tinybench.tools/zh-hans/) and [in Korean](https://tinybench.tools/ko/). AI translated the pages, and people who speak the language still have to check them: [you can help](docs/translating.md). Credits and What's new are in English. |
| 🏠 **Self-hostable** | One small Docker image serves the whole site from your own machine. It is also in the TrueNAS and Unraid community apps. |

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
| 🖼️ | **Images** (23) | Photo Editor · Collage Maker · Passport & ID Photo · Add Text & Watermark · Image Compare · Image Splitter · HEIC & RAW Converter · Photo Noise Remover · Screenshot Beautifier · Background Remover · Object Eraser · Portrait Blur · Blur Faces & Plates · Image to Text (OCR) · Image Upscaler · Compressor · Converter · Resizer · Fit This Upload · Crop & Rotate · Color Picker · EXIF Viewer & Remover · Favicon Generator |
| 🎬 | **Media** (9) | Compress Video · Trim & Cut Video · Convert Video · Extract Audio · Audio Trimmer · Noise Remover · Voice Recorder · Screen Recorder · Video to GIF |
| 🤖 | **AI** (9) | Transcribe Audio & Video · Ask Your Documents · Summarize & Rewrite · Translate · Text to Speech · Alt Text Generator · Token Counter · AI Chat · MCP Server Tester |
| ✍️ | **Text** (7) | Word Counter · Case Converter · Text Cleaner · Find and Replace · Markdown Editor · Lorem Ipsum · Slug Generator |
| 🎨 | **Design** (6) | Color Converter · Contrast Checker · SVG Optimizer · Gradient Generator · Palette Generator · Box Shadow Generator |
| 🛡️ | **Security** (7) | Find Personal Info · Password Generator · Certificate Decoder · SSH Key Generator · Hash Generator · Encrypt / Decrypt · TOTP / 2FA Codes |
| 🧮 | **Utilities** (7) | QR Code · Unit Converter · Focus Timer · Date Calculator · Time Zone Converter · Invoice Generator · Barcode Generator |

> [!NOTE]
> Three tools send what you enter to a server you choose, because that is their job: **API Tester**, **MCP Server Tester** and **AI Chat**. **Summarize & Rewrite** and **Ask Your Documents** run on your device, but can use your own AI provider if you choose one. Each one says so on screen, and its byte counter shows what it sent. AI tools and a few others download what they need once.

### 🔗 Flows

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/readme/categories-dark.png">
    <img src="docs/readme/categories-light.png" alt="The categories on the home page, each with its number of tools, and Flows at the end." width="100%">
  </picture>
</p>

[Flows](https://tinybench.tools/flows/) chain tools and run them on many files at once, on your device. **Image Flows** resizes, converts, compresses, watermarks and removes photo details in any order. **PDF Flows** rotates, watermarks and numbers pages, compresses, merges files into one PDF, turns pages into images or adds a password. You can save a flow on your device, export it as JSON, or share it as a link that keeps the recipe after the `#`. Making your own flow from any offline tools ([#53](https://github.com/techeretic/TinyBench.Tools/issues/53)) is next.

## 🏠 Self-host

The Docker image serves the same site from your own machine. It has no visit counter and makes no requests to other sites on its own. It has every tool in English, Spanish, Brazilian Portuguese, French and German, and from 1.9.0 on in Hindi, Marathi, Simplified Chinese and Korean too; versions before 1.8.0 have fewer tools in the languages other than English. Every image is for amd64 and arm64 (sizes are the download):

| Image | Size | AI models |
|---|---|---|
| `ghcr.io/techeretic/tinybench` (default) | about 57 MB | Not included. An AI tool downloads its model the first time you choose to, from TinyBench's copy on a public model-hosting site, and keeps it in your browser. |
| `ghcr.io/techeretic/tinybench:latest-ai` | about 210 MB | The smaller ones are included and served by the container: text recognition (OCR) in 35 languages, basic transcription, background removal, upscaling, document search and more. The largest (translation, text to speech, the language models and a few others, 3.9 GB in all) still download from the model-hosting site the first time you choose to use one. |
| `ghcr.io/techeretic/tinybench:latest-es`, `latest-pt-br`, `latest-fr`, `latest-de` (from 1.8.0), `latest-hi`, `latest-mr`, `latest-zh-hans`, `latest-ko` (from 1.9.0) | about 45 MB each | Not included, as in the default. One language (Spanish, Brazilian Portuguese, French, German, Hindi, Marathi, Simplified Chinese or Korean) and English, and it opens in that language. |
| `ghcr.io/techeretic/tinybench:latest-workbench` (from 1.9.0) | about 57 MB | Not included, as in the default. It opens on your favorites and recent tools, with every tool in a side panel and one menu in the header. |

```sh
docker run -d -p 8080:80 --name tinybench ghcr.io/techeretic/tinybench
```

Then open http://localhost:8080. Or use [`docker-compose.yml`](docker-compose.yml): `docker compose up -d`. To build it yourself: `docker build -t tinybench .` (add `--build-arg MODELS=1` to include the models, or, from 1.8.0, `--build-arg SITE_LANGUAGE=es` for one language and English, or, from 1.9.0, `--build-arg SITE_HOME=workbench` for the other home page).

### On TrueNAS

TinyBench.Tools is in the TrueNAS **community** app catalog. Go to **Apps → Discover Apps**, search for **TinyBench** and press **Install**. If it doesn't show up yet, press **Refresh Catalog** first. The app uses the default image (without models) and is in [truenas/apps](https://github.com/truenas/apps/tree/master/ix-dev/community/tinybench).

### On Unraid

Search for **TinyBench** in the **Apps** tab (Community Applications). The template is in [techeretic/tinybench-unraid](https://github.com/techeretic/tinybench-unraid).


**From other devices, use HTTPS.** Browsers allow offline use, saving AI models on the device, and some other features only on `https://` or `localhost`. At a plain `http://` network address, like `http://192.168.1.20:8080`, most tools work, but the AI tools won't run, and neither will voice and screen recording, video compression, text and file encryption, hashes and a few others. Put the container behind your HTTPS reverse proxy (Caddy, Traefik, nginx); any domain or port works.

<details>
<summary><b>Details: offline use, server, updates</b></summary>

- **Offline:** the offline service worker, like the AI tools' model storage, needs `localhost` or HTTPS (see above).
- **Server:** [static-web-server](https://static-web-server.net) with the settings in `docker/sws.toml`: correct types for `.wasm` and workers, long caching for hashed files, `no-cache` for everything else. No tool needs cross-origin isolation headers.
- **An image in one language:** it opens in that language at `/`. Choose English at the top of any page, and your browser opens English at `/` from then on, until you switch back. To check one yourself: `docker/check-language.sh tinybench:es es` (needs `npm ci` and the test browser).
- **Port:** the server listens on port 80 inside the container. To change that, set `SERVER_PORT`, for example `-e SERVER_PORT=8080 -p 8080:8080` (from 1.1.2).
- **Health check:** the image has no shell, but it includes `wget` for this (from 1.1.2): `["CMD", "wget", "--quiet", "--spider", "http://127.0.0.1:80/"]`. If you set `SERVER_PORT`, use that port.
- **Updates:** images are published for each release tag (`v*`) as `X.Y.Z`, `X.Y` and `latest`, and with the models as `X.Y.Z-ai`, `X.Y-ai` and `latest-ai` (starting with 1.1.1; 1.1.0 and earlier all include the models). From 1.8.0, each language has `X.Y.Z-es`, `X.Y-es` and `latest-es`, and the same for `pt-br`, `fr` and `de`; from 1.9.0 also for `hi`, `mr`, `zh-hans` and `ko`. The Workbench home page is `X.Y.Z-workbench`, `X.Y-workbench` and `latest-workbench` (from 1.9.0). Pull and restart to update. To stay on one version, use its tag, like `ghcr.io/techeretic/tinybench:1.0.0`; [Releases](https://github.com/techeretic/TinyBench.Tools/releases) lists them.
- CI (`.github/workflows/docker.yml`) builds every image, starts each and tests it in a browser. If one fails, none is published.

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
| `packages/tools/` | The tools library: every tool and flow, their registry entries (SEO text), tests and playground. See its README |
| `design-system/` | Tokens, component styles and React shell pieces (side panel, search palette, category blocks, tool band), plus a preview app |
| `public/` | Icons, manifest, `CNAME`. `tools-assets` copies the PDF engine, AI runtime and fonts into `public/vendor/` (gitignored) |
| `scripts/` | Build steps: social cards, offline service worker, sitemap dates, third-party notices, icons |
| `docker/` | Server settings for the self-host image; the `Dockerfile` is at the top level |
| `docs/` | How translations and flows work, and the images in this README |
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
- Flows: text and table steps such as receipts → OCR → CSV ([#50](https://github.com/techeretic/TinyBench.Tools/issues/50)), then making your own flow from any offline tools ([#53](https://github.com/techeretic/TinyBench.Tools/issues/53))
- Languages: more of them, one at a time ([#71](https://github.com/techeretic/TinyBench.Tools/issues/71)). [You can help with translations](docs/translating.md)
- Getting more pages into Google search ([#25](https://github.com/techeretic/TinyBench.Tools/issues/25))
- Checking the ID Photo Maker presets for India, the UK and Canada against official sources ([#1](https://github.com/techeretic/TinyBench.Tools/issues/1))
- New tools: [Hex Viewer](https://github.com/techeretic/TinyBench.Tools/issues/6), [Color Blindness Simulator](https://github.com/techeretic/TinyBench.Tools/issues/7), [Unicode Inspector](https://github.com/techeretic/TinyBench.Tools/issues/8), [Table Maker](https://github.com/techeretic/TinyBench.Tools/issues/9), [Loan Calculator](https://github.com/techeretic/TinyBench.Tools/issues/10)
- Good first issues, open to anyone: [#3](https://github.com/techeretic/TinyBench.Tools/issues/3), [#4](https://github.com/techeretic/TinyBench.Tools/issues/4), [#5](https://github.com/techeretic/TinyBench.Tools/issues/5)

**Considering, if people ask for it**
- A place to share flow recipes with others ([#51](https://github.com/techeretic/TinyBench.Tools/issues/51))
- More tools for homelabs, such as a Docker Compose checker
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

**Trademarks:** Docker is a trademark or registered trademark of Docker, Inc. in the United States and/or other countries. Docker, Inc. and other parties may also have trademark rights in other terms used herein. TrueNAS is a trademark of iXsystems, Inc., and Unraid is a trademark of Lime Technology, Inc. Other names in this README belong to their owners. They are named only to say what TinyBench works with or where you can install it; TinyBench.Tools is not affiliated with or endorsed by any of them.

<p align="center"><sub>Made by <a href="https://prathamesh.dev">Prathamesh Shetye</a>.</sub></p>
