# @pshetye/tools: working notes

The tools library behind prathamesh.tools and TinyBench.Tools. Planning lives in Jira, space TOOL (epic TOOL-74). Decisions: TOOL-77 (npm package; repo made public 2026-12-07), TOOL-79 (ship TS source, token theming, configureTools, games stay in the site), TOOL-80 (releases: tag verified in CI, the user publishes).

## Rules

- **No site names in tool code.** Anything site-specific goes through `toolsConfig()` (`src/config.ts`): siteName, origin, assetBase, href. `grep -r prathamesh src/` must stay empty.
- **Design system only.** Tools use components from `src/components/ds`; colors come from tokens. `npm run check:ds` fails on hard-coded colors and on fixed-value style props in `src/tools/impl`.
- **Runtime files** load through `assetUrl()`, never an absolute `/vendor/...` path.
- **Privacy:** no network calls except in tools whose job is a user-directed request (API Tester, MCP Server Tester, AI Chat), and those show `NetworkNote`.
- **On-device AI** (TOOL-106): models download only when the user presses Download under `ModelPanel`'s notice (what, size, from where, files stay on the device), into OPFS, size and SHA-256 checked. Models live in `src/lib/ai-catalog.js` with plain names (no brand or model-family names in anything users see). Small models are served by the site, large ones by the model hub (decision TOOL-139). ONNX Runtime Web is loaded from `vendor/ort/` at run time, never bundled.
- **No trademarks** in tool names, registry text or keywords. API-format names (e.g. "OpenAI-compatible") are the exception.
- Keep the source layout (`src/components`, `src/lib`, `src/tools/impl`): it mirrors where the code lived in the site, so imports didn't change during the move.

## Gates before pushing

```sh
export PATH=$HOME/.nvm/versions/node/v22.23.5/bin:$PATH   # Node >= 22.23.4 locally
npm run typecheck && npm run check:ds && npm run build && npm test
```

## Releasing

`npm version <patch|minor|major>` then `git push --follow-tags`. The tag runs release.yml (all checks on the tagged commit). **The user publishes** (`npm publish`, passkey 2FA): Claude can't. Ask them once the tag is green, then bump `@pshetye/tools` in each site.

Breaking changes (a tool removed or renamed, an export or config key changed, stored-data format changed) need a major version and the user's OK first.
