#!/usr/bin/env node
// Run only the browser tests a change can affect.
//
//   node scripts/test-changed.mjs                # local: changes not yet on the upstream branch, plus uncommitted and new files
//   node scripts/test-changed.mjs --base <ref>   # changes since <ref> (CI passes the previous commit or the PR base)
//   node scripts/test-changed.mjs --all          # everything (CI does this on the daily run and on manual runs)
//   node scripts/test-changed.mjs --dry          # print the plan, run nothing
//   --head <ref>        with --base: compare two commits, leaving out uncommitted files
//   --suite tools|site    only one suite        --no-build    skip the builds (CI builds in its own steps)
//
// How it decides, per suite (the tools library in packages/tools, and the site at the root):
// - It reads the import graph of packages/tools/src. A change to a tool's file, or to a file only
//   some tools import (a lib, a worker, a component), selects just those tools. A change to anything
//   the shell uses (registry, loaders, styles, files the site imports) or that the graph can't place
//   selects the whole suite.
// - Selected tools run their own spec files, the accessibility scan and the site's per-tool checks,
//   limited to those tools through TB_TOOLS (see selected() in each tests/helpers.ts).
// - A changed spec file runs itself. Docs (*.md, docs/, LICENSE, NOTICE) run nothing. Anything else
//   at the site level runs the whole site suite.
// When unsure it runs more, never less. The daily CI run tests everything, so a miss shows up there.
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, extname, join, relative, resolve } from 'node:path';

const ROOT = resolve(dirname(new URL(import.meta.url).pathname), '..');
const LIB = 'packages/tools';
const LIB_SRC = `${LIB}/src`;
const IMPL = `${LIB_SRC}/tools/impl/`;

const args = process.argv.slice(2);
const flag = (n) => args.includes(n);
const opt = (n) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : undefined; };
const DRY = flag('--dry');
const SUITES = opt('--suite') ? [opt('--suite')] : ['tools', 'site'];
const git = (...a) => execFileSync('git', a, { cwd: ROOT, encoding: 'utf8' }).trim();

// ---------- what changed ----------
let DIFF_BASE, DIFF_HEAD; // kept for registryEntries()
function changedFiles() {
  if (flag('--all')) return null;
  let base = opt('--base');
  if (base && /^0+$/.test(base)) return null; // a new branch: no previous commit to compare with
  try {
    if (!base) {
      let upstream;
      try { upstream = git('rev-parse', '--abbrev-ref', '@{u}'); } catch { upstream = 'origin/main'; }
      base = git('merge-base', 'HEAD', upstream);
    }
    const head = opt('--head');
    DIFF_BASE = base; DIFF_HEAD = head;
    const files = new Set(head
      ? git('diff', '--name-only', base, head).split('\n')
      : [
        ...git('diff', '--name-only', base).split('\n'), // committed since base, plus staged and unstaged
        ...git('ls-files', '--others', '--exclude-standard').split('\n'),
      ]);
    files.delete('');
    return [...files];
  } catch (e) {
    console.log(`test-changed: can't compare with ${base ?? 'the upstream branch'} (${e.message.split('\n')[0]}); running everything.`);
    return null;
  }
}

// ---------- the library's import graph ----------
const CODE = /\.(tsx?|jsx?|mjs)$/;
function walk(dir, out = []) {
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
function resolveSpec(from, spec) {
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
const BARREL = `${LIB_SRC}/index.ts`;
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
function deps(file) {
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
function reach(roots, { intoTools }) {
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
const SELFTEST = `${LIB}/playground/src/ai-selftest.tsx`;
const toolFiles = readdirSync(join(ROOT, IMPL)).filter((n) => n.endsWith('.tsx')).map((n) => IMPL + n);
const slugOf = (f) => (f === SELFTEST ? 'ai-selftest' : f.slice(IMPL.length, -'.tsx'.length));
const UNITS = new Set([...toolFiles, SELFTEST]);
const toolDeps = new Map([...UNITS].map((f) => [slugOf(f), reach([f], { intoTools: false })]));
// The library's shell: what every tool page loads, and the playground around it.
const LIB_SHELL_FILES = [`${LIB_SRC}/tools/Tool.tsx`, `${LIB_SRC}/tools/loaders.ts`, `${LIB_SRC}/tools/registry.js`, `${LIB_SRC}/config.ts`, ...walk(`${LIB}/playground`).filter((f) => f !== SELFTEST)];
const libShell = reach(LIB_SHELL_FILES.filter((f) => existsSync(join(ROOT, f))), { intoTools: false });
// What the site itself imports from the library.
const siteShell = reach([...walk('src'), ...walk('design-system/components')], { intoTools: false });

// A change inside tool entries of the registry: the slugs of those entries, or null if any changed
// line is outside an entry (shared FAQ text, categories, exports) or adds/removes a tool.
const REGISTRY = `${LIB_SRC}/tools/registry.js`;
function registryEntries() {
  try {
    const range = DIFF_HEAD ? [DIFF_BASE, DIFF_HEAD] : [DIFF_BASE];
    const diff = git('diff', '-U0', ...range, '--', REGISTRY);
    const text = DIFF_HEAD ? git('show', `${DIFF_HEAD}:${REGISTRY}`) : readFileSync(join(ROOT, REGISTRY), 'utf8');
    const lines = text.split('\n');
    if (/^[-+]\s+slug: /m.test(diff)) return null; // a tool added, removed or renamed
    const slugs = new Set();
    for (const m of diff.matchAll(/^@@ -\d+(?:,\d+)? \+(\d+)(?:,(\d+))? @@/gm)) {
      const start = Number(m[1]);
      const count = m[2] === undefined ? 1 : Number(m[2]);
      for (let n = Math.max(start, 1); n <= start + Math.max(count, 1) - 1; n++) {
        let i = n - 1; // 0-based; walk up to the entry's slug line
        let slug = null;
        for (let j = i; j >= 0; j--) {
          if (j < i && /^  \}/.test(lines[j])) break; // passed the end of an earlier entry
          const s = /^    slug: '([^']+)'/.exec(lines[j]);
          if (s) { if (/^  \{\s*$/.test(lines[j - 1] ?? '')) slug = s[1]; break; }
        }
        if (!slug) return null;
        slugs.add(slug);
      }
    }
    return slugs.size ? slugs : null;
  } catch {
    return null;
  }
}

/** A .ts or .d.ts file with only types and interfaces in it changes nothing at runtime. */
function typesOnly(f) {
  if (!/\.ts$/.test(f) || !existsSync(join(ROOT, f))) return false;
  const code = readFileSync(join(ROOT, f), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
  return !/^\s*(export\s+)?(default\b|const\b|let\b|var\b|function\b|async\b|class\b|enum\b|\{|\*)|^\s*export\s*\{|^\s*export\s*\*|^\s*import\s+(?!type\b)/m.test(code);
}

// ---------- the plan ----------
const DOCS = (f) => /\.md$/i.test(f) || /^(docs|packages\/tools\/docs)\//.test(f) || /^(LICENSE|NOTICE)/.test(f) || f === '.gitignore';
// Only the container image's own workflow tests these.
const DOCKER_ONLY = (f) => f === 'Dockerfile' || f === 'docker-compose.yml' || f.startsWith('docker/') || f.startsWith('tests/selfhost/') || f === '.dockerignore';

function plan(changed) {
  const all = { tools: { all: true }, site: { all: true } };
  if (!changed) return all;
  const p = { tools: { all: false, slugs: new Set(), specs: new Set() }, site: { all: false, slugs: new Set(), specs: new Set() } };
  const why = [];
  for (const f of changed) {
    if (DOCS(f) || DOCKER_ONLY(f)) continue;
    if (f.startsWith(`${LIB}/`)) {
      if (/^packages\/tools\/tests\/[^/]+\.spec\.ts$/.test(f)) { p.tools.specs.add(f); continue; }
      if (f === `${LIB}/scripts/check-ds.mjs`) continue; // a check of its own, not a test input
      if (f.startsWith(IMPL) && f.endsWith('.tsx')) {
        if (!existsSync(join(ROOT, f))) { p.tools.all = p.site.all = true; why.push(`${f} removed`); continue; }
        p.tools.slugs.add(slugOf(f)); p.site.slugs.add(slugOf(f)); continue;
      }
      if (typesOnly(f)) continue; // no runtime code: the type check covers it
      if (f === REGISTRY) {
        const entries = registryEntries();
        if (entries) {
          // Tool metadata only: those tools' library tests; the site shows the registry everywhere.
          entries.forEach((s) => p.tools.slugs.add(s));
          p.site.all = true; why.push(`${f}: tool entries (${[...entries].join(', ')}) feed every site page`);
          continue;
        }
      }
      if (f.startsWith(`${LIB_SRC}/`)) {
        const users = [...toolDeps].filter(([, d]) => d.has(f)).map(([s]) => s);
        if (libShell.has(f) || !users.length) { p.tools.all = true; why.push(`${f}: used by the library shell`); }
        else users.forEach((s) => p.tools.slugs.add(s));
        if (siteShell.has(f)) { p.site.all = true; why.push(`${f}: used by the site`); }
        else users.filter((s) => s !== 'ai-selftest').forEach((s) => p.site.slugs.add(s));
        if (!users.length && !libShell.has(f) && !siteShell.has(f)) { p.site.all = true; why.push(`${f}: not placed in the import graph`); }
        continue;
      }
      // Tests' helpers, fixtures, config, package files, the playground, bin/: the whole library suite.
      p.tools.all = true; why.push(`${f}: library setup`);
      if (f.startsWith(`${LIB}/bin/`) || f === `${LIB}/package.json`) { p.site.all = true; }
      continue;
    }
    if (/^tests\/[^/]+\.spec\.ts$/.test(f) || f === 'tests/top10/top10.spec.ts') { p.site.specs.add(f); continue; }
    if (f.startsWith('design-system/preview/') || f.startsWith('.github/') && !f.startsWith('.github/workflows/')) continue;
    // Anything else at the site level (pages, components, styles, scripts, public/, config, lockfile).
    p.site.all = true; why.push(`${f}: site`);
    if (f === 'package.json' || f === 'package-lock.json' || f.startsWith('.github/workflows/')) p.tools.all = true;
  }
  p.why = why;
  return p;
}

// Specs in the library that open one of the tools. A spec that opens tools through a variable
// (a list of slugs) counts if it names the slug anywhere; otherwise only openTool(page, 'slug'),
// a /slug/ path or the spec's own name count, so a slug that is also a common word ('base64')
// doesn't select every spec that uses the word.
function libSpecsFor(slugs) {
  const dir = `${LIB}/tests`;
  const out = new Set();
  for (const name of readdirSync(join(ROOT, dir)).filter((n) => n.endsWith('.spec.ts'))) {
    const text = readFileSync(join(ROOT, dir, name), 'utf8');
    const dynamic = /openTool\(page,\s*[A-Za-z_$]/.test(text);
    const hit = (s) => name === `${s}.spec.ts` || text.includes(`/${s}/`) || new RegExp(`openTool\\(page,\\s*['"\`]${s}['"\`]`).test(text)
      || (dynamic && (text.includes(`'${s}'`) || text.includes(`"${s}"`)));
    if ([...slugs].some(hit)) out.add(`${dir}/${name}`);
  }
  out.add(`${dir}/a11y.spec.ts`); // limited to the tools by TB_TOOLS
  out.add(`${dir}/smoke.spec.ts`);
  return out;
}

// ---------- run ----------
const changed = changedFiles();
const P = plan(changed);
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const runs = [];

if (SUITES.includes('tools')) {
  const t = P.tools;
  if (t.all) runs.push({ suite: 'tools', label: 'library: every test', cwd: LIB, cmd: ['npx', 'playwright', 'test'] });
  else {
    const specs = new Set([...t.specs, ...(t.slugs.size ? libSpecsFor(t.slugs) : [])]);
    if (specs.size) runs.push({
      suite: 'tools', label: `library: ${specs.size} spec files${t.slugs.size ? ` for ${[...t.slugs].join(', ')}` : ''}`, cwd: LIB,
      cmd: ['npx', 'playwright', 'test', ...[...specs].map((s) => relative(LIB, s))],
      env: t.slugs.size ? { TB_TOOLS: [...t.slugs].join(',') } : {},
    });
  }
}
if (SUITES.includes('site')) {
  const s = P.site;
  // The top 10 tools again from a fresh browser that has gone offline (#19).
  const top10 = new Set([...readFileSync(join(ROOT, 'tests/top10/top10.spec.ts'), 'utf8').matchAll(/test\(['`]([a-z0-9-]+):/g)].map((m) => m[1]));
  const offline = (grep) => ({ suite: 'site', label: `site: top-10 tools offline${grep ? ` (${grep.join(', ')})` : ''}`, cwd: '.', env: { TB_OFFLINE: '1' },
    cmd: ['npx', 'playwright', 'test', '--project=chromium', 'tests/top10', ...(grep ? ['--grep', `\\b(${grep.map(esc).join('|')})\\b`] : [])] });
  if (s.all) runs.push({ suite: 'site', label: 'site: every test', cwd: '.', cmd: ['npx', 'playwright', 'test', '--project=chromium'] }, offline());
  else {
    const hit = [...s.slugs].filter((x) => top10.has(x));
    if (hit.length || s.specs.has('tests/top10/top10.spec.ts')) runs.push(offline(s.specs.has('tests/top10/top10.spec.ts') ? null : hit));
    if (s.slugs.size) runs.push({
      suite: 'site', label: `site: per-tool checks for ${[...s.slugs].join(', ')}`, cwd: '.',
      cmd: ['npx', 'playwright', 'test', '--project=chromium', 'tests/site.spec.ts', 'tests/launch.spec.ts', 'tests/top10', '--grep', `every tool page|\\b(${[...s.slugs].map(esc).join('|')})\\b`],
      env: { TB_TOOLS: [...s.slugs].join(',') },
    });
    if (s.specs.size) runs.push({ suite: 'site', label: `site: changed specs`, cwd: '.', cmd: ['npx', 'playwright', 'test', '--project=chromium', ...s.specs] });
  }
}

console.log(changed ? `test-changed: ${changed.length} changed file(s).` : 'test-changed: running everything.');
for (const w of P.why ?? []) console.log(`  all of a suite because ${w}`);
if (!runs.length) { console.log('test-changed: no tests affected.'); process.exit(0); }
for (const r of runs) console.log(`  ${r.label}${r.env?.TB_TOOLS ? `  (TB_TOOLS=${r.env.TB_TOOLS})` : ''}`);
if (DRY) process.exit(0);

const sh = (cmd, cwd, env = {}) => {
  const res = spawnSync(cmd[0], cmd.slice(1), { cwd: join(ROOT, cwd), stdio: 'inherit', env: { ...process.env, ...env } });
  return res.status ?? 1;
};
if (!flag('--no-build')) {
  if (runs.some((r) => r.suite === 'tools') && sh(['npm', 'run', 'build:tools'], '.')) process.exit(1);
  if (runs.some((r) => r.suite === 'site') && sh(['npm', 'run', 'build'], '.')) process.exit(1);
}
let failed = 0;
for (const r of runs) {
  console.log(`\n▶ ${r.label}`);
  if (sh(r.cmd, r.cwd, r.env)) failed++;
}
process.exit(failed ? 1 : 0);
