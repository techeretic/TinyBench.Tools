// The import graph of packages/tools/src, shared by scripts/test-changed.mjs (which tests a change
// can affect) and scripts/offline-tiers.mjs (which tools need a download before they work offline).
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';

export const ROOT = resolve(dirname(new URL(import.meta.url).pathname), '..');
export const LIB = 'packages/tools';
export const LIB_SRC = `${LIB}/src`;
export const IMPL = `${LIB_SRC}/tools/impl/`;

const CODE = /\.(tsx?|jsx?|mjs)$/;
export function walk(dir, out = []) {
  if (!existsSync(join(ROOT, dir))) return out;
  for (const name of readdirSync(join(ROOT, dir))) {
    const p = `${dir}/${name}`;
    if (name === 'node_modules' || name === 'dist' || name.startsWith('.')) continue;
    if (statSync(join(ROOT, p)).isDirectory()) walk(p, out);
    else if (CODE.test(name) || name.endsWith('.astro')) out.push(p);
  }
  return out;
}
const ALIAS = [
  ['@pshetye/tools/lib/', `${LIB_SRC}/lib/`],
  ['@pshetye/tools/components/', `${LIB_SRC}/components/`],
  ['@pshetye/tools/styles/', `${LIB_SRC}/styles/`],
  ['@pshetye/tools/ds', `${LIB_SRC}/components/ds/index`],
  ['@pshetye/tools/registry', `${LIB_SRC}/tools/registry`],
  ['@pshetye/tools/loaders', `${LIB_SRC}/tools/loaders`],
  ['@pshetye/tools/config', `${LIB_SRC}/config`],
  ['@pshetye/tools/Tool', `${LIB_SRC}/tools/Tool`],
  ['@pshetye/tools', `${LIB_SRC}/index`],
];
const EXTS = ['', '.ts', '.tsx', '.js', '.mjs', '.jsx', '/index.ts', '/index.tsx', '/index.js'];
export function resolveSpec(from, spec) {
  spec = spec.split('?')[0];
  let base;
  if (spec.startsWith('.')) base = relative(ROOT, resolve(ROOT, dirname(from), spec));
  else {
    const a = ALIAS.find(([k]) => spec === k || spec.startsWith(k));
    if (!a) return null; // a package from node_modules
    base = a[1] + spec.slice(a[0].length);
  }
  for (const e of EXTS) {
    const p = base + e;
    if (existsSync(join(ROOT, p)) && statSync(join(ROOT, p)).isFile()) return p;
  }
  return null;
}
// Static imports and re-exports (type-only ones change no behaviour), side-effect imports,
// dynamic import() and new URL(..., import.meta.url) for workers.
const STATIC = /\b(import|export)\s+(type\s+)?([^;'"]*?)\s*from\s*['"]([^'"]+)['"]/g;
const BARE = /(?:\bimport\s*\(\s*|^\s*import\s+|new URL\(\s*)['"]([^'"]+)['"]/gm;
export const BARREL = `${LIB_SRC}/index.ts`;
let barrelNames;
/** The barrel re-exports many files; map each exported name to its file, so importing one name doesn't pull in all. */
function barrel() {
  if (barrelNames) return barrelNames;
  barrelNames = new Map();
  const text = readFileSync(join(ROOT, BARREL), 'utf8');
  for (const m of text.matchAll(STATIC)) {
    if (m[1] !== 'export' || m[2]) continue;
    const file = resolveSpec(BARREL, m[4]);
    if (!file) continue;
    const names = m[3].replace(/[{}]/g, '').split(',').map((n) => n.trim()).filter((n) => n && !n.startsWith('type '));
    for (const n of names) barrelNames.set(n.split(/\s+as\s+/).pop().trim(), file);
    if (m[3].trim() === '*') barrelNames.set(`*${file}`, file);
  }
  return barrelNames;
}
const graph = new Map(); // file -> files it imports
export function deps(file) {
  if (graph.has(file)) return graph.get(file);
  const out = new Set();
  graph.set(file, out);
  let text = '';
  try { text = readFileSync(join(ROOT, file), 'utf8'); } catch { return out; }
  for (const m of text.matchAll(STATIC)) {
    if (m[2]) continue; // import type / export type
    const r = resolveSpec(file, m[4]);
    if (!r) continue;
    if (r === BARREL && file !== BARREL && /^\{/.test(m[3].trim())) {
      const b = barrel();
      for (const n of m[3].replace(/[{}]/g, '').split(',').map((x) => x.trim()).filter(Boolean)) {
        if (n.startsWith('type ')) continue;
        const target = b.get(n.split(/\s+as\s+/)[0].trim());
        if (target) out.add(target);
      }
      for (const [k, f] of b) if (k.startsWith('*')) out.add(f);
    } else out.add(r);
  }
  for (const m of text.matchAll(BARE)) {
    const r = resolveSpec(file, m[1]);
    if (r) out.add(r);
  }
  return out;
}
/** Every file reachable from the roots. A tool's own file is a leaf unless it is a root (the shell loads tools lazily). */
export function reach(roots, { intoTools }) {
  const seen = new Set();
  const stack = [...roots];
  while (stack.length) {
    const f = stack.pop();
    if (seen.has(f)) continue;
    seen.add(f);
    if (!intoTools && UNITS.has(f) && !roots.includes(f)) continue;
    stack.push(...deps(f));
  }
  return seen;
}

// Units: each tool, plus the playground's AI self-test page (its specs open /ai-selftest/). The shell
// loads them lazily, so the shell's reach stops at them.
export const SELFTEST = `${LIB}/playground/src/ai-selftest.tsx`;
export const toolFiles = readdirSync(join(ROOT, IMPL)).filter((n) => n.endsWith('.tsx')).map((n) => IMPL + n);
export const slugOf = (f) => (f === SELFTEST ? 'ai-selftest' : f.slice(IMPL.length, -'.tsx'.length));
export const UNITS = new Set([...toolFiles, SELFTEST]);
export const toolDeps = new Map([...UNITS].map((f) => [slugOf(f), reach([f], { intoTools: false })]));
