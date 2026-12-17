#!/usr/bin/env node
// How many times the self-host image has been downloaded, for the count next to "Self-host TinyBench".
// GitHub's packages API has no download count, so this reads the "Total downloads" number from the
// package's public page (its title attribute holds the exact number; the text shortens it, like "1.2K").
// It runs at build time only: visitors' browsers never ask GitHub for anything. If GitHub can't be
// reached or the page changes, the last count in src/data/docker-downloads.json stays and the build goes on.
import { readFileSync, writeFileSync } from 'node:fs';

const PAGE = 'https://github.com/techeretic/TinyBench.Tools/pkgs/container/tinybench';
const FILE = new URL('../src/data/docker-downloads.json', import.meta.url);

/** The exact total from the package page's HTML, or null if it isn't there. */
export function parseDownloads(html) {
  const m = html.match(/Total downloads<\/span>\s*<h3[^>]*\btitle="(\d+)"/);
  return m ? Number(m[1]) : null;
}

async function main() {
  const old = JSON.parse(readFileSync(FILE, 'utf8'));
  try {
    const r = await fetch(PAGE, { signal: AbortSignal.timeout(15000) });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const count = parseDownloads(await r.text());
    if (count === null) throw new Error('no "Total downloads" on the page');
    // The total only grows. A smaller number means the page showed something else: keep the old one.
    if (count < old.count) throw new Error(`${count} is less than the saved ${old.count}`);
    writeFileSync(FILE, `${JSON.stringify({ count, checked: new Date().toISOString().slice(0, 10) }, null, 2)}\n`);
    console.log(`Docker image downloads: ${count}`);
  } catch (e) {
    console.warn(`Docker image downloads: kept ${old.count} from ${old.checked} (${e.message})`);
  }
}

if (import.meta.url === `file://${process.argv[1]}`) await main();
