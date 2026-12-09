// Measures each tool's height once it has loaded, at phone and desktop widths, and writes
// src/data/tool-heights.json. Tool pages reserve that space while the tool's code loads, so
// the "How it works" column and the page don't jump (layout shift, TOOL-95).
// Run against a running preview after a tool's layout changes: npm run measure
// Just some tools (the others keep their numbers): npm run measure -- <slug> [<slug>…]
import { readFileSync, writeFileSync } from 'node:fs';
import { chromium } from '@playwright/test';
import { tools } from '@pshetye/tools/registry';

const BASE = process.env.BASE ?? 'http://localhost:4331';
const only = process.argv.slice(2);
for (const s of only) if (!tools.some((t) => t.slug === s)) throw new Error(`measure: no tool with slug ${s}`);
const FILE = 'src/data/tool-heights.json';
const out = only.length ? JSON.parse(readFileSync(FILE, 'utf8')) : {};
const list = only.length ? tools.filter((t) => only.includes(t.slug)) : tools;
const b = await chromium.launch();
for (const [key, width] of [['phone', 412], ['wide', 1350]]) {
  const p = await b.newPage({ viewport: { width, height: 900 } });
  for (const t of list) {
    await p.goto(`${BASE}/tools/${t.slug}/`, { waitUntil: 'networkidle' });
    await p.locator('.tool-root .tool-loading').waitFor({ state: 'detached' });
    await p.waitForTimeout(200);
    const h = await p.locator('.tool-root').first().evaluate((e) => e.getBoundingClientRect().height);
    // Reserve a little less than measured, so a tool that renders shorter leaves no gap.
    (out[t.slug] ??= {})[key] = Math.floor(h * 0.9);
  }
  await p.close();
}
await b.close();
writeFileSync(FILE, JSON.stringify(out, null, 1) + '\n');
console.log(`measured ${list.length} tool${list.length === 1 ? '' : 's'}`);
