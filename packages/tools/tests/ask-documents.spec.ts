// Ask Your Documents (TOOL-112). Search uses the real embedding model the playground serves.
// The on-device answer model is a 7 KB scripted stand-in (tests/assets/llm-double, always says
// "Found it.") seeded into browser storage, so the whole local-answer path runs in CI; the real
// models were checked natively (see the ticket). The provider path talks to a mocked endpoint.
import AxeBuilder from '@axe-core/playwright';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { Page } from '@playwright/test';
import { PDFDocument, StandardFonts } from 'pdf-lib';
import { test, expect, openTool } from './helpers';
import { chunk, highlight, lineStarts, rank, terms, userPrompt, type Passage } from '../src/lib/ask-docs';
import { Bpe, WordPiece } from '../src/lib/tokenizers';
import { chatPrompt, f16 } from '../src/lib/llm';

const asset = (p: string) => fileURLToPath(new URL(`./assets/${p}`, import.meta.url));
const PUBLIC_MODELS = fileURLToPath(new URL('../playground/public/models/', import.meta.url));

/** A 50-page "handbook": each page has its own topic, so the right page can be checked. */
async function handbook(): Promise<Buffer> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const topics: Record<number, string> = {
    12: 'Late payments. Rent is due on the first day of each month. A late fee of 75 dollars is charged when rent is paid after the fifth day of the month.',
    27: 'Pets. Cats and small dogs are welcome with a refundable pet deposit of 300 dollars. Dogs over 40 pounds need written approval from the landlord.',
    41: 'Ending the lease. Either the tenant or the landlord may end the lease by giving 60 days of written notice.',
  };
  for (let n = 1; n <= 50; n++) {
    const page = doc.addPage([612, 792]);
    const body = topics[n] ?? `Section ${n}. General building information about hallway lighting, recycling schedules, elevator inspections and quiet hours in wing ${n}.`;
    const lines = (body + ' ' + 'Residents should keep common areas tidy and report maintenance issues through the office. '.repeat(4)).match(/.{1,90}(\s|$)/g)!;
    lines.forEach((l, i) => page.drawText(l.trim(), { x: 50, y: 740 - i * 16, size: 11, font }));
  }
  return Buffer.from(await doc.save());
}

async function searchModel(page: Page) {
  const panel = page.getByTestId('model-panel').first();
  await expect(panel).not.toHaveAttribute('data-status', 'checking');
  await expect(page.getByTestId('model-note').first()).toContainText(/document search model \(2\d\.\d MB\)/);
  await panel.getByRole('button', { name: /Download the model/ }).click();
  await expect(panel).toHaveAttribute('data-status', 'ready', { timeout: 60_000 });
}

/** Puts the scripted stand-in into this browser's model storage as the small answer model. */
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

test('search only: a 50-page PDF is indexed, the answer page is found and linked', async ({ page }) => {
  test.setTimeout(180_000);
  const offsite: string[] = [];
  page.on('request', (r) => { if (!/^(blob:)?http:\/\/localhost|^https:\/\/huggingface\.co\/pshetye\/[^/]+\/resolve\//.test(r.url())) offsite.push(r.url()); }); // model copies: refused in tests (helpers.ts)
  await openTool(page, 'ask-documents');
  await searchModel(page);
  await page.locator('.dropzone input[type=file]').first().setInputFiles([
    { name: 'handbook.pdf', mimeType: 'application/pdf', buffer: await handbook() },
    { name: 'notes.md', mimeType: 'text/markdown', buffer: Buffer.from('# Move-in notes\n\nPick up keys at the front desk.\n\nThe parking garage code is 4417 and visitor spots are on level 2.\n') },
  ]);
  await expect(page.getByTestId('ask-indexed')).toContainText(/Indexed \d+ passages in [\d.]+ s/, { timeout: 120_000 });
  const secs = Number((await page.getByTestId('ask-indexed').textContent())!.match(/in ([\d.]+) s/)![1]);
  console.log(`50-page PDF + note indexed in ${secs} s (Chromium, WebAssembly, one thread)`);

  await page.getByLabel('Your question').fill('How much is the fee if I pay rent late?');
  await page.getByRole('button', { name: 'Search' }).click();
  const first = page.getByTestId('ask-sources').locator('li').first();
  await expect(first.getByRole('link')).toHaveText('handbook.pdf, page 12');
  expect(await first.getByRole('link').getAttribute('href')).toMatch(/^blob:.*#page=12$/);
  await expect(first.locator('mark').first()).toBeVisible();

  await page.getByLabel('Your question').fill('What is the code for the parking garage?');
  await page.getByRole('button', { name: 'Search' }).click();
  await expect(page.getByTestId('ask-sources').locator('li').first().getByRole('link')).toHaveText('notes.md, line 1');
  expect(offsite).toEqual([]);
});

test('AI on this device: the answer streams in, with its sources', async ({ page }) => {
  test.setTimeout(180_000);
  await openTool(page, 'ask-documents');
  await seedDouble(page);
  await searchModel(page);
  await page.locator('.dropzone input[type=file]').first().setInputFiles({ name: 'handbook.pdf', mimeType: 'application/pdf', buffer: await handbook() });
  await expect(page.getByTestId('ask-indexed')).toBeVisible({ timeout: 120_000 });
  await page.getByRole('radio', { name: 'AI on this device' }).click();
  await expect(page.getByTestId('model-panel').last()).toHaveAttribute('data-status', 'ready');
  await page.getByLabel('Your question').fill('Can I keep a large dog?');
  await page.getByRole('button', { name: 'Ask', exact: true }).click();
  await expect(page.getByTestId('ask-answer')).toContainText('Found it.', { timeout: 60_000 });
  await expect(page.getByTestId('ask-answer')).toContainText('on this device');
  await expect(page.getByTestId('ask-sources').locator('li').first().getByRole('link')).toHaveText('handbook.pdf, page 27');
});

test('your AI provider: only the question, matching passages and where they are from are sent', async ({ page }) => {
  test.setTimeout(180_000);
  let body = '';
  await page.route('http://localhost:9999/v1/chat/completions', async (route) => {
    body = route.request().postData() ?? '';
    const sse = ['{"choices":[{"delta":{"content":"The late fee is "}}]}', '{"choices":[{"delta":{"content":"75 dollars."}}]}'].map((d) => `data: ${d}\n\n`).join('') + 'data: [DONE]\n\n';
    await route.fulfill({ status: 200, headers: { 'content-type': 'text/event-stream', 'access-control-allow-origin': '*' }, body: sse });
  });
  await page.addInitScript(() => localStorage.setItem('pa:ai:profiles', JSON.stringify([{ id: 'p1', name: 'Test server', adapter: 'openai', baseUrl: 'http://localhost:9999/v1', model: 'test-model', keyless: true }])));
  await openTool(page, 'ask-documents');
  // The search model's notice only promises that files stay here when that's so.
  await expect(page.getByTestId('model-note').first()).toContainText('Your files never leave your device');
  await page.getByRole('radio', { name: 'Your AI provider' }).click();
  await expect(page.getByTestId('model-note').first()).not.toContainText('never leave');
  await page.getByRole('radio', { name: 'Search only' }).click();
  await searchModel(page);
  await page.locator('.dropzone input[type=file]').first().setInputFiles({ name: 'handbook.pdf', mimeType: 'application/pdf', buffer: await handbook() });
  await expect(page.getByTestId('ask-indexed')).toBeVisible({ timeout: 120_000 });
  await expect(page.locator('.dz-sub')).toContainText('Nothing is uploaded');
  await page.getByRole('radio', { name: 'Your AI provider' }).click();
  await expect(page.getByTestId('network-note')).toContainText('localhost:9999');
  await expect(page.getByTestId('network-note')).toContainText('the file names and page or line numbers they come from');
  await expect(page.getByTestId('provider-warning')).toContainText('runs on your own device');
  await expect(page.locator('.dz-sub')).toContainText('Adding a file sends nothing');
  await page.getByLabel('Your question').fill('How much is the late fee?');
  await page.getByRole('button', { name: 'Ask', exact: true }).click();
  await expect(page.getByTestId('ask-answer')).toContainText('The late fee is 75 dollars.');
  await expect(page.getByTestId('ask-answer')).toContainText('Answered by Test server (test-model)');
  expect(body).toContain('How much is the late fee?');
  expect(body).toContain('late fee of 75 dollars');
  expect(body).toContain('handbook.pdf, page 12');
  expect(body.match(/handbook\.pdf, page/g)!.length).toBeLessThanOrEqual(5); // a few passages, not the file
  expect(body).not.toContain('wing 33');
});

test('an HTML document opens as plain text, so its scripts never run on this site', async ({ page, context }) => {
  test.setTimeout(120_000);
  await openTool(page, 'ask-documents');
  await searchModel(page);
  await page.locator('.dropzone input[type=file]').first().setInputFiles({ name: 'saved.html', mimeType: 'text/html', buffer: Buffer.from('<p>The parking garage code is 4417.</p><script>localStorage.setItem("ran", "yes")</script>') });
  await expect(page.getByTestId('ask-indexed')).toBeVisible({ timeout: 60_000 });
  await page.getByLabel('Your question').fill('parking garage code');
  await page.getByRole('button', { name: 'Search', exact: true }).click();
  const [tab] = await Promise.all([context.waitForEvent('page'), page.getByTestId('ask-sources').getByRole('link').first().click()]);
  await tab.waitForLoadState();
  expect(await tab.evaluate(() => document.contentType)).toBe('text/plain');
  await expect(tab.locator('body')).toContainText('<script>');
  expect(await page.evaluate(() => localStorage.getItem('ran'))).toBeNull();
});

test('passages, ranking and prompts', () => {
  const words = Array.from({ length: 300 }, (_, i) => (i % 40 === 39 ? `w${i}.` : `w${i}`)).join(' ');
  const parts = chunk(words, { doc: 0, page: 3 });
  expect(parts.length).toBeGreaterThan(2);
  expect(parts.every((p) => p.page === 3)).toBe(true);
  expect(parts[0].text.endsWith('.')).toBe(true); // broken at a sentence end
  const firstEnd = parts[0].text.split(' ').at(-1)!;
  expect(parts[1].text.split(' ')).toContain(firstEnd); // overlap
  const text = 'line one\nline two\n\nthe answer is here\n';
  expect(chunk(text, { doc: 1 }, lineStarts(text))[0].line).toBe(1);
  expect(terms('What is the LATE fee, in 2026?')).toEqual(['late', 'fee', '2026']);
  const p = (t: string): Passage => ({ doc: 0, page: 1, text: t });
  const v = (...x: number[]) => Float32Array.from(x);
  // Same embedding score: the passage with the question's words wins.
  const r = rank(v(1, 0), 'late fee', [p('nothing here'), p('the late fee')], [v(0.5, 0.5), v(0.5, 0.5)]);
  expect(r[0].passage.text).toBe('the late fee');
  expect(highlight('A Late fee applies', 'late fee')).toEqual([{ text: 'A ', hit: false }, { text: 'Late', hit: true }, { text: ' ', hit: false }, { text: 'fee', hit: true }, { text: ' applies', hit: false }]);
  expect(userPrompt('Q?', [{ passage: p('Text.'), score: 1 }], ['a.pdf'])).toBe('Passages:\n- (a.pdf, page 1) Text.\n\nQuestion: Q?');
  expect(chatPrompt('S', 'U')).toBe('<|im_start|>system\nS<|im_end|>\n<|im_start|>user\nU<|im_end|>\n<|im_start|>assistant\n');
  expect(f16(0x3c00)).toBe(1);
  expect(f16(0xc000)).toBe(-2);
});

test('tokenizers match the reference', () => {
  // Reference ids from the model's own tokenizer, for the same text.
  const wp = new WordPiece(JSON.parse(readFileSync(PUBLIC_MODELS + 'embed-minilm-v1/tokenizer.json', 'utf8')));
  expect(wp.encode('Café tenants can\'t pay $1,450 late—日本!')).toEqual([101, 7668, 14665, 2064, 1005, 1056, 3477, 1002, 1015, 1010, 10332, 2397, 1517, 1864, 1876, 999, 102]);
  const bpe = new Bpe(JSON.parse(readFileSync(asset('llm-double/tokenizer.json'), 'utf8')));
  const ids = bpe.encode('<|im_start|>user\nHé 1<|im_end|>');
  expect(ids[0]).toBe(257);
  expect(ids.at(-1)).toBe(258);
  expect(bpe.decode(ids)).toBe('user\nHé 1');
});

for (const scheme of ['light', 'dark'] as const) {
  test(`accessibility (${scheme})`, async ({ page }) => {
    test.setTimeout(120_000);
    await page.emulateMedia({ colorScheme: scheme });
    await openTool(page, 'ask-documents');
    await page.evaluate((s) => { document.documentElement.dataset.scheme = s; }, scheme);
    await expect(page.getByTestId('model-panel').first()).not.toHaveAttribute('data-status', 'checking');
    await page.getByRole('radio', { name: 'AI on this device' }).click();
    await page.waitForTimeout(300);
    const v = await new AxeBuilder({ page }).include('.tool-root').withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
    expect(v.violations.map((x) => x.id)).toEqual([]);
  });
}
