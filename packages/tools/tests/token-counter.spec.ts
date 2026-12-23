// Token Counter (TOOL-121). The real tokenizers (five families, 4–10 MB each) were checked
// natively against the reference implementations on 55 documents (prose, code, CSS, JSON, many
// scripts, emoji, whitespace edge cases, long runs, random Unicode; about 115k characters): every
// token id matched, for the two large-model families against the original byte-pair library too,
// and chat-template counts matched for all three template families. Here a 3 KB stand-in
// tokenizer (tests/assets/tok-double) checks the tool, and small hand-made tokenizers check the
// tokenizer features the real ones need.
import AxeBuilder from '@axe-core/playwright';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { Page } from '@playwright/test';
import { test, expect, openTool } from './helpers';
import { Bpe } from '../src/lib/tokenizers';
import { estimateChat, parseMessages, pieces, cost, formatMoney } from '../src/lib/token-count';

const DOUBLE = (f: string) => readFileSync(fileURLToPath(new URL(`./assets/tok-double/${f}`, import.meta.url)), 'utf8');

/** Saves the stand-in as a downloaded tokenizer under each of `ids`. */
async function seed(page: Page, ids: string[]) {
  await page.evaluate(async ({ ids, tok, cfg }) => {
    const root = await (await navigator.storage.getDirectory()).getDirectoryHandle('ai-models', { create: true });
    for (const id of ids) {
      const dir = await root.getDirectoryHandle(id, { create: true });
      const put = async (name: string, text: string) => { const w = await (await dir.getFileHandle(name, { create: true })).createWritable(); await w.write(text); await w.close(); };
      await put('tokenizer.json', tok);
      if (id !== 'tok-200k-v1') await put('tokenizer_config.json', cfg);
      await put('meta.json', JSON.stringify({ id, name: 'x', bytes: 1, savedAt: new Date().toISOString() }));
    }
  }, { ids, tok: DOUBLE('tokenizer.json'), cfg: DOUBLE('tokenizer_config.json') });
}

const TEXT = 'hello the world\nI\'LL see 😀 <|im_end|>';

async function ready(page: Page, ids = ['tok-200k-v1', 'tok-152k-v1']) {
  await openTool(page, 'token-counter');
  await seed(page, ids);
  await page.reload();
  await expect(page.getByTestId('model-panel')).toHaveAttribute('data-status', 'ready', { timeout: 30_000 });
}

test('counts text, fills context bars, compares tokenizers and shows tokens', async ({ page }) => {
  await ready(page);
  await page.getByLabel('Text or prompt').fill(TEXT);
  await expect(page.getByTestId('tc-tokens')).toHaveText('33');
  await expect(page.getByRole('meter', { name: '8k context window', exact: true })).toHaveAttribute('aria-valuenow', String(33 / 8000));
  await expect(page.getByTestId('tc-compare')).toContainText('Open-weight models, 152k vocabulary33');
  // Special-token markers typed in the text are counted as plain text.
  await page.getByRole('checkbox', { name: 'Show tokens' }).check();
  const chunks = page.getByTestId('tc-pieces').locator('.tc-t');
  await expect(chunks).toHaveCount(30);
  await expect(chunks.nth(0)).toHaveText('hello');
  await expect(chunks.nth(18)).toHaveText('😀');
  await expect(chunks.nth(18)).toHaveAttribute('title', /^4 tokens /);
  await page.getByRole('checkbox', { name: 'Show token ids' }).check();
  await expect(chunks.nth(0)).toHaveText(/^\d+ $/);
});

test('chat messages: exact by template, estimated without one', async ({ page }) => {
  await ready(page);
  await page.getByRole('radio', { name: 'Chat messages (JSON)' }).click();
  await page.getByLabel('Messages as JSON').fill(JSON.stringify({ messages: [{ role: 'system', content: 'hi' }, { role: 'user', content: [{ type: 'text', text: 'hello the world' }, { type: 'image_url', image_url: { url: 'x' } }] }] }));
  await expect(page.getByTestId('tc-tokens')).toHaveText('29');
  await expect(page.getByText('tokens (estimated)')).toBeVisible();
  await expect(page.getByText(/1 non-text part was skipped/)).toBeVisible();
  await page.getByLabel('Tokenizer', { exact: true }).selectOption('tok-152k-v1');
  await expect(page.getByTestId('tc-tokens')).toHaveText('39');
  await expect(page.getByText(/published chat template/)).toBeVisible();
  await page.getByLabel('Messages as JSON').fill('[{"content": "no role"}]');
  await expect(page.getByText('Message 1 has no "role".')).toBeVisible();
  await page.getByLabel('Messages as JSON').fill('{"x": 1}');
  await expect(page.getByText('Expected an array of messages, or an object with a "messages" array.')).toBeVisible();
  await page.getByLabel('Messages as JSON').fill('[{]');
  await expect(page.getByText('Not valid JSON: Expected a quoted name (line 1, column 3)')).toBeVisible();
});

test('a count that no longer fits the messages goes away, and so does an error', async ({ page }) => {
  await openTool(page, 'token-counter');
  await seed(page, ['tok-152k-v1']);
  await page.evaluate(async () => {
    const dir = await (await (await navigator.storage.getDirectory()).getDirectoryHandle('ai-models')).getDirectoryHandle('tok-152k-v1');
    const w = await (await dir.getFileHandle('tokenizer_config.json')).createWritable();
    await w.write(JSON.stringify({ chat_template: "{% if messages[0]['role'] == 'odd' %}{{ raise_exception('No odd roles') }}{% endif %}{{ messages[0]['content'] }}" }));
    await w.close();
  });
  await page.reload();
  await page.getByLabel('Tokenizer', { exact: true }).selectOption('tok-152k-v1');
  await page.getByRole('radio', { name: 'Chat messages (JSON)' }).click();
  const input = page.getByLabel('Messages as JSON');
  await input.fill('[{"role": "user", "content": "hello"}]');
  await expect(page.getByTestId('tc-tokens')).toBeVisible();
  await input.fill('[{"content": "no role"}]');
  await expect(page.locator('.error')).toBeVisible();
  await expect(page.getByTestId('tc-tokens')).toHaveCount(0);
  await input.fill('[{"role": "odd", "content": "hello"}]');
  await expect(page.locator('.error')).toContainText('No odd roles');
  await expect(page.getByTestId('tc-tokens')).toHaveCount(0);
  await input.fill('[{"role": "user", "content": "hello"}]');
  await expect(page.getByTestId('tc-tokens')).toBeVisible();
  await expect(page.locator('.error')).toHaveCount(0);
});

test('cost from your own prices, kept on this device', async ({ page }) => {
  await ready(page);
  await page.getByLabel('Text or prompt').fill(TEXT);
  await expect(page.getByTestId('tc-tokens')).toHaveText('33');
  await page.getByLabel('Name 1').fill('mine');
  await page.getByLabel('Price per million tokens 1').fill('3');
  await expect(page.getByTestId('tc-cost').first()).toHaveText('0.000099');
  await page.getByRole('button', { name: 'Add a price' }).click();
  await page.getByLabel('Price per million tokens 2').fill('1000000');
  await expect(page.getByTestId('tc-cost').nth(1)).toHaveText('33.00');
  await page.reload();
  await expect(page.getByLabel('Name 1')).toHaveValue('mine');
  await expect(page.getByLabel('Price per million tokens 2')).toHaveValue('1000000');
});

test('a price with a decimal comma', async ({ page }) => {
  await ready(page);
  await page.goto('/tools/token-counter/?lang=de', { waitUntil: 'networkidle' });
  await page.locator('#tc-text').fill(TEXT);
  await expect(page.getByTestId('tc-tokens')).toHaveText('33');
  const price = page.locator('.tc-prices input').nth(1);
  await price.pressSequentially('2,5');
  await price.blur();
  await expect(price).toHaveValue('2,5');
  const saved = () => page.evaluate(() => JSON.parse(localStorage.getItem('tb:token-counter:prices')!)[0].perMillion);
  expect(await saved()).toBe(2.5);
  // What isn't a price changes nothing, and an empty field is no price.
  await price.fill('abc');
  await expect(price).toHaveAttribute('aria-invalid', 'true');
  expect(await saved()).toBe(2.5);
  await price.fill('');
  expect(await saved()).toBe(0);
});

test('the download notice names the exact tokenizer, and nothing counts before a download', async ({ page }) => {
  await openTool(page, 'token-counter');
  await expect(page.getByTestId('model-note')).toContainText(/200k-vocabulary tokenizer \(9\.3 MB\)/);
  await expect(page.getByTestId('model-source')).toContainText('Xenova/gpt-4o · MIT license · version 7956d98');
  await page.getByLabel('Tokenizer', { exact: true }).selectOption('tok-128k-v1');
  await expect(page.getByTestId('model-source')).toContainText('deepseek-ai/DeepSeek-V3-0324 · MIT license');
  await expect(page.getByTestId('tc-tokens')).toHaveCount(0);
});

test('tokenizer features: chained splits, gaps kept, whole words first, byte pieces', () => {
  const bytes = (s: string) => [...new TextEncoder().encode(s)];
  // Byte-level vocab where printable ASCII maps to itself.
  const vocab: Record<string, number> = {};
  for (let c = 33; c < 127; c++) vocab[String.fromCharCode(c)] = c;
  vocab['Ġ'] = 300; vocab['ab'] = 301; vocab['abc'] = 302; vocab['12'] = 303;
  const base = { model: { type: 'BPE', vocab, merges: ['a b', 'ab c'] } };
  // Two Split stages, "Isolated": numbers split from letters first, then letters from the rest.
  const chained = new Bpe({ ...base, pre_tokenizer: { type: 'Sequence', pretokenizers: [
    { type: 'Split', pattern: { Regex: '\\p{N}{1,2}' }, behavior: 'Isolated' },
    { type: 'Split', pattern: { Regex: '\\p{L}+' }, behavior: 'Isolated' },
  ] } });
  expect(chained.encodeText('abc123x')).toEqual([302, 49, 50, 51, 120]);
  // ignore_merges: a word in the vocabulary is one token even with no merges leading to it.
  const whole = new Bpe({ model: { type: 'BPE', vocab: { ...vocab, xyz: 304 }, merges: [], ignore_merges: true }, pre_tokenizer: { type: 'Sequence', pretokenizers: [{ type: 'Split', pattern: { Regex: '\\p{L}+' }, behavior: 'Isolated' }] } });
  expect(whole.encodeText('xyz')).toEqual([304]);
  expect(whole.encodeText('xy')).toEqual([120, 121]);
  // Scoped case-insensitive groups in two places of one pattern (the 200k pattern has this).
  const ci = new Bpe({ ...base, pre_tokenizer: { type: 'Sequence', pretokenizers: [{ type: 'Split', pattern: { Regex: "\\p{L}+(?i:'s|'t|'re|'ve|'m|'ll|'d)?|\\p{N}+(?i:'s|'t|'re|'ve|'m|'ll|'d)?|\\s+|." }, behavior: 'Removed', invert: true }] } });
  expect(ci.encodeText("IT'S")).toHaveLength(4);
  // Tokens that split a character are shown together.
  const p = pieces([1, 2, 3], (i) => new Uint8Array(i === 1 ? bytes('😀').slice(0, 2) : i === 2 ? bytes('😀').slice(2) : bytes('a')));
  expect(p).toEqual([{ text: '😀', ids: [1, 2] }, { text: 'a', ids: [3] }]);
});

test('messages, estimates and money', () => {
  expect(parseMessages('[{"role":"user","content":"hi","name":"ann"}]').messages).toEqual([{ role: 'user', content: 'hi', name: 'ann' }]);
  expect(() => parseMessages('{"x":1}')).toThrow(expect.objectContaining({ key: 'notList' }));
  expect(() => parseMessages('{')).toThrow(expect.objectContaining({ key: 'notJson' }));
  const count = (s: string) => s.length;
  expect(estimateChat([{ role: 'user', content: 'abcd' }, { role: 'assistant', content: 'xy', name: 'b' }], count)).toBe(3 + (3 + 4 + 4) + (3 + 9 + 2 + 2));
  expect(formatMoney(cost(1500, 2.5))).toBe('0.0037');
  expect(formatMoney(cost(2_000_000, 3))).toBe('6.00');
});

for (const scheme of ['light', 'dark'] as const) {
  test(`accessibility (${scheme})`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await ready(page);
    await page.evaluate((s) => { document.documentElement.dataset.scheme = s; }, scheme);
    await page.getByLabel('Text or prompt').fill(TEXT);
    await expect(page.getByTestId('tc-tokens')).toHaveText('33');
    await page.getByRole('checkbox', { name: 'Show tokens' }).check();
    await page.waitForTimeout(300);
    const v = await new AxeBuilder({ page }).include('.tool-root').withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
    expect(v.violations.map((x) => `${x.id}: ${x.nodes[0]?.target}`)).toEqual([]);
  });
}
