// Third-party notices (TOOL-160): which open-source packages the built site ships, with their
// licences. Generated on every build, so the list can't drift from the code:
//   - a Vite plugin records every npm package that ends up in a browser bundle (page and
//     worker chunks, and assets such as fonts), skipping the server-side prerender build;
//   - packages that `tools-assets` copies into public/vendor (PDF engine, AI runtime, decoders,
//     fonts) are read from tools-assets.mjs itself;
//   - after the build, dist/third-party-licenses.txt gets each package's licence text, and the
//     table on /credits/ is filled in (placeholder in src/pages/credits.astro).
// AI models are credited on /credits/ straight from the model catalog.
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const toolsDir = join(root, 'packages/tools');
const requireTools = createRequire(join(toolsDir, 'package.json'));

// Shared by every plugin instance in this process (page build and worker builds).
const found = (globalThis.__tbThirdParty ??= new Map()); // name -> package directory

const NM = /^(.*[\\/]node_modules[\\/])((?:@[^\\/]+[\\/])?[^\\/]+)/;
function record(id) {
  if (!id) return;
  const m = NM.exec(id.replace(/^\0/, '').split('?')[0]);
  if (!m) return;
  const name = m[2].replace(/\\/g, '/');
  if (!found.has(name)) found.set(name, m[1] + m[2]);
}

/** Vite plugin: add to both `vite.plugins` and `vite.worker.plugins`. */
export function thirdPartyCollector() {
  return {
    name: 'tb-third-party',
    apply: 'build',
    generateBundle(_options, bundle) {
      // Code from the prerender/server build never reaches the browser, but its assets do:
      // Astro processes page CSS (and the fonts it pulls in) in that build.
      const env = this.environment?.name;
      const client = !env || env === 'client';
      for (const out of Object.values(bundle)) {
        if (out.type === 'chunk') { if (client) for (const id of out.moduleIds ?? Object.keys(out.modules ?? {})) record(id); }
        else for (const f of [...(out.originalFileNames ?? []), out.originalFileName]) if (f) record(resolve(root, f));
      }
    },
  };
}

/** Package names that tools-assets copies into public/vendor at build time. */
function vendorPackages() {
  const src = readFileSync(join(toolsDir, 'bin/tools-assets.mjs'), 'utf8')
    + readFileSync(join(toolsDir, 'scripts/build-pdf-fonts.mjs'), 'utf8');
  const names = new Set();
  for (const m of src.matchAll(/(?:pkgDir|require\.resolve)\(\s*['"]((?:@[^/'"]+\/)?[^/'"]+)/g)) names.add(m[1]);
  // build-pdf-fonts reads every Noto family it packs from @fontsource.
  const tools = JSON.parse(readFileSync(join(toolsDir, 'package.json'), 'utf8'));
  for (const d of Object.keys(tools.dependencies ?? {})) if (d.startsWith('@fontsource/noto-sans')) names.add(d);
  return names;
}

function pkgDirOf(name) {
  if (found.has(name)) return found.get(name);
  for (const base of [toolsDir, root]) {
    try { return dirname(createRequire(join(base, 'package.json')).resolve(`${name}/package.json`)); } catch {}
    const d = join(base, 'node_modules', name);
    if (existsSync(join(d, 'package.json'))) return d;
  }
  try { return dirname(requireTools.resolve(`${name}/package.json`)); } catch { return null; }
}

const repoUrl = (p) => {
  let r = typeof p.repository === 'string' ? p.repository : p.repository?.url;
  if (!r) return p.homepage || `https://www.npmjs.com/package/${p.name}`;
  r = r.replace(/^git\+/, '').replace(/\.git$/, '').replace(/^git:\/\//, 'https://').replace(/^ssh:\/\/git@/, 'https://');
  if (/^github:/.test(r)) r = `https://github.com/${r.slice(7)}`;
  if (/^[\w.-]+\/[\w.-]+$/.test(r)) r = `https://github.com/${r}`;
  return r;
};
const licenseOf = (p) => (typeof p.license === 'string' ? p.license
  : p.license?.type ?? (Array.isArray(p.licenses) ? p.licenses.map((l) => l.type ?? l).join(' OR ') : 'see licence text'));

/** Every shipped third-party package: name, version, licence, source link, licence files. */
export function thirdPartyPackages() {
  const names = new Set([...found.keys(), ...vendorPackages()]);
  const list = [];
  for (const name of names) {
    if (name === '@pshetye/tools') continue; // this repo
    const dir = pkgDirOf(name);
    if (!dir) throw new Error(`third-party: can't find package ${name}`);
    const p = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'));
    const files = readdirSync(dir, { withFileTypes: true })
      .filter((e) => e.isFile() && /^(licen[cs]e|copying|notice)/i.test(e.name)).map((e) => e.name);
    const bundledLicenses = join(dir, 'licenses');
    if (existsSync(bundledLicenses)) {
      for (const entry of readdirSync(bundledLicenses, { recursive: true, withFileTypes: true })) {
        if (entry.isFile()) files.push(relative(dir, join(entry.parentPath, entry.name)));
      }
    }
    files.sort();
    list.push({ name, version: p.version, license: licenseOf(p), url: repoUrl(p), dir, files });
  }
  return list.sort((a, b) => a.name.localeCompare(b.name));
}

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

/** After the build: write dist/third-party-licenses.txt and fill the /credits/ table. */
export function writeThirdParty(distDir) {
  if (!found.size) throw new Error('third-party: the bundle collector saw no packages');
  const list = thirdPartyPackages();
  const txt = [
    'TinyBench.Tools: third-party software',
    '',
    'The site and its tools include the open-source packages below. Each keeps its own licence;',
    'TinyBench.Tools itself is under the Functional Source License (FSL-1.1-ALv2). Generated at build time.',
    '',
  ];
  for (const x of list) {
    txt.push('='.repeat(78), `${x.name} ${x.version}`, `Licence: ${x.license}`, `Source: ${x.url}`, '');
    if (!x.files.length) txt.push(`(This package ships no licence file; its package.json declares ${x.license}.)`, '');
    for (const f of x.files) txt.push(`--- ${f} ---`, readFileSync(join(x.dir, f), 'utf8').trim(), '');
  }
  writeFileSync(join(distDir, 'third-party-licenses.txt'), txt.join('\n') + '\n');

  const page = join(distDir, 'credits/index.html');
  const html = readFileSync(page, 'utf8');
  const MARK = '<!--tb:third-party-->';
  if (!html.includes(MARK)) throw new Error('third-party: placeholder missing from /credits/');
  const rows = list.map((x) => `<tr><td><a href="${esc(x.url)}" target="_blank" rel="noopener noreferrer">${esc(x.name)}</a></td><td>${esc(x.version)}</td><td>${esc(x.license)}</td></tr>`).join('');
  writeFileSync(page, html.replace(MARK, `<p>${list.length} packages.</p><div class="tb-credits-table"><table class="list"><thead><tr><th scope="col">Package</th><th scope="col">Version</th><th scope="col">Licence</th></tr></thead><tbody>${rows}</tbody></table></div>`));
  return list.length;
}

/** Astro integration: runs writeThirdParty when the build is done. */
export function thirdParty() {
  return {
    name: 'tb-third-party',
    hooks: {
      'astro:build:done': ({ dir, logger }) => {
        const n = writeThirdParty(fileURLToPath(dir));
        logger.info(`third-party notices: ${n} packages`);
      },
    },
  };
}
