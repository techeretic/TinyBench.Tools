// The copy for one language's self-hosted image (#73), made here from this build. A change to the
// markup that scripts/one-language.mjs doesn't know shows up now, not when a release is built.
// tests/selfhost/language.spec.ts checks the finished images.
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative, resolve } from 'node:path';
import { test, expect } from './helpers';

const ROOT = resolve(import.meta.dirname, '..');
const DIST = join(ROOT, 'dist');
const run = (args: string[], dist = DIST) =>
  execFileSync('node', [join(ROOT, 'scripts/one-language.mjs'), ...args], { encoding: 'utf8', stdio: 'pipe', env: { ...process.env, TB_DIST: relative(ROOT, dist) } });
const slugs = run(['--list']).trim().split('\n');

test('an unknown language is refused before anything is changed', () => {
  expect(() => run(['en'])).toThrow(/not a live language/);
  expect(() => run([])).toThrow(/not a live language/);
});

for (const slug of slugs) {
  test(`${slug}: only this language and English are left`, () => {
    const dist = mkdtempSync(join(tmpdir(), `tb-${slug}-`));
    try {
      cpSync(DIST, dist, { recursive: true, filter: (f) => !/^(models|vendor|og)$/.test(relative(DIST, f)) });
      run([slug], dist); // stops by itself if another language is still in a page
      for (const other of slugs) expect(existsSync(join(dist, other)), other).toBe(other === slug);
      const home = readFileSync(join(dist, 'index.html'), 'utf8');
      expect(home).toContain(`location.replace('/${slug}/'`);
      const sw = readFileSync(join(dist, 'sw.js'), 'utf8');
      expect(sw).toContain(`l === '${slug}'`);
      expect(Object.keys(JSON.parse(/const LANGUAGES = (.*);/.exec(sw)![1]))).toEqual([slug]);
      for (const f of ['index.html', 'sw.js', `${slug}/index.html`]) expect(statSync(join(dist, f)).mtimeMs, f).toBe(0);
    } finally {
      rmSync(dist, { recursive: true });
    }
  });
}
