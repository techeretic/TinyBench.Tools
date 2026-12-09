# Contributing to TinyBench.Tools

Thanks for helping. TinyBench is a set of small, private tools that run entirely in the browser. This guide takes you from a fresh clone to a new tool with passing checks, usually in an afternoon.

- [Ground rules](#ground-rules)
- [Set up](#set-up)
- [Add a tool](#add-a-tool)
- [Run the checks](#run-the-checks)
- [Open a pull request](#open-a-pull-request)
- [Other kinds of changes](#other-kinds-of-changes)
- [License of your contribution](#license-of-your-contribution)

## Ground rules

These keep the promise on every page: **nothing you open is uploaded, and it works offline.**

1. **Everything runs in the browser.** No servers, no uploads, no analytics, no scripts or fonts from a CDN. Libraries are installed from npm and bundled; big files (fonts, models) are served by the site itself.
2. **No network calls**, unless sending a request the user typed in *is* the tool's job (like the API tester). Those tools say so on the page with `<NetworkNote />` and the `networkFaq`.
3. **Use the design system.** Build from `packages/tools/src/components/ds` and the existing CSS classes. Colors come from tokens only; `npm run check:ds` fails on hard-coded colors and fixed inline styles.
4. **Accessible and phone-friendly.** Every input has a label, everything works with a keyboard, and the tool fits a 412 px-wide screen. Automated tests check all three.
5. **No brand names** in tool names, text or keywords (write "authenticator app", not a product's name). The exception is a file format or protocol named after its maker, where there's no other word for it.
6. **Plain words.** Short sentences, no jargon a non-developer wouldn't know (unless the tool is for developers).

Have an idea for a tool but don't want to build it? Post it in [Discussions → Ideas](https://github.com/techeretic/TinyBench.Tools/discussions/categories/ideas), where others can vote for it. Not sure an idea you want to build fits? Open an issue first and ask; it saves you work. Looking for something to do? Issues labelled [`good first issue`](https://github.com/techeretic/TinyBench.Tools/labels/good%20first%20issue) are small and well defined, and every [`new tool`](https://github.com/techeretic/TinyBench.Tools/labels/new%20tool) issue describes what the tool should do and when it's done. Comment on an issue before you start, so two people don't build the same thing.

Older commits and code comments mention ticket numbers like `TOOL-75`. Those are from the private tracker used before 2026-12-09 ([#11](https://github.com/techeretic/TinyBench.Tools/issues/11)); new work refers to issues here, like `#6`.

## Set up

You need **Node 22.23.4 or later** and git.

```sh
git clone https://github.com/techeretic/TinyBench.Tools.git
cd TinyBench.Tools
npm install
npx playwright install chromium               # browser for the tests (once)
```

The repo has two parts:

| Folder | What it is | Dev server |
| --- | --- | --- |
| `packages/tools/` | The tools library: every tool, the design system, and a **playground** that shows each tool on its own | `npm run dev:tools` → http://localhost:4322 |
| repo root | The website, tinybench.tools: pages, search, What's new, offline support | `npm run dev` → http://localhost:4321 |

Most contributions only touch `packages/tools/`.

## Add a tool

### 1. Generate it

```sh
npm run new-tool -- <slug> --name "Tool Name" --category <category>
```

- `slug`: lowercase words joined by hyphens; it becomes the address, `/tools/<slug>/`.
- `category`: one of `pdf`, `developer`, `text`, `design`, `images`, `utilities`, `security`, `media`, `ai`.
- `--icon <name>` (optional): an icon from `packages/tools/src/lib/icons.ts`. It defaults to the category's icon; add a new one there if none fits (24×24, stroke paths only).

This creates three things, and the result already works and passes its test:

| File | What to do with it |
| --- | --- |
| `packages/tools/src/tools/impl/<slug>.tsx` | The tool: a React component, exported as default. Replace the example (it upper-cases text) with your tool. |
| `packages/tools/src/tools/registry.js` | Its entry, at the end of `tools`. Fill in every `TODO` line (below). |
| `packages/tools/tests/<slug>.spec.ts` | Its test. Make it test the tool's main job. |

### 2. Build the tool

Run `npm run dev:tools` and open http://localhost:4322/tools/&lt;slug&gt;/. Changes reload as you save.

- **Read a similar tool first.** `slug-generator.tsx` (text in, text out), `image-resizer.tsx` (files in, downloads out) and `password-generator.tsx` (options and a result) are short and typical.
- **Building blocks:** `Stack`, `Row`, `Grid2`, `Panel`, `Field`, `Button`, `Checkbox`, `Slider`, `Output`, `Note`, `ErrorText` and more in `components/ds`; `CopyButton`, `Segmented`, `Dropzone`, `downloadBlob`, `formatBytes` in `components/ui`. Try a theme with `?theme=dark` on any playground address.
- **Files:** read them with the browser's `File` APIs; never send them anywhere. Save results with `downloadBlob`.
- **Heavy libraries** are fine: each tool loads as its own chunk, only on its own page. Import them normally in your tool file.
- **Long work** (big files, image processing) belongs in a Web Worker so the page stays responsive; `csv-viewer` and `fake-data-generator` are examples.
- **AI tools** follow extra steps: see "Adding an AI tool" in [packages/tools/README.md](packages/tools/README.md#-adding-an-ai-tool).

### 3. Write the page text

The registry entry is what people read on the tool page and in search results. Fill in:

| Field | What it is |
| --- | --- |
| `summary` | One short line under the tool's name, and on its card. |
| `description` | One or two sentences for search results: what it does, for whom, and that it runs in the browser. |
| `keywords` | Words people would search for. No brand names. |
| `howTo` | Two to four short steps. |
| `faq` | Keep `privacyFaq`; add questions people will really have (limits, formats, accuracy). |

### 4. Test it

Edit `packages/tools/tests/<slug>.spec.ts` so it checks the tool's main job and an edge case or two. `tests/helpers.ts` has `openTool`, `download`, file fixtures and more, and any test fails automatically if the page logs an error.

Every tool also gets these checks for free:

- **smoke:** it renders without errors and fits a phone screen
- **accessibility:** an automated scan (WCAG 2.1 AA) in light and dark themes

### 5. Size it for the site

Tool pages save space for the tool while its code loads, so the page doesn't jump. Record your tool's size:

```sh
npm run build && npm run preview -- --port 4331    # in one terminal
npm run measure -- <slug>                          # in another
```

This adds your tool to `src/data/tool-heights.json`. Run it again if the tool's layout changes a lot.

## Run the checks

These are what CI runs on your pull request. Run them before you push:

```sh
npm run typecheck:tools && npm run check:ds         # types and design-system rules
npm run test:changed                                # builds, then only the tests your change can affect
```

`test:changed` compares your branch with its upstream (uncommitted files included) and follows the import graph, so a change to one tool runs that tool's tests, and a change to a shared file runs the tests of every tool that uses it. Add `--dry` to see the plan. To run everything: `npm run build:tools && npm run test:tools` (the library, ~10 minutes) and `npm run build && npm test` (the site). CI tests only what changed on pushes and pull requests, and everything once a day.

While you work, run just your tool's tests:

```sh
cd packages/tools
npx playwright test tests/<slug>.spec.ts            # your test
npx playwright test tests/smoke.spec.ts -g <slug>   # renders and fits a phone
npx playwright test tests/a11y.spec.ts              # accessibility, every tool (~2 minutes)
```

The library's tests run against its built playground, so rebuild (`npm run build:tools`) after changes.

## Open a pull request

1. Fork the repo, then create a branch: `git switch -c add-<slug>`.
2. Commit with a message that says what changed, like `New tool: Tool Name`.
3. Push and open a pull request against `main`. The template asks a few questions; answer them briefly.
4. CI runs the checks above. A maintainer reviews, may ask for changes, and merges.

Once merged, the tool is live on tinybench.tools within about half an hour, and a maintainer adds it to the What's new page with your name if you'd like credit.

Keep a pull request to **one tool or one change**. Smaller ones are reviewed faster.

## Other kinds of changes

- **Bug fixes** in an existing tool: add a test that fails without the fix.
- **Website changes** (pages, search, layout) live in `src/` at the repo root; test them with `npm run build && npm test`.
- **Design-system changes** (`design-system/`, `packages/tools/src/styles/`) affect every tool. Open an issue first.
- **Security problems:** don't open an issue. Follow [SECURITY.md](.github/SECURITY.md).

## License of your contribution

TinyBench.Tools is under the [Functional Source License, Version 1.1, ALv2 Future License](LICENSE.md). By opening a pull request, you agree that your contribution is licensed under those same terms, including its change to Apache 2.0 two years after release. You keep the copyright to what you wrote, and there's no separate agreement to sign.
