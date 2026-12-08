// The on-device AI models tools use (TOOL-106). Plain JS, like the tool registry, so
// `tools-assets` (Node) can read it to copy the 'site' models into a site's public folder.
// Types: ModelSpec in ai-models.ts. Each tool ticket adds its model here, with every file's
// exact size and SHA-256 at a pinned revision. Names are plain descriptions: no brand names.
//
// Source rule (decision TOOL-139): under ~50 MB → 'site' (served from the site's own
// domain); larger → 'hub' (the model-hosting service, pinned revision).

/** @type {import('./ai-models').ModelSpec[]} */
export const models = [];
