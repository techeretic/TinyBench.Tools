# Flows: design note (#44)

Flows chains image operations into a reusable recipe and runs it over many files, on the device.
This note records the decisions behind the MVP (#45–#49). Phase 2 (#50) and community recipes
(#51) are out of scope here.

## Where it lives

Flows have their own section, **/flows/**, and are not tools: they aren't in the tool count, the
categories or the tool search. Like a tool, each flow has its own page (`/flows/image-flows/`);
the side panel, header and footer link to the section. The index page lists what's live (Image
Flows) and what's coming: PDF Flows (#54) and making your own flow from any offline tools (#53).

In the library a flow is described in `src/flows/registry.js` (exported as `@pshetye/tools/flows`)
and its component lives in `src/flows/impl/<slug>.tsx`. `<Tool slug>` renders flows as well as tools,
so sites mount them the same way. The logic (`lib/flow.ts`, `lib/flow-run.ts`) doesn't depend on
the page.

## Steps (#45)

A step is `{ id, kind, options }`. All MVP steps work on one decoded image (a canvas) plus a few
output settings, so any order is valid and there is no type mismatch to check yet. The step
contract has an input/output `kind` field so that phase 2 can add text and table steps, and the
builder can then refuse steps that don't fit.

| Step | What it does | Options |
| --- | --- | --- |
| `resize` | Fit inside a box, never enlarge | max width, max height (0 = no limit) |
| `convert` | Output format | JPEG, PNG or WebP |
| `compress` | Output quality (JPEG and WebP) | quality 10–100 |
| `watermark` | Draw a text mark (shared `drawMark` from Add Text & Watermark) | text, place, size, opacity, colour |
| `strip` | Remove photo details | everything, or location only |

**Photo details.** The browser drops all metadata when it re-encodes from a canvas. So without a
`strip` step, a flow copies the original EXIF block back into JPEG outputs (the shared
`copyExif`: orientation reset, thumbnail dropped), the same way Fit This Upload does. With
`strip: everything` nothing is copied back. With `strip: location` the GPS block is removed from
the copied EXIF. PNG and WebP outputs never carry EXIF. The page says all of this.

Pixel work reuses `lib/image.ts` (`scaleToCanvas`, `encodeCanvas`) and `lib/watermark.ts`,
which the existing tools already use.

## Runner (#46)

- Runs on the main thread with two files at a time. Moving steps into a worker (OffscreenCanvas)
  was considered and deferred: the watermark step needs the page's registered fonts, and the
  canvas work is short compared with decoding, which `createImageBitmap` already does off the
  main thread. The runner sits behind one `runFile()` function, so a worker can replace it later.
- Memory: each file's bitmap and canvases are released as soon as that file is encoded. Results
  are kept as Blobs (compressed), never as canvases.
- Cancel: an `AbortSignal` is checked between steps and between files.
- Errors: a failing file is marked with its message and the rest continue. The summary counts
  the failures.

## Builder (#47)

A list, not a node graph: every MVP flow is linear. Adding a step appends it, and each step card
has its own options. Reordering uses `SortableList` (drag and drop, plus ↑/↓ buttons that work by
keyboard). After each move a polite live region announces the new position ("Resize moved to
step 2 of 4").

## Recipes (#48)

```json
{ "v": 1, "name": "Web-ready photos", "steps": [{ "kind": "resize", "options": { "w": 2048, "h": 2048 } }],
  "output": { "pattern": "{name}-web" } }
```

- Saved in `localStorage` (`tb-flows-recipes`). Recipes are small, so IndexedDB is not needed.
- Export and import as `.json`. `parseRecipe` checks the version, drops unknown steps and
  options, and clamps values, so an edited or old file cannot break the page.
- A link or file with steps that would be dropped is refused (`openRecipe`): without its details or
  Protect step, a flow would look complete and not be. Loading any recipe stops a run and clears its results.
- Share link: the recipe is base64url JSON in the URL **fragment** (`#r=…`). The fragment is
  never sent to a server. Opening the link loads the recipe into the builder; nothing runs until
  the user drops files and presses Run.
- Ready-made words (a starter's name, its watermark text, the ending of file names) are saved in English with an id
  (`nameId`, `textId`, `patternId`), and shown in the page's language. See `lib/flow-words.ts`.
- Starter recipes: "Web-ready photos" and "Share without location".

## Output (#49)

- One result downloads as a file, several as a ZIP (fflate, stored, not recompressed: the images
  are already compressed).
- Name pattern with `{name}` (original name without its extension) and `{n}` (1-based index).
  The extension follows the output format. Clashing names get " (2)" (the shared `uniqueNames`).

## PDF Flows (#54)

A second ready-made flow, in `src/flows/impl/pdf-flows.tsx`, built on the same shape as Image
Flows but with its own contract (`src/lib/pdf-flow.ts`) and runner (`src/lib/pdf-flow-run.ts`).
The processing lives in `src/lib/pdf-steps.ts` (rotate, watermark stamp, page-number stamp,
compress, merge, PDF→images), which the PDF tools now import as well, so a fix lands in both.

| Step | What it does | Options |
| --- | --- | --- |
| `rotate` | Turn every page by the same amount | −90°, 90°, 180° or 270° |
| `watermark` | Draw text on every page (same stamp as Watermark PDF) | text, layout, angle, size, opacity, colour, bold |
| `page-numbers` | Number pages (same stamp as Page Numbers) | top/bottom, left/centre/right, format, start, size, margin, skip first, colour, bold |
| `compress` | Same levels as Compress PDF | lossless, balanced, strong, extreme; grayscale |
| `merge` | Combine all files, in the order dropped, into one PDF | none |
| `to-images` | Render every page as an image | PNG or JPG, 72/150/300 DPI |
| `protect` | Encrypt with AES-256 (qpdf, as in Protect PDF) | allow print / copy / edit |

Decisions:

- **Types.** `pdf → pdf` for most steps, `pdf → images` for `to-images` and `pdf → protected`
  for `protect`, so `fits()` makes both terminal. `merge` keeps type `pdf`: steps before it run
  on each file, steps after it run once on the merged file.
- **Protect password.** A password is a secret, so it is typed at Run time only — never in a
  recipe, saved flow or share link. The field is cleared after the run. Encrypted inputs fail
  per file; Unlock PDF is the way in.
- **Runner.** Sequential, not parallel: pdf.js and pdf-lib work on the main thread and the qpdf
  worker is a singleton. Results are Blobs; `AbortSignal` is checked between files and steps.
- **Limits.** Batches are capped at 20 PDFs and 100 MB in total, and rendered pages at about
  25 megapixels (resolution is lowered instead of failing). No PDF tool had limits before.
- **Recipes.** Same pattern as Image Flows (localStorage under `tb-pdf-flows-recipes`, JSON
  export/import, `#r=` share links), kept separate so image and PDF recipes never mix.

## Other checks

- **Self-hosted and offline:** no network use and no new runtime files. The fonts used by the
  watermark step are the ones Add Text & Watermark already caches.
- **Accessibility:** every control has a label, progress is a `<progress>` with text, and moves
  and run results are announced.
- **Naming and SEO:** "Image Flows: batch resize, convert, compress and watermark photos". Keywords
  cover batch image processing and photo workflows, with no brand names.
- **Out of scope:** the macOS app (cancelled), community recipes (#51) and text/table steps (#50).
