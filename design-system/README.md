# TinyBench design system

**Direction:** Swiss Blocks + the command palette from Command (Jira TOOL-100). Built in TOOL-91.

The tools come from `@pshetye/tools` (this repo, `packages/tools`) and are styled through its token
contract. This folder overrides those tokens and adds the site shell. No tool code changes.

## Principles

1. **Ink for actions, color for identity.** Buttons, links, focus rings, switches and rules are ink
   (`--color-accent` *is* ink). Category color says where you are: blocks, tool bands, the open drawer.
   Red is only for danger and the brand dot.
2. **Square, ruled, flat.** No radii and no soft shadows. 2px rules for structure and controls, 1px for rows.
   The one "lift" is a hard ink offset (`--tb-offset`) on hover.
3. **Big type decorates.** Space Grotesk for display, Inter for reading, Geist Mono for keys and code.
   All are self-hosted, because the site works offline.
4. **Accessible by default.** Every text pair passes WCAG AA in light and dark (`tests/contrast.spec.ts`).
   Touch targets are at least 44px, and motion is short and flat (none under reduced motion).

## Files

| File | What |
|---|---|
| `index.css` | Load this one file: fonts → library tokens → TinyBench tokens → library components → TinyBench components |
| `tokens.css` | Colors (light and dark), category block colors, type, display scale, lines, layout, motion |
| `components.css` | Part 1: library widgets in the TinyBench language. Part 2: shell classes (`tb-*`) |
| `fonts.css` | Self-hosted fonts (OFL-1.1) |
| `components/` | React shell: `CommandPalette`, `SearchButton`, `SidePanel`, `Bento`, `ToolBand`, `scheme.ts` |
| `preview/` | Reference page (`/`) and every tool in the shell (`/tools/<slug>/`); `?scheme=dark` |

## Tokens at a glance

| | Light | Dark |
|---|---|---|
| Ground / surface | `#fafaf7` / `#ffffff` | `#0f0f0d` / `#181816` |
| Ink (text, accent, rules) | `#111111` | `#f2f2ec` |
| Muted text | `#5c5c55` | `#a5a59c` |
| Danger / ok / warn | `#c4321a` / `#08784a` / `#7a5c00` | `#ff7a5c` / `#3ddc8f` / `#ffd23f` |

| Category | Block fill (ink) | Text-safe `--cat` light / dark |
|---|---|---|
| PDF | `#ff4d2e` (ink) | `#c4321a` / `#ff7a5c` |
| Developer | `#2f5bff` (white) | `#2f5bff` / `#8aa2ff` |
| Text | `#ffd23f` (ink) | `#7a5c00` / `#ffd23f` |
| Design | `#ff9ad5` (ink) | `#b02a6f` / `#ff9ad5` |
| Images | `#14b86e` (ink) | `#08784a` / `#3ddc8f` |
| Utilities | `#111111` (paper); dark: `#f2f2ec` (ink) | `#111111` / `#f2f2ec` |
| Security | `#7055ff` (white) | `#6339e8` / `#ab94ff` |
| Media | `#c6f432` (ink) | `#4a6b00` / `#c6f432` |
| AI | `#e7e7e0` (ink); dark: `#3a3a35` (paper) | `#55554f` / `#c9c9c0` |

Display scale (fluid): XL 56→112px (home), L 44→84px (tool titles), M 32→56px (big blocks), S 24→44px (blocks, stats).

## Shell components

- **Header**: `.tb-header`, `.tb-wordmark` + `.tb-dot`, `.tb-nav` (`aria-current="page"` underlines). With
  `.tb-header-row` it stays one row: main links, `.tb-counts` (Docker downloads, GitHub stars), search and one menu.
  On phones the counts take a second row. Without it, the classic header of self-hosted copies.
- **Menu**: `<details class="tb-menu">` with a `.tb-menu-list` of links and buttons as flat rows. For everything that
  isn't a main link; don't add more buttons to the header.
- **Side panel**: `<SidePanel current open href>`. A ruled index; the open category fills with its block color,
  the current tool gets a square marker. On phones it collapses behind "Browse tools".
- **Command palette**: `<CommandPalette href popular>`, opened with ⌘K / Ctrl+K, `/`, or `<SearchButton>`.
  ↑↓ to move, Enter to open, Esc to close. It's a native `<dialog>` with combobox/listbox semantics.
- **Bento**: `<Bento href>`. Category blocks sized by tool count (the two biggest are 2×2, and leftover cells
  widen the next ones). `small`: even blocks with only the name and count.
- **Favorite**: a heart. The star is GitHub's.
- **Tool band**: `<ToolBand tool categoryHref>`. Category color across the top of a tool page.
- **Dropdowns**: native `<select>` only, never a hand-rolled menu. The chevron is one
  16px ink stroke (2.25px, `M6 9l6 6 6-6`, from `chevron-down` in
  `@pshetye/tools/src/lib/icons.ts`) drawn by the shared rule in
  `packages/tools/src/styles/components.css` (ink override in `components.css` above),
  with 2.25rem right padding so long option text never runs under it. Custom dropdowns
  (`LanguagePicker`, the mobile side-panel toggle) use the same chevron and rotate 180°
  while open. The native popup itself is left to the browser.
- **Stats** `.tb-stats > .tb-stat(.ink|.cat)`, **ruled lists** `.tb-ruled`, **arrow links** `.tb-arrow-link`,
  **steps** `.tb-steps`.

## Develop

```sh
npm install
npm run dev:ds        # http://localhost:4330: reference page; /tools/<slug>/ for any tool
npm test              # contrast checks in both schemes
```
