// Design-system guardrail: fails the build when UI code hard-codes colors or uses
// retired token names. Raw colors belong in src/styles/tokens.css only.
//
// Allowed: colors that are user data or content (defaults of a color picker, preset
// gradients…), which live in variables, not in style props. If a style prop really
// must carry a literal (e.g. text color computed for a user-chosen swatch), add the
// comment `ds-ok: <reason>` on that line.
//
// Tools (src/tools/impl) may not use style props made only of fixed values: those go in a
// DS component prop (Fixed width…) or a class (src/styles/utilities.css). Dynamic styles are fine.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const COLOR = /#[0-9a-fA-F]{3,8}\b|\brgba?\(|\bhsla?\(/;
const LEGACY = /var\(--(bg|surface|surface-2|border|border-strong|text|text-2|muted|accent|accent-ink|accent-soft|dot|ok|ok-soft|bad|add-bg|del-bg|mark|radius|font|mono)\)/;
const walk = (d) => readdirSync(d).flatMap((f) => { const p = join(d, f); return statSync(p).isDirectory() ? walk(p) : [p]; });

const problems = [];
for (const file of walk('src')) {
  if (!/\.(tsx|astro|css)$/.test(file) || file.endsWith('tokens.css')) continue;
  readFileSync(file, 'utf8').split('\n').forEach((line, i) => {
    const where = `${file}:${i + 1}`;
    if (LEGACY.test(line)) problems.push(`${where}  retired token: ${line.match(LEGACY)[0]} (see tokens.css)`);
    if (line.includes('ds-ok')) return;
    const styled = file.endsWith('.css') || /style=\{\{|style="|style=\{`/.test(line);
    if (styled && COLOR.test(line)) problems.push(`${where}  hard-coded color in a style: ${line.trim().slice(0, 110)}`);
    // Tools: a style prop made only of fixed values belongs in a class or a DS prop (TOOL-34).
    if (file.includes(join('src', 'tools', 'impl'))) {
      for (const m of line.matchAll(/style=\{\{(.*?)\}\}/g)) {
        const rest = m[1].replace(/'[^']*'|"[^"]*"|`[^`$]*`/g, '').replace(/[\w$]+\s*:/g, '');
        if (!/[A-Za-z_$]/.test(rest)) problems.push(`${where}  fixed inline style; use a DS component, prop or a class in utilities.css: ${m[0].slice(0, 90)}`);
      }
    }
  });
}
if (problems.length) {
  console.error(`Design-system check failed (${problems.length}):\n` + problems.map((p) => '  ' + p).join('\n'));
  process.exit(1);
}
console.log('Design-system check passed.');
