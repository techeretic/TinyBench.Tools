// Summarize & Rewrite (TOOL-113). The on-device path runs the 7 KB scripted stand-in model
// (tests/assets/llm-double, always says "Found it.") through the real worker; the provider path
// talks to a mocked OpenAI-compatible endpoint, so the prompts, splitting and diff can be checked.
import AxeBuilder from '@axe-core/playwright';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { Page, Route } from '@playwright/test';
import { PDFDocument, StandardFonts } from 'pdf-lib';
import { test, expect, openTool } from './helpers';
import { ACTIONS, action, maxTokens, promptFor, split, tidy, words } from '../src/lib/rewrite';
import { diffWords } from '../src/lib/diff';

const asset = (p: string) => fileURLToPath(new URL(`./assets/${p}`, import.meta.url));

async function seedDouble(page: Page) {
  const files: Record<string, number[]> = {};
  for (const f of ['model.onnx', 'config.json', 'generation_config.json', 'tokenizer.json']) files[f] = Array.from(readFileSync(asset(`llm-double/${f}`)));
  await page.evaluate(async (files) => {
    const root = await (await navigator.storage.getDirectory()).getDirectoryHandle('ai-models', { create: true });
    const dir = await root.getDirectoryHandle('ask-small-v1', { create: true });
    const put = async (name: string, bytes: Uint8Array) => { const w = await (await dir.getFileHandle(name, { create: true })).createWritable(); await w.write(bytes as BlobPart); await w.close(); };
    await put('onnx__model_q4f16.onnx', new Uint8Array(files['model.onnx']));
    for (const f of ['config.json', 'generation_config.json', 'tokenizer.json']) await put(f, new Uint8Array(files[f]));
    await put('meta.json', new TextEncoder().encode(JSON.stringify({ id: 'ask-small-v1', name: 'small language model', bytes: 1, savedAt: new Date().toISOString() })));
  }, files);
}

const PROVIDER = [{ id: 'p1', name: 'Test server', adapter: 'openai', baseUrl: 'http://localhost:9999/v1', model: 'test-model', keyless: true }];
const sse = (...chunks: string[]) => chunks.map((c) => `data: ${JSON.stringify({ choices: [{ delta: { content: c } }] })}\n\n`).join('') + 'data: [DONE]\n\n';
const reply = (route: Route, ...chunks: string[]) => route.fulfill({ status: 200, headers: { 'content-type': 'text/event-stream', 'access-control-allow-origin': '*' }, body: sse(...chunks) });

async function withProvider(page: Page, answer: (user: string, body: any) => string[] | Promise<string[]>) {
  const bodies: any[] = [];
  await page.route('http://localhost:9999/v1/chat/completions', async (route) => {
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' } });
    const body = JSON.parse(route.request().postData() ?? '{}');
    bodies.push(body);
    const user = body.messages.at(-1).content as string;
    await reply(route, ...(await answer(user, body)));
  });
  await page.addInitScript((p) => localStorage.setItem('pa:ai:profiles', JSON.stringify(p)), PROVIDER);
  return bodies;
}

test('on this device: key points of a pasted text, streamed from the local model', async ({ page }) => {
  test.setTimeout(120_000);
  await openTool(page, 'summarize-rewrite');
  await seedDouble(page);
  await page.reload();
  await expect(page.getByTestId('model-panel')).toHaveAttribute('data-status', 'ready', { timeout: 30_000 });
  await expect(page.getByRole('button', { name: 'Key points' })).toBeDisabled();
  await page.getByRole('button', { name: 'Try a sample' }).click();
  await expect(page.getByText(/1\d\d words/)).toBeVisible();
  await page.getByRole('button', { name: 'Key points' }).click();
  await expect(page.getByTestId('sr-output')).toContainText('Found it.', { timeout: 60_000 });
  await expect(page.getByTestId('sr-info')).toContainText('on this device');
  await expect(page.getByRole('button', { name: 'Copy' })).toBeVisible();
});

test('on this device: Stop while the model is still starting', async ({ page }) => {
  await openTool(page, 'summarize-rewrite');
  await seedDouble(page);
  let start = () => {};
  const waiting = new Promise<void>((asked) => page.route('**/vendor/ort/*.wasm', async (route) => { asked(); await new Promise<void>((r) => { start = r; }); await route.continue(); }));
  await page.reload();
  await expect(page.getByTestId('model-panel')).toHaveAttribute('data-status', 'ready', { timeout: 30_000 });
  await page.getByRole('button', { name: 'Try a sample' }).click();
  await page.getByRole('button', { name: 'Key points' }).click();
  await expect(page.getByText('Starting the model…')).toBeVisible();
  await waiting;
  await page.getByRole('button', { name: 'Stop' }).click();
  start();
  await expect(page.getByRole('button', { name: 'Key points' })).toBeEnabled({ timeout: 30_000 });
  await expect(page.getByTestId('sr-result')).toBeHidden(); // no answer was written
});

test('your provider: grammar fix shown as a word diff; only the text is sent', async ({ page }) => {
  const bodies = await withProvider(page, () => ['Sure! Here is the corrected text:\n\n', 'They’re going to the store tomorrow, ', 'and we’ll meet them there.']);
  await openTool(page, 'summarize-rewrite');
  await expect(page.locator('.dz-sub')).toContainText('Nothing is uploaded');
  await page.getByRole('radio', { name: 'Your AI provider' }).click();
  await expect(page.getByTestId('network-note')).toContainText('localhost:9999');
  await expect(page.getByTestId('provider-warning')).toContainText('runs on your own device');
  await expect(page.locator('.dz-sub')).toContainText('Adding a file sends nothing');
  await page.getByLabel('Your text').fill('Their going to the store tomorow, and we will meet them their.');
  await page.getByRole('button', { name: 'Fix grammar' }).click();
  const diff = page.getByTestId('sr-diff');
  await expect(diff).toBeVisible();
  await expect(diff.locator('del').first()).toHaveText(/Their/);
  await expect(diff.locator('ins').first()).toHaveText(/They’re/);
  await expect(diff).not.toContainText('Sure!'); // the preamble is tidied away
  await expect(page.getByText(/Show changes \(\d+ changes\)/)).toBeVisible();
  await expect(page.getByTestId('sr-info')).toHaveText('By Test server (test-model)');
  expect(bodies).toHaveLength(1);
  const user = bodies[0].messages.at(-1).content;
  expect(user).toMatch(/^Text:\n"""\nTheir going[\s\S]*spelling, grammar and punctuation corrected/);
  expect(user).toContain('Their going to the store tomorow');
  expect(bodies[0].model).toBe('test-model');

  // The clean text, then use it as the new input.
  await page.getByLabel(/Show changes/).uncheck();
  await expect(page.getByTestId('sr-output')).toHaveText('They’re going to the store tomorrow, and we’ll meet them there.');
  await page.getByRole('button', { name: 'Use as the new text' }).click();
  await expect(page.getByLabel('Your text')).toHaveValue('They’re going to the store tomorrow, and we’ll meet them there.');

  // The engine choice is remembered.
  await page.reload();
  await expect(page.getByRole('radio', { name: 'Your AI provider' })).toBeChecked();
});

test('a long document is handled in parts: summaries from each part’s key points, rewrites part by part', async ({ page }) => {
  test.setTimeout(120_000);
  const bodies = await withProvider(page, (user) => {
    if (user.includes('key points of a longer document')) return ['The whole report, in short.'];
    if (user.includes('List the key points')) return [`- point from ${user.match(/Chapter (\d+)/)?.[1] ?? '?'}`];
    return [`Shorter ${user.match(/Chapter (\d+)/)?.[1]}.`];
  });
  await openTool(page, 'summarize-rewrite');
  await page.getByRole('radio', { name: 'Your AI provider' }).click();
  const chapter = (n: number) => `Chapter ${n}. ` + 'The committee reviewed the budget, the timeline and the staffing plan in detail. '.repeat(160);
  const doc = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(chapter).join('\n\n'); // about 20,000 words
  await page.getByLabel('Your text').fill(doc);
  await page.getByRole('button', { name: 'Short summary' }).click();
  await expect(page.getByTestId('sr-output')).toHaveText('The whole report, in short.');
  await expect(page.getByTestId('sr-info')).toContainText(/^2 parts/);
  expect(bodies).toHaveLength(3);
  const final = bodies[2].messages.at(-1).content;
  expect(final).toContain('- point from 1');
  expect(final).toContain('- point from 6');
  expect(final).not.toContain('The committee reviewed'); // only the notes, not the document

  bodies.length = 0;
  await page.getByRole('button', { name: 'Shorter' }).click();
  await expect(page.getByTestId('sr-info')).toContainText(/^2 parts/);
  expect(bodies).toHaveLength(2);
  await page.getByLabel(/Show changes/).uncheck();
  await expect(page.getByTestId('sr-output')).toContainText('Shorter 1.');
  await expect(page.getByTestId('sr-output')).toContainText('Shorter 6.');
});

test('stop a slow answer; read text from a PDF', async ({ page }) => {
  let release = () => {};
  await page.route('http://localhost:9999/v1/chat/completions', async (route) => {
    await new Promise<void>((r) => { release = r; });
    await reply(route, 'late');
  });
  await page.addInitScript((p) => localStorage.setItem('pa:ai:profiles', JSON.stringify(p)), PROVIDER);
  await openTool(page, 'summarize-rewrite');
  await page.getByRole('radio', { name: 'Your AI provider' }).click();

  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  pdf.addPage([612, 792]).drawText('Quarterly results: revenue grew 12 percent.', { x: 50, y: 700, size: 12, font });
  pdf.addPage([612, 792]).drawText('Next steps: hire two engineers by March.', { x: 50, y: 700, size: 12, font });
  await page.locator('.dropzone input[type=file]').setInputFiles({ name: 'q3.pdf', mimeType: 'application/pdf', buffer: Buffer.from(await pdf.save()) });
  await expect(page.getByLabel('Your text')).toHaveValue(/revenue grew 12 percent[\s\S]*hire two engineers/);
  await expect(page.getByText('Read q3.pdf.')).toBeVisible();

  await page.getByRole('button', { name: 'Action items' }).click();
  await expect(page.getByText('Waiting for the provider…')).toBeVisible();
  await page.getByRole('button', { name: 'Stop' }).click();
  await expect(page.getByTestId('sr-result')).toBeHidden();
  await expect(page.getByRole('button', { name: 'Action items' })).toBeEnabled();
  release();
});

test('splitting, tidying, diffs and budgets', () => {
  const para = (n: number, w: number) => Array.from({ length: w }, (_, i) => `p${n}w${i}`).join(' ') + '.';
  const text = [para(1, 400), para(2, 400), para(3, 900), para(4, 50)].join('\n\n');
  const parts = split(text, 1000);
  expect(parts.map(words)).toEqual([800, 950]);
  expect(split('One. Two. Three.', 1000)).toEqual(['One. Two. Three.']);
  const huge = split(Array.from({ length: 2500 }, (_, i) => `w${i}`).join(' '), 1000);
  expect(huge.map(words)).toEqual([1000, 1000, 500]);
  expect(split('A sentence here. Another one there. And a third.', 4).map(words)).toEqual([3, 3, 3]);

  expect(tidy('Sure! Here is the summary:\n\nThe point.')).toBe('The point.');
  expect(tidy('Here’s a shorter version:\nShort.')).toBe('Short.');
  expect(tidy('"Quoted answer."')).toBe('Quoted answer.');
  expect(tidy('```\ncode\n```')).toBe('code');
  expect(tidy('Fixed text.\n```')).toBe('Fixed text.'); // a stray fence the larger model adds
  expect(tidy('Here is why it matters: costs went up.')).toBe('Here is why it matters: costs went up.');

  const d = diffWords('the quick brown fox', 'the quick red fox jumps');
  expect(d.filter((p) => p.t === '-').map((p) => p.text.trim())).toEqual(['brown']);
  expect(d.filter((p) => p.t === '+').map((p) => p.text.trim()).join(' ')).toContain('red');
  expect(d.map((p) => (p.t === '-' ? '' : p.text)).join('')).toBe('the quick red fox jumps');

  expect(ACTIONS).toHaveLength(10);
  expect(maxTokens(action('tldr'), 'word '.repeat(2000))).toBe(Math.round(60 * 1.4) + 40);
  expect(maxTokens(action('grammar'), 'word '.repeat(5000))).toBe(2000);
  expect(promptFor(action('email'), '  hi  ')).toMatch(/^Text:\n"""\nhi\n"""\n\nTurn the text above into a clear, polite email/);
});

for (const scheme of ['light', 'dark'] as const) {
  test(`accessibility (${scheme})`, async ({ page }) => {
    await withProvider(page, () => ['They’re here.']);
    await page.emulateMedia({ colorScheme: scheme });
    await openTool(page, 'summarize-rewrite');
    await page.evaluate((s) => { document.documentElement.dataset.scheme = s; }, scheme);
    const scan = async () => {
      await page.waitForTimeout(400);
      const v = await new AxeBuilder({ page }).include('.tool-root').withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
      expect(v.violations.map((x) => `${x.id}: ${x.nodes[0]?.target}`)).toEqual([]);
    };
    await scan();
    await page.getByRole('radio', { name: 'Your AI provider' }).click();
    await page.getByLabel('Your text').fill('Their here.');
    await page.getByRole('button', { name: 'Fix grammar' }).click();
    await expect(page.getByTestId('sr-diff')).toBeVisible();
    await scan();
  });
}
