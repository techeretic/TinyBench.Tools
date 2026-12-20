# Dropdown chevrons — audit and fix

Date: 2026-12-19. Scope: every dropdown on the site (tools, flows, site shell and
the design-system preview). Branch/working tree: the fix described below is applied
but uncommitted; the GitHub issue filed from this report tracks merging it.

## 1. Is there a design system? Yes — no new system was created

A design system already exists and is the load-bearing styling layer:

- `design-system/` — tokens (`tokens.css`), component styles (`components.css`),
  shell React components (`components/`), a Vite preview (`preview/`,
  `npm run dev:ds`, http://localhost:4330), and documentation
  (`design-system/README.md`). Entry point: `design-system/index.css:1-8`.
- The token contract lives in `@pshetye/tools`
  (`packages/tools/src/styles/{tokens,base,components,utilities}.css`); the
  design system overrides those tokens and adds `tb-*` shell classes, so tool
  code does not change per theme.
- Guardrail: `npm run check:ds` (`packages/tools/scripts/check-ds.mjs`) fails on
  hard-coded colors and fixed inline styles. Documented in `CONTRIBUTING.md`.

Creating a second system would have duplicated this. The chevron fix below was
therefore made **inside** the existing system, at the one layer every dropdown
inherits from.

## 2. What was wrong

Inventory (verified by grep, excluding `node_modules/`, `dist/`, `macos/`,
`.astro/`): **63 native `<select>` elements in 37 files** — 47 in
`packages/tools/src/tools/impl/`, 16 in `packages/tools/src/flows/impl/`, 1 in
the design-system preview (`design-system/preview/src/main.tsx:85`). Plus two
hand-rolled dropdowns: the language picker
(`src/components/LanguagePicker.astro`) and the mobile side-panel toggle
(`design-system/components/SidePanel.tsx:42`).

Findings:

1. **No custom chevron existed anywhere.** No `appearance: none`, no chevron
   data-URI, no `chevron-down` icon — only `chevron-left` / `chevron-right`
   (`packages/tools/src/lib/icons.ts:27-28,120-121`). Every `<select>` showed
   the browser/OS arrow: shape, size, colour and vertical alignment all vary
   by browser and platform, and none of it is ink/square like the rest of the
   Swiss Blocks UI.
2. **Text ran under the arrow.** The shared input rule set
   `padding: 0.45rem 0.65rem` on all controls
   (`packages/tools/src/styles/components.css:25-28`); 0.65rem of right
   clearance is not enough for the native arrow on long option labels.
3. **The language picker had no indicator at all** — a globe icon and a label,
   with the native details marker hidden
   (`src/styles/site.css:183-184`), so nothing showed it was a menu.
4. **The mobile side-panel toggle used `+` / `−` text**, inconsistent with
   every other disclosure affordance.

FAQ `<details>` summaries and in-tool accordions (`api-code-export`,
`ai-settings`, `mcp-more`) are accordions, not dropdown menus; they were left
alone. The JSON viewer's `▸`/`▾` markers
(`packages/tools/src/styles/components.css:332-333`) were also left alone.

## 3. Fix applied

One chevron, defined once, inherited everywhere:

- `packages/tools/src/styles/components.css:30-44` — `select` gets
  `appearance: none`, a 16px chevron (24px viewBox, path `M6 9l6 6 6-6`,
  2.25px stroke, round caps/joins) as a background image, anchored
  `right 0.65rem center`, and `padding-right: 2.25rem` so long labels never
  run under it. `appearance: none` only removes the trigger arrow; the native
  popup (keyboard, touch, screen-reader behaviour) is untouched. Light and
  `[data-scheme='dark']` variants use the theme's text ink (`#16161d` /
  `#ececf3`); `select:disabled` mutes the label.
- `design-system/components.css:26-35` — same geometry, recolored to TinyBench
  ink (`#111111` / `#f2f2ec`) so the site and the design-system preview match
  the shell exactly. Only the stroke changes.
- `packages/tools/src/lib/icons.ts:29,125` — added `chevron-down` /
  `chevronDown` so future custom dropdowns use the same geometry instead of
  inventing a third one.
- `src/components/LanguagePicker.astro:16` + `src/styles/site.css:184-185` —
  chevron added to the summary; rotates 180° while `[open]`.
- `design-system/components/SidePanel.tsx:43` +
  `design-system/components.css:74` — `+`/`−` replaced by the same chevron,
  rotated 180° when the list is shown.
- `design-system/README.md` — dropdown rule documented under "Shell
  components" so the pattern is discoverable.

No tool, flow or page markup changed: all 63 selects pick up the fix from the
shared stylesheet.

## 4. Verification

- `npm run check:ds` — passes.
- `npm run typecheck:tools` — passes.
- Root `npm run typecheck` — no errors outside the untracked `macos/` build
  tree (pre-existing generated Tauri assets); none in any file touched here.
- Data-URI check: all four chevron URLs decode to valid `<svg>` documents.
- Select inventory unchanged: still 63 `<select>` elements.
- Screenshots (Playwright/Chromium, design-system preview, 2× scale): before
  (`docs/screenshots/chevrons-before/`) and after
  (`docs/screenshots/chevrons-after/`) for the reference-page select in light
  and dark and a real tool with long labels (time-zone converter). Computed
  style confirms the change: before `appearance: auto`, `padding-right:
  10.4px`, no background image; after `appearance: none`, `padding-right:
  36px`, chevron background image. Attached to issue #113.
- Not run: a full browser pass (`npm run build && npm test`) — heavy, and the
  change is a single shared stylesheet rule plus two indicators. The issue
  filed from this report asks for that visual check in light and dark, on
  desktop and mobile, before merge.

## 5. Follow-up

- Visual check in the design-system preview (`npm run dev:ds`) and on a few
  tool pages with long option labels (e.g. time zones, voices).
- If a future tool needs a custom (non-native) dropdown, use the
  `chevron-down` icon and this rotation behaviour; do not reintroduce
  OS-dependent arrows or `+`/`−` text.
