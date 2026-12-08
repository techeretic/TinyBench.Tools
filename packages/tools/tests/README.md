# Browser tests

Playwright tests that run against the production build of the playground (`vite preview` on port 4322). CI runs them on every push and before every release.

```sh
npm run build                                  # tests use playground/dist, so build first
npx playwright install --only-shell chromium   # once
npm test                                       # all specs
npx playwright test tests/pdf.spec.ts          # one file
npx playwright test -g "contrast"              # by name
```

- `global-setup.ts` generates every fixture (images, PDFs, a JPEG with GPS EXIF) into `tests/.fixtures/`. Nothing binary is checked in.
- `helpers.ts` exports a `test` that fails on any page error or console error, plus download, PDF, zip and image helpers. `allowConsole()` drains expected console errors (e.g. a 4xx in the network tools).
- `smoke.spec.ts` opens every tool in the registry and checks that it renders and has no overflow at 390 px. New tools get covered automatically.
- Each tool family has its own spec (pdf, csv, invoice, media, api-tester, mcp-tester, ai-chat, …).

The sites keep their own page-level tests (navigation, search, settings, themes, offline, games).
