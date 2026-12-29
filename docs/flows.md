# Flows: design note (#44)

Flows chains image operations into a reusable recipe and runs it over many files, on the device.
This note records the decisions behind the MVP (#45–#49). Phase 2 (#50) and community recipes
(#51) are out of scope here.

## Where it lives

Flows have their own section, **/flows/**, and are not tools: they aren't in the tool count, the
categories or the tool search. Like a tool, each flow has its own page (`/flows/image-flows/`);
the side panel, header and footer link to the section. The index page lists the flows that are
live (Image Flows, PDF Flows, Make your own flow) and, under them, the flows the person has saved
in this browser.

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

## Make your own flow (#53)

One builder, `src/flows/impl/make-your-own.tsx`, where a flow can have steps of any kind: images,
PDF and text. Its contract is `src/lib/own-flow.ts` and its runner `src/lib/own-flow-run.ts`.
Image Flows and PDF Flows stay as they are: they are the simple way in for one kind of file.

### The questions #53 asked first

- **How a tool describes its step: a step module, not a schema in the registry.** A step is an
  entry in `STEP_IO` (what it takes, what it gives, and its shape), a `cleanStep` case that checks
  its options, a form in `src/flows/steps/`, and a case in the runner. The registry stays plain
  text that Node scripts can read. A schema would have to describe every control the forms use
  (sliders with units, a colour, choices that depend on each other), and the checks that make an
  edited file safe would still be code. The work itself must be in `src/lib`, shared with the
  tool, so a step and its tool can't drift apart.
- **Mixed kinds: every step says what it takes and gives.** A step's kind is
  `<what it takes>.<name>` (`image.resize`, `pdf.merge`, `text.clean`). Its card shows
  "Images → PDF", the list of steps to add is grouped by kind and offers only the ones that fit
  after the last step, and a line under it says what the next step gets. The first step decides
  what files the flow takes. One function, `chainError`, is the order check for adding, moving,
  loading and running. Removing a step can leave two that don't fit: the page says which, and
  Save, Share and Run wait until it is fixed.
- **Large files: memory, with caps.** Between steps a file is a Blob, which browsers may keep on
  disk themselves. A batch is capped before any work starts: 50 files and 200 MB, or PDF Flows'
  20 files and 100 MB for a flow that takes PDFs. What the steps make is capped too, because a
  PDF's pages as images can be far more than the PDF was: past 1000 pieces or 600 MB the run
  stops with a message instead of running the tab out of memory. OPFS is worth its extra code (cleaning up after
  a crash, quota errors, private windows without it) once there are video steps; nothing here
  needs it yet.

### Steps

Every step of Image Flows and PDF Flows is a step here (`image.resize`… `pdf.protect`), checked
and saved by `lib/flow.ts` and `lib/pdf-flow.ts`, with the same forms (`src/flows/steps/`). A test
fails if one of them is missing. The steps this flow adds:

| Step | Takes → gives | What it does | Shared with |
| --- | --- | --- | --- |
| `image.to-pdf` | images → PDF | All the images, in order, into one PDF | Images to PDF (`imagesToPdf` in `lib/pdf-steps.ts`) |
| `pdf.to-images` | PDF → images | A page becomes an image; image steps can follow | PDF Flows' step, which is last there |
| `pdf.to-text` | PDF → text | The text of every page, with page markers if asked | PDF to Text (`pdfToText`) |
| `text.replace` | text → text | Find and replace, plain or a regular expression | Find & Replace (`lib/find-replace.ts`) |
| `text.case` | text → text | Upper, lower or sentence case | Case Converter (`lib/text-steps.ts`) |
| `text.clean` | text → text | Trim, drop empty and duplicate lines, sort | Text Cleaner (`lib/text-steps.ts`) |

A step has one of three shapes. `each`: one file in, one out. `join`: all files in, one out
(Images to PDF, Merge). `split`: one file in, several out (PDF to images). Nothing takes a
protected PDF, so Protect is last.

**Only offline tools.** No step asks another site for anything, and none needs a model download
yet; a test runs flows of every kind and fails on a request that leaves the page's own address.
One step needs a file the offline copy doesn't hold until it is first used: Protect loads its
encryption engine (`vendor/qpdf`) from the site it runs on the first time, as the Protect PDF
tool does. The page says so under the password box and in its FAQ. A step that needs a download
from elsewhere (text recognition is the first candidate, #50) has to say so before the run, the way
`ModelPanel` does on a tool's page.

### Runner

- Files go through the steps as pieces: a Blob, what it is, and its name without the extension.
- Image steps that follow each other run as one stage through Image Flows' `runFile`: one decode,
  one encode, and the same rules for photo details. Any other step is a stage of its own.
- Photos two at a time, PDFs and text one at a time, as in the two ready-made flows.
- A piece that fails is left out and listed with its reason; the rest go on. A regular expression
  with a mistake fails the piece, so a file is never saved looking as if the step had run. A PDF
  with no text (a scan) fails at PDF to text for the same reason: an empty file is not a result.
- Find and replace runs in a worker (`lib/text-replace.worker.ts`). A pattern can come from a
  shared link, and the wrong one never finishes on the wrong text; a worker can be stopped by
  Cancel, and is stopped by itself after 20 seconds on one file.
- Cancelling throws away the whole run: a result made by half the steps would look finished.
- Progress is by step ("Step 2 of 4: Resize") and by file within it.
- Names: `{name}` and `{n}`, as elsewhere. Pages add "-page-003". After a `join` the result has
  the name of the first file dropped, whatever earlier steps made of it. Text files keep their extension; text taken from a PDF is `.txt`.

**Photo details.** When a flow takes photos and changes them, the page says what Image Flows
would say. Images to PDF puts JPEG and PNG files in as they are, so when it is the first step
the page says the photos keep their details and to add "Remove photo details" before it; the
starter "Photos to one PDF" does. One kind of photo is drawn again instead: a JPEG stored on its
side with a tag that says to turn it, as phones write them. A PDF doesn't read that tag, so the
photo would lie on its side; drawn again it is upright (and has no details left). The Images to
PDF tool shares this code and gets the same fix. An image with transparency is put on white.

**Joins.** A file that can't go into a join (a photo that isn't one, a locked PDF) is left out
and listed as failed; the others are joined. Only when none can go in does the join fail.

**Text files** keep their byte order mark and their line ends (a file from Windows stays one).

### Saved flows

- Saved in `localStorage` under `tb-own-flows`, like the other flows' recipes: no account, no
  server, and nothing that depends on tinybench.tools. A self-hosted copy saves flows for its
  own address. `tests/selfhost/selfhost.spec.ts` builds, saves and runs one offline in the image.
- Each flow in the registry names its storage key (`storage`). The Flows page reads those keys
  (`src/components/MyFlows.tsx`) and lists the saved flows of all three pages under the ready-made
  ones. A link there is `#open=<name>`: only the name, and the page loads it from its own storage.
- Export, import and share links work as in Image Flows (`#r=…`). A file or link whose steps
  would be dropped, don't fit together, or hold a pattern that can't work is refused. A password
  is never part of a flow.
- Opening another flow (from the list, a file or a link) over one with changes that aren't
  saved asks first, with "Open it" and "Keep working on mine".
- The Flows page shows a ready-made flow's name in the page's language: each flow library
  exports its ready-made names (`readyNames`), and the page maps the saved English name by its id.
- A flow whose steps can reach a file the offline copy fetches on first use has `offline` in the
  flows registry, and its page says so in place of "Works offline" (PDF Flows and this one, for
  Protect). `scripts/offline-tiers.mjs` checks flows as it does tools.
- Every new flow starts with the same name, so Save asks for a second press before it replaces
  another saved flow, and Delete asks before it removes one. Saving or deleting one flow leaves
  the others as they are stored, including ones this version of the page can't read.
- Every step gets its id from `own-flow.ts`. Image Flows and PDF Flows count their steps apart,
  and two of their ids in one flow could be the same.
- Clearing the site's data removes saved flows; the page's FAQ says so, and Export is the backup.

### Not in this step

- Text recognition, extracting fields and tables (#50).
- More tools as steps (split and organize PDF, crop, upscale, media). Each needs its work moved
  into `src/lib` first.
- Developer and table steps, which #53 also names. The page takes image, PDF and text steps.
- Branches, conditions, or steps that take two kinds at once. A flow is still a list.
- Cancel takes effect between files for PDF steps: pdf-lib and qpdf work on one file without
  a way to stop them. Find and replace, rendering pages and photo steps stop at once.

## Other checks

- **Self-hosted and offline:** no network use and no new runtime files. The fonts used by the
  watermark step are the ones Add Text & Watermark already caches.
- **Accessibility:** every control has a label, progress is a `<progress>` with text, and moves
  and run results are announced.
- **Naming and SEO:** "Image Flows: batch resize, convert, compress and watermark photos". Keywords
  cover batch image processing and photo workflows, with no brand names.
- **Out of scope:** the macOS app (cancelled), community recipes (#51) and text recognition and table steps (#50).
