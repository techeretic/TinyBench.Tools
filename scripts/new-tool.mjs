// Starts a new tool (TOOL-154): a working component, its registry entry and a test, so a
// contributor can go from clone to a passing tool and then make it their own.
//
//   npm run new-tool -- <slug> --name "Tool Name" --category <category> [--icon <icon>]
//
// Writes packages/tools/src/tools/impl/<slug>.tsx and packages/tools/tests/<slug>.spec.ts, and
// adds the entry at the end of `tools` in packages/tools/src/tools/registry.js. See CONTRIBUTING.md.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { categories, tools } from '../packages/tools/src/tools/registry.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const lib = join(root, 'packages/tools');
const fail = (msg) => { console.error(`new-tool: ${msg}`); process.exit(1); };

const args = process.argv.slice(2);
const opt = (name) => { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : undefined; };
const slug = args.find((a, i) => !a.startsWith('--') && !args[i - 1]?.startsWith('--'));
const name = opt('name');
const category = opt('category');

const usage = `usage: npm run new-tool -- <slug> --name "Tool Name" --category <${categories.map((c) => c.id).join('|')}> [--icon <icon>]`;
if (!slug || !name || !category) fail(usage);
if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug)) fail(`the slug "${slug}" must be lowercase words joined by hyphens, like "word-counter"`);
if (tools.some((t) => t.slug === slug)) fail(`a tool with the slug "${slug}" already exists`);
const cat = categories.find((c) => c.id === category);
if (!cat) fail(`unknown category "${category}": use one of ${categories.map((c) => c.id).join(', ')}`);

const iconSrc = readFileSync(join(lib, 'src/lib/icons.ts'), 'utf8');
const icons = new Set([...iconSrc.matchAll(/^ {2}(?:'([^']+)'|([A-Za-z][\w]*)):/gm)].map((m) => m[1] ?? m[2]));
const icon = opt('icon') ?? cat.icon;
if (!icons.has(icon)) fail(`unknown icon "${icon}": pick one from packages/tools/src/lib/icons.ts, or add yours there`);

const implFile = join(lib, `src/tools/impl/${slug}.tsx`);
const testFile = join(lib, `tests/${slug}.spec.ts`);
for (const f of [implFile, testFile]) if (existsSync(f)) fail(`${f} already exists`);

const component = name.replace(/[^A-Za-z0-9]+(.)?/g, (_, c) => (c ? c.toUpperCase() : '')).replace(/^./, (c) => c.toUpperCase()).replace(/^(\d)/, 'Tool$1');
const id = slug.split('-').map((w) => w[0]).join('');
const q = (s) => `'${s.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;

// A starting point that already works: text in, a result out, copy. Replace the transform and the UI.
writeFileSync(implFile, `import { useMemo, useState } from 'react';
import { CopyButton, Field, Grid2, Note, Output, Row, Stack } from '../../components/ds';

// TODO: the tool's real work. Keep it a plain function so tests (and you) can reason about it.
function transform(input: string): string {
  return input.toUpperCase();
}

export default function ${component}() {
  const [input, setInput] = useState('Hello from ${name.replace(/'/g, '’')}');
  const output = useMemo(() => transform(input), [input]);

  return (
    <Stack>
      <Grid2>
        <Field label="Input" htmlFor="${id}-in">
          <textarea id="${id}-in" value={input} onChange={(e) => setInput(e.target.value)} />
        </Field>
        <Field label="Result">
          <Output data-testid="${id}-out">{output}</Output>
        </Field>
      </Grid2>
      <Row>
        <CopyButton text={output} />
      </Row>
      <Note>Everything happens in your browser: nothing you type is sent anywhere.</Note>
    </Stack>
  );
}
`);

writeFileSync(testFile, `import { test, expect, openTool } from './helpers';

// TODO: test the tool's main job, including an edge case or two.
test('${slug}: turns the input into the result', async ({ page }) => {
  await openTool(page, '${slug}');
  await page.getByLabel('Input').fill('abc');
  await expect(page.getByTestId('${id}-out')).toHaveText('ABC');
});
`);

const regFile = join(lib, 'src/tools/registry.js');
const reg = readFileSync(regFile, 'utf8');
const start = reg.indexOf('export const tools = [');
const end = reg.indexOf('\n];', start);
if (start < 0 || end < 0) fail('could not find the tools list in registry.js');
const entry = `  {
    slug: ${q(slug)},
    name: ${q(name)},
    icon: ${q(icon)},
    category: ${q(category)},
    // TODO: every line below is shown on the tool page and read by search engines. Plain words.
    summary: 'One short line: what it does.',
    description: 'One or two sentences for search results: what it does, for whom, and that it runs in the browser.',
    keywords: [${q(name.toLowerCase())}],
    howTo: ['First step.', 'Second step.', 'Copy or download the result.'],
    faq: [privacyFaq],
  },`;
writeFileSync(regFile, reg.slice(0, end) + '\n' + entry + reg.slice(end));

console.log(`Created ${name} (${slug}) in ${cat.name}:
  the tool        packages/tools/src/tools/impl/${slug}.tsx
  its entry       packages/tools/src/tools/registry.js (at the end of the list)
  its test        packages/tools/tests/${slug}.spec.ts

Next:
  npm run dev:tools     then open http://localhost:4322/tools/${slug}/
  See CONTRIBUTING.md for the checks to run and what to fill in.`);
