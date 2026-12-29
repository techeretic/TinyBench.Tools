#!/usr/bin/env node
// How complete and correct the translations are (docs/i18n.md).
//
//   npm run translations                        what is done, partly done or out of date, per language
//   npm run translations -- es                  one language, tool by tool
//   npm run translations -- --check             mistakes in message files; fails if there are any
//   npm run translations -- --status             writes docs/translation-status.md; --check says if it's old
//   npm run translations -- --stamp es --as draft [--only merge-pdf,registry:tools.merge-pdf]
//
// --stamp records in status.json what each message was translated from (a hash of the English) and
// who looked at it: draft, checked (by Claude) or reviewed (by a person). When the English changes,
// the hash no longer matches and the message is out of date. Only changed messages are stamped
// again, so one edit doesn't undo a review.
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { LANGUAGES } from '../packages/tools/src/i18n/languages.js';
import { englishTexts } from '../packages/tools/src/i18n/registry.js';
import { tools } from '../packages/tools/src/tools/registry.js';
import { flows } from '../packages/tools/src/flows/registry.js';

const ROOT = resolve(import.meta.dirname, '..');
/** Where message files are: the library's (tools) and the site's (pages). */
export const DIRS = { tools: join(ROOT, 'packages/tools/src/i18n'), site: join(ROOT, 'src/i18n') };
export const STATES = ['draft', 'checked', 'reviewed'];

const hash = (x) => createHash('sha256').update(JSON.stringify(x)).digest('hex').slice(0, 8);
const json = (f) => (existsSync(f) ? JSON.parse(readFileSync(f, 'utf8')) : {});
const isMessage = (x) => typeof x === 'string' || Array.isArray(x) || 'other' in x || 'q' in x;

/** The registry as flat messages: 'tools.merge-pdf.name'. Lists (steps, search words) are one message. */
export function flat(x, path = []) {
  if (path.length && isMessage(x)) return { [path.join('.')]: x };
  return Object.assign({}, ...Object.entries(x).map(([k, v]) => flat(v, [...path, k])));
}

/** English messages: { tools: { 'slug-generator': { key: message } }, site: { about: … } }. */
export async function english() {
  /** @type {Record<'tools' | 'site', Record<string, Record<string, any>>>} */
  const out = { tools: {}, site: {} };
  for (const [place, dir] of Object.entries(DIRS)) {
    for (const f of readdirSync(join(dir, 'en')).sort()) out[place][f.replace(/\.ts$/, '')] = (await import(join(dir, 'en', f))).default;
  }
  out.tools.registry = flat(englishTexts());
  return out;
}

/** A language's messages and status, in the same shape. `dirs` is for tests. */
export function translation(code, dirs = DIRS) {
  /** @type {Record<string, any>} */
  const texts = {};
  /** @type {Record<string, any>} */
  const status = {};
  for (const [place, base] of Object.entries(dirs)) {
    const dir = join(base, code);
    texts[place] = {};
    status[place] = json(join(dir, 'status.json'));
    for (const f of existsSync(dir) ? readdirSync(dir).filter((n) => n.endsWith('.json') && n !== 'status.json').sort() : []) {
      const id = f.replace(/\.json$/, '');
      texts[place][id] = id === 'registry' ? flat(json(join(dir, f))) : json(join(dir, f));
    }
  }
  return { texts, status };
}

/** One message: missing, outdated, or its state. `status` is "draft:1a2b3c4d". */
function stateOf(en, own, status) {
  if (own === undefined) return 'missing';
  const [state, from] = (status ?? '').split(':');
  return from === hash(en) ? state : 'outdated';
}

// ---------- Report ----------

const count = (states) => Object.fromEntries(['missing', 'outdated', ...STATES].map((s) => [s, states.filter((x) => x === s).length]));
function verdict(states) {
  const c = count(states);
  if (c.missing === states.length) return 'not started';
  if (c.missing) return `partly done (${states.length - c.missing} of ${states.length})`;
  if (c.outdated) return `out of date (${c.outdated} of ${states.length})`;
  return STATES.find((s) => c[s]); // as good as its least checked message
}

/** Each page and tool with what its messages are worth. */
export function report(en, { texts, status }) {
  const states = (place, id, keys) => keys.map((k) => stateOf(en[place][id][k], texts[place][id]?.[k], status[place][id]?.[k]));
  const rows = [];
  for (const place of ['site', 'tools']) {
    for (const [id, messages] of Object.entries(en[place])) {
      if (place === 'tools' && (id === 'registry' || [...tools, ...flows].some((t) => t.slug === id))) continue;
      rows.push({ kind: place === 'site' ? 'page' : 'shared', name: id, states: states(place, id, Object.keys(messages)) });
    }
  }
  const registry = Object.keys(en.tools.registry);
  rows.push({ kind: 'shared', name: 'categories, shared questions and offline notes', states: states('tools', 'registry', registry.filter((k) => !/^(tools|flows)\./.test(k))) });
  for (const t of [...tools, ...flows.filter((f) => f.status === 'live')]) {
    const page = states('tools', 'registry', registry.filter((k) => k.startsWith(`tools.${t.slug}.`) || k.startsWith(`flows.${t.slug}.`)));
    const ui = en.tools[t.slug] ? states('tools', t.slug, Object.keys(en.tools[t.slug])) : null;
    rows.push({ kind: 'tool', name: t.slug, states: [...page, ...(ui ?? [])], converted: !!ui });
  }
  return rows.map((r) => ({ ...r, verdict: verdict(r.states) + (r.converted === false ? ', interface has no message file yet' : '') }));
}

// ---------- Check ----------

const strings = (m) => (typeof m === 'string' ? [m] : Array.isArray(m) ? m : Object.values(m));
const marks = (s) => [...s.matchAll(/\{\w+\}|<\/?\w+>/g)].map((m) => m[0]).sort();

/** Mistakes in a language's files, as readable lines. Missing messages aren't mistakes: they stay English. */
export function check(en, code, { texts, status }) {
  const problems = [];
  // Tools with a translated name of two words or more. Messages that mention one must use that name.
  const renamed = tools.flatMap((t) => {
    const own = texts.tools?.registry?.[`tools.${t.slug}.name`];
    return own && own !== t.name && t.name.includes(' ') ? [[t.name, own]] : [];
  });
  const forms = new Intl.PluralRules(code).resolvedOptions().pluralCategories.sort();
  for (const place of Object.keys(texts)) {
    for (const [id, own] of Object.entries(texts[place])) {
      const source = en[place][id];
      const where = (key) => `${code}/${id}.json ${key}`;
      if (!source) { problems.push(`${code}/${id}.json: there is no English file with this name`); continue; }
      for (const [key, m] of Object.entries(own)) {
        const from = source[key];
        if (from === undefined) { problems.push(`${where(key)}: not in the English file`); continue; }
        const kind = (x) => (typeof x === 'string' ? 'text' : Array.isArray(x) ? 'list' : 'q' in x ? 'question' : 'plural');
        if (kind(m) !== kind(from)) { problems.push(`${where(key)}: English has a ${kind(from)} here, this is a ${kind(m)}`); continue; }
        if (strings(m).some((s) => typeof s === 'string' ? !s.trim() : !s.q?.trim() || !s.a?.trim())) { problems.push(`${where(key)}: empty text`); continue; }
        if (kind(m) === 'plural') {
          if (!m.other) problems.push(`${where(key)}: a plural needs "other"`);
          for (const f of Object.keys(m)) if (!forms.includes(f)) problems.push(`${where(key)}: this language has no plural form "${f}" (it has ${forms.join(', ')})`);
        }
        const text = (x) => JSON.stringify(x).toLowerCase();
        for (const [name, own] of renamed) {
          if (key.endsWith('.name') || key.endsWith('.keywords') || !text(from).includes(name.toLowerCase())) continue;
          // Descriptions may say "this tool" instead; a button or an error must give the name.
          if (text(m).includes(name.toLowerCase()) || (id !== 'registry' && !text(m).includes(own.toLowerCase()))) problems.push(`${where(key)}: "${name}" is called "${own}" in this language`);
        }
        if (kind(m) === 'question') { for (const f of ['q', 'a']) if (!m[f]) problems.push(`${where(key)}: no "${f}"`); continue; }
        if (kind(m) === 'list') {
          if (key.endsWith('.faq')) for (const f of m) if (typeof f === 'string' && !(`faq.${f}` in en.tools.registry)) problems.push(`${where(key)}: no shared question "${f}"`);
          continue;
        }
        // A "\n" people are told to type is text, not a line break.
        if (JSON.stringify(from).includes('\\\\n') && !JSON.stringify(m).includes('\\\\n')) problems.push(`${where(key)}: "\\n" has to stay two characters ("\\\\n" in the file)`);
        // {values} and <tags> must be the same. A plural's "one" may leave out the number.
        const want = marks(typeof from === 'string' ? from : from.other);
        for (const [form, s] of typeof m === 'string' ? [['', m]] : Object.entries(m)) {
          const got = marks(s);
          const lost = want.filter((x) => !got.includes(x) && !(x === '{n}' && form && form !== 'other'));
          const extra = got.filter((x) => !want.includes(x));
          if (lost.length) problems.push(`${where(key)}${form && `.${form}`}: ${lost.join(' ')} is missing`);
          if (extra.length) problems.push(`${where(key)}${form && `.${form}`}: ${extra.join(' ')} isn't in the English`);
          if (got.length > want.length && !extra.length) problems.push(`${where(key)}${form && `.${form}`}: a value or tag is used twice`);
        }
      }
    }
    for (const [id, keys] of Object.entries(status[place] ?? {})) for (const [k, v] of Object.entries(keys)) {
      if (!/^(draft|checked|reviewed):[0-9a-f]{8}$/.test(v)) problems.push(`${code}/status.json ${id} ${k}: "${v}" isn't a state and a hash`);
    }
  }
  return problems;
}

// ---------- Stamp ----------

/**
 * New status.json contents. `only`: ids, or id:start-of-key. Better states are kept while the text
 * they cover stays.
 * @param {any} en @param {any} own @param {string} state @param {string[]} [only]
 */
export function stamp(en, { texts, status }, state, only) {
  const picked = (id, key) => !only || only.some((o) => { const [i, k] = o.split(':'); return i === id && (!k || key === k || key.startsWith(`${k}.`)); });
  /** @type {Record<string, any>} */
  const out = {};
  for (const place of Object.keys(texts)) {
    out[place] = {};
    for (const [id, own] of Object.entries(texts[place])) {
      const old = status[place][id] ?? {};
      const next = {};
      for (const key of Object.keys(own)) {
        const from = en[place][id]?.[key];
        if (from === undefined) continue;
        const [was, h] = (old[key] ?? '').split(':');
        const better = h === hash(from) && STATES.indexOf(was) >= STATES.indexOf(state);
        if (!picked(id, key) || better) { if (old[key]) next[key] = old[key]; }
        else next[key] = `${state}:${hash(from)}`;
      }
      if (Object.keys(next).length) out[place][id] = next;
    }
  }
  return out;
}

// ---------- Status page ----------

const STATUS_PAGE = join(ROOT, 'docs/translation-status.md');
/** What is translated, for people on GitHub. */
export function statusPage(en, codes) {
  const names = { 'not started': '', draft: 'translated', checked: 'translated and checked by AI', reviewed: 'reviewed by a person' };
  const body = codes.map((code) => {
    const t = translation(code);
    const rows = report(en, t).map((r) => {
      const c = count(r.states);
      const state = c.missing || r.converted === false ? (c.missing === r.states.length ? 'not started' : 'partly') : STATES.find((s) => r.states.some((x) => x === s || (x === 'outdated' && s === 'draft'))) ?? 'draft';
      return { ...r, state: names[state] ?? 'partly translated' };
    }).filter((r) => r.state);
    const { name } = LANGUAGES.find((l) => l.code === code);
    const live = LANGUAGES.find((l) => l.code === code).live ? '' : ' Not on the site yet.';
    return `## ${name} (\`${code}\`)\n\n${rows.filter((r) => r.state !== 'partly translated' && r.kind === 'tool').length} tools and flows are translated.${live}\n\n| Page or tool | |\n| --- | --- |\n${rows.map((r) => `| ${r.name} | ${r.state} |`).join('\n')}\n`;
  });
  return `# Translation status\n\nWritten by \`npm run translations -- --status\`. Want to help? Start with [the guide](translating.md).\n\n${body.join('\n') || 'No translations yet. Spanish is first ([#69](https://github.com/techeretic/TinyBench.Tools/issues/69)).\n'}`;
}

// ---------- Command line ----------

async function main(args) {
  const opt = (n) => { const i = args.indexOf(n); return i < 0 ? undefined : args[i + 1]; };
  const en = await english();
  const codes = LANGUAGES.map((l) => l.code).filter((c) => c !== 'en' && Object.values(DIRS).some((d) => existsSync(join(d, c))));

  if (args.includes('--stamp')) {
    const code = opt('--stamp'), state = opt('--as');
    if (!codes.includes(code) || !STATES.includes(state)) throw new Error(`Use --stamp <language> --as ${STATES.join('|')}. Languages with files: ${codes.join(', ') || 'none'}.`);
    const next = stamp(en, translation(code), state, opt('--only')?.split(','));
    for (const [place, files] of Object.entries(next)) if (Object.keys(files).length) writeFileSync(join(DIRS[place], code, 'status.json'), `${JSON.stringify(files, null, 2)}\n`);
    return;
  }
  if (args.includes('--status')) { writeFileSync(STATUS_PAGE, statusPage(en, codes)); return; }
  if (args.includes('--check')) {
    const problems = codes.flatMap((c) => check(en, c, translation(c)));
    // Not a mistake: new English text must never wait for this.
    if (readFileSync(STATUS_PAGE, 'utf8') !== statusPage(en, codes)) console.log('docs/translation-status.md is old: run "npm run translations -- --status".');
    for (const p of problems) console.error(`✘ ${p}`);
    console.log(problems.length ? `${problems.length} problems.` : `Translations: no mistakes in ${codes.length} languages.`);
    process.exitCode = problems.length ? 1 : 0;
    return;
  }
  if (!codes.length) console.log('No translations yet. English messages:', Object.values(en).map((p) => Object.keys(p).length).reduce((a, b) => a + b), 'files.');
  const one = args.find((a) => !a.startsWith('-'));
  for (const code of one ? [one] : codes) {
    const rows = report(en, translation(code));
    const all = count(rows.flatMap((r) => r.states));
    const total = Object.values(all).reduce((a, b) => a + b);
    console.log(`\n${code}: ${total - all.missing} of ${total} messages (${all.reviewed} reviewed, ${all.checked} checked, ${all.draft} draft, ${all.outdated} out of date)`);
    const shown = one ? rows : rows.filter((r) => r.verdict !== 'not started' && !r.verdict.startsWith('not started,'));
    for (const r of shown) console.log(`  ${r.kind.padEnd(7)}${r.name.padEnd(28)}${r.verdict}`);
  }
}
if (import.meta.url === `file://${process.argv[1]}`) await main(process.argv.slice(2));
