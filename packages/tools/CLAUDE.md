# @pshetye/tools: working notes

The tools library behind TinyBench.Tools. Since TOOL-140 it lives in the TinyBench.Tools repo at `packages/tools` (npm workspace, imported as `@pshetye/tools`) and is not published to npm. Planning lives in Jira, space TOOL (epic TOOL-74). Decisions: TOOL-77 (npm package; repo made public 2026-12-07), TOOL-79 (ship TS source, token theming, configureTools, games stay in the site), TOOL-80 (releases: tag verified in CI, the user publishes).

## Rules

- **No site names in tool code.** Anything site-specific goes through `toolsConfig()` (`src/config.ts`): siteName, origin, assetBase, href. `grep -r prathamesh src/` must stay empty.
- **Design system only.** Tools use components from `src/components/ds`; colors come from tokens. `npm run check:ds` fails on hard-coded colors and on fixed-value style props in `src/tools/impl`.
- **Runtime files** load through `assetUrl()`, never an absolute `/vendor/...` path.
- **Privacy:** no network calls except in tools whose job is a user-directed request (API Tester, MCP Server Tester, AI Chat), and those show `NetworkNote`.
- **On-device AI** (TOOL-106): models download only when the user presses Download under `ModelPanel`'s notice (what, size, from where, files stay on the device), into OPFS, size and SHA-256 checked. Models live in `src/lib/ai-catalog.js` with plain names (no brand or model-family names in anything users see). Small models are served by the site, large ones by the model hub (decision TOOL-139). ONNX Runtime Web is loaded from `vendor/ort/` at run time, never bundled.
- **No trademarks** in tool names, registry text or keywords. API-format names (e.g. "OpenAI-compatible") are the exception.
- Keep the source layout (`src/components`, `src/lib`, `src/tools/impl`): it mirrors where the code lived in the site, so imports didn't change during the move.

## Gates before pushing

From the TinyBench.Tools repo root:

```sh
export PATH=$HOME/.nvm/versions/node/v22.23.5/bin:$PATH   # Node >= 22.23.4 locally
npm run typecheck:tools && npm run check:ds && npm run build:tools && npm run test:tools
npx astro check && npm run build && npm test               # the site, which uses the library
```

## Shipping

No versions, tags or npm publish (TOOL-140 supersedes TOOL-80). Commit in TinyBench.Tools and push to main: the deploy workflow runs the library and site checks, then deploys. The `version` field in package.json is frozen at 0.5.0 and means nothing.
