// Writes macos/build/tools.json (tools and categories) for the app's menu bar menu.
import { mkdirSync, writeFileSync } from 'node:fs';
import { categories, tools } from '@pshetye/tools/registry';

const out = new URL('../build/tools.json', import.meta.url);
mkdirSync(new URL('.', out), { recursive: true });
writeFileSync(out, JSON.stringify({
  categories: categories.map((c) => ({ id: c.id, name: c.name })),
  tools: tools.map((t) => ({ slug: t.slug, name: t.name, category: t.category })),
}));
console.log(`tools.json: ${tools.length} tools`);
