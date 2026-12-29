#!/usr/bin/env node
// Which tools need a one-time download before they work offline (#21).
//
// The offline copy (scripts/build-sw.mjs) saves the whole site except a few large files that are
// fetched the first time a tool needs them: AI models, the on-device AI engine, text recognition,
// the AVIF, HEIC and RAW codecs, and PDF encryption. This reads the library's import graph and
// lists the tools that can reach one of those. Every such tool must say so with `offline` in the
// registry, and no other tool may: tests/site.spec.ts runs check() and fails on any difference.
//
// Left out on purpose: PDF fonts for non-Latin text and pdf.js character maps, which only some PDFs
// need. Every PDF tool would otherwise count, and the tool works offline for most files.
//
//   node scripts/offline-tiers.mjs     # print each tool's tier and any mismatch
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { readdirSync } from 'node:fs';
import { LIB_SRC, ROOT, reach, toolDeps } from './import-graph.mjs';

/** Code that fetches a file the offline copy doesn't hold until first use. */
export const ENGINES = [
  [/vendor\/ort\//, 'the on-device AI engine'],
  [/ai-catalog/, 'AI models'],
  [/vendor\/tesseract\//, 'text recognition'],
  [/vendor\/(heif|libraw)\//, 'the HEIC and RAW decoders'],
  [/vendor\/avif\//, 'the AVIF encoder'],
  [/new Worker\(assetUrl\(['"]qpdf-worker/, 'PDF encryption'],
];

const text = new Map();
const read = (f) => {
  if (!text.has(f)) { try { text.set(f, readFileSync(join(ROOT, f), 'utf8')); } catch { text.set(f, ''); } }
  return text.get(f);
};

/** slug -> the engines its code can reach (tools only; the playground's self-test is left out). */
export function engineUse() {
  const out = new Map();
  for (const [slug, files] of toolDeps) {
    if (slug === 'ai-selftest') continue;
    const hits = new Set();
    for (const f of files) for (const [re, name] of ENGINES) if (re.test(read(f))) hits.add(name);
    out.set(slug, [...hits]);
  }
  return out;
}

/** Flows (#53) have steps from several tools, so one can reach what its tools reach: slug -> engines. */
export function flowEngineUse() {
  const dir = `${LIB_SRC}/flows/impl/`;
  const out = new Map();
  for (const n of readdirSync(join(ROOT, dir)).filter((x) => x.endsWith('.tsx'))) {
    const hits = new Set();
    for (const f of reach([dir + n], { intoTools: false })) for (const [re, name] of ENGINES) if (re.test(read(f))) hits.add(name);
    out.set(n.slice(0, -'.tsx'.length), [...hits]);
  }
  return out;
}

/** The same check for flows: a flow with a step that needs a first-use download says so, and no other does. */
export function checkFlows(flows) {
  const use = flowEngineUse();
  const problems = [];
  for (const f of flows.filter((x) => x.status === 'live')) {
    const reaches = use.get(f.slug) ?? [];
    if (reaches.length && !f.offline) problems.push(`flow ${f.slug} reaches ${reaches.join(', ')} but has no \`offline\` in the registry`);
    if (!reaches.length && f.offline) problems.push(`flow ${f.slug} has \`offline\` in the registry but its code reaches no first-use download`);
  }
  return problems;
}

/** Differences between the registry's `offline` marks and the import graph, as readable lines. */
export function check(tools) {
  const use = engineUse();
  const problems = [];
  for (const t of tools) {
    const reaches = use.get(t.slug) ?? [];
    if (reaches.length && !t.offline) problems.push(`${t.slug} reaches ${reaches.join(', ')} but has no \`offline\` in the registry`);
    if (!reaches.length && t.offline) problems.push(`${t.slug} has \`offline\` in the registry but its code reaches no first-use download`);
  }
  return problems;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const { tools, offlineNotes } = await import(join(ROOT, 'packages/tools/src/tools/registry.js'));
  const use = engineUse();
  for (const t of tools) {
    const tier = t.network ? 'needs a connection' : t.offline ? offlineNotes[t.offline.note] : 'offline';
    if (t.network || t.offline) console.log(`${t.slug.padEnd(22)} ${tier}  [${(use.get(t.slug) ?? []).join(', ')}]`);
  }
  const { flows } = await import(join(ROOT, 'packages/tools/src/flows/registry.js'));
  for (const [slug, reaches] of flowEngineUse()) if (reaches.length) console.log(`flow ${slug.padEnd(17)} [${reaches.join(', ')}]`);
  const problems = [...check(tools), ...checkFlows(flows)];
  for (const p of problems) console.error('✘ ' + p);
  process.exit(problems.length ? 1 : 0);
}
