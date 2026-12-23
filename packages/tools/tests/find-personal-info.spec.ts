// Find Personal Info (TOOL-120). The real model (66 MB, 8-bit) was checked natively on 360
// synthetic documents (tests/pii-corpus.ts, three seeds): 99.4–99.7% of planted items found with
// the model, about 85% with patterns alone, the same answers as the full-precision model (see the
// ticket). Here patterns run for real, and a 7 KB stand-in model with a tiny vocabulary
// (tests/assets/ner-double) checks the model path: token offsets, word pieces, merging, the
// lowercase pass. The PDF path hands off to Redact PDF with boxes placed.
import AxeBuilder from '@axe-core/playwright';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { PDFDocument, StandardFonts } from 'pdf-lib';
import type { Page } from '@playwright/test';
import { test, expect, openTool } from './helpers';
import {
  abaValid, capitalized, entities, findPatterns, findPatternsIn, ibanValid, luhn, merge, redactText, verhoeff, windows, NER_LABELS, type Finding,
} from '../src/lib/pii';
import { corpus, recall } from './pii-corpus';

const DOUBLE = (f: string) => fileURLToPath(new URL(`./assets/ner-double/${f}`, import.meta.url));

async function seed(page: Page) {
  const files = { onnx__model_quantized: Array.from(readFileSync(DOUBLE('model.onnx'))), tokenizer: Array.from(readFileSync(DOUBLE('tokenizer.json'))) };
  await page.evaluate(async (files) => {
    const root = await (await navigator.storage.getDirectory()).getDirectoryHandle('ai-models', { create: true });
    const dir = await root.getDirectoryHandle('ner-v1', { create: true });
    const put = async (name: string, b: Uint8Array) => { const w = await (await dir.getFileHandle(name, { create: true })).createWritable(); await w.write(b as BlobPart); await w.close(); };
    await put('onnx__model_quantized.onnx', new Uint8Array(files.onnx__model_quantized));
    await put('tokenizer.json', new Uint8Array(files.tokenizer));
    await put('meta.json', new TextEncoder().encode(JSON.stringify({ id: 'ner-v1', name: 'x', bytes: 1, savedAt: new Date().toISOString() })));
  }, files);
}

const SAMPLE = [
  'Hi team, please refund card 4111 1111 1111 1111 for jane.roe@example.com.',
  'Call her on +1 (415) 555-0132. SSN: 078-05-1120. IBAN DE89 3704 0044 0532 0130 00.',
  'Server 192.168.10.24, api_key = sk_live_51Habcdefghijklmnopqrstu',
].join('\n');

async function scan(page: Page, text: string) {
  await page.getByLabel('Or paste text').fill(text);
  await page.getByRole('button', { name: 'Find personal info' }).click();
  await expect(page.getByTestId('pi-count')).toBeVisible({ timeout: 30_000 });
}

test('patterns find and redact numbers, emails and keys without the model', async ({ page }) => {
  await openTool(page, 'find-personal-info');
  await scan(page, SAMPLE);
  await expect(page.getByTestId('pi-count')).toHaveText('7 items to redact. Untick any you want to keep.');
  await expect(page.getByTestId('pi-out')).toHaveValue([
    'Hi team, please refund card [CARD] for [EMAIL].',
    'Call her on [PHONE]. SSN: [ID NUMBER]. IBAN [BANK ACCOUNT].',
    'Server [IP ADDRESS], api_key = [SECRET]',
  ].join('\n'));
  // Untick one finding, switch off a category, use blocks.
  await page.getByRole('checkbox', { name: /EMAIL jane\.roe@example\.com/ }).uncheck();
  await page.getByRole('checkbox', { name: /^IP addresses/ }).uncheck();
  await page.getByRole('radio', { name: '█████' }).click();
  const out = await page.getByTestId('pi-out').inputValue();
  expect(out).toContain('jane.roe@example.com');
  expect(out).toContain('192.168.10.24');
  expect(out).toContain('card ████ ████ ████ ████ for');
  await expect(page.getByTestId('pi-count')).toHaveText('5 items to redact. Untick any you want to keep.');
});

test('the model finds names and places, including names written in lowercase', async ({ page }) => {
  await openTool(page, 'find-personal-info');
  await seed(page);
  await page.reload();
  await expect(page.getByTestId('model-panel')).toHaveAttribute('data-status', 'ready', { timeout: 30_000 });
  await scan(page, 'Zara Quill flew to Vexford for Omnicorp.\ninvoice for zara quill, thanks.');
  await expect(page.getByTestId('pi-out')).toHaveValue('[NAME] flew to [PLACE] for Omnicorp.\ninvoice for [NAME], thanks.');
  // Organizations are off by default; switch them on.
  await page.getByRole('checkbox', { name: /^Organizations \(1\)/ }).check();
  await expect(page.getByTestId('pi-out')).toHaveValue('[NAME] flew to [PLACE] for [ORGANIZATION].\ninvoice for [NAME], thanks.');
});

test('without the model, whole names are redacted: accents, initials, inner capitals, later mentions', () => {
  const red = (t: string) => redactText(t, merge(findPatterns(t)));
  for (const name of ['María González', 'Anna O\'Brien', 'Sarah McDonald', 'Jean-Luc Picard', 'John A. Smith', 'John Q Smith', 'José Núñez', 'Ludwig van Beethoven',
    'Maria del Carmen Lopez Garcia', 'J. Smith', 'J.R.R. Tolkien', 'Seán Ó Briain', 'JOHN SMITH', 'Li Wei', 'Will Smith', 'Jose\u0301 Nu\u0301n\u0303ez']) {
    expect(red(`Dear ${name},`)).toBe('Dear [NAME],');
    expect(red(`Dear Dr. ${name},`)).toBe('Dear Dr. [NAME],');
    expect(red(`Name: ${name}\nAge: 40`)).toBe('Name: [NAME]\nAge: 40');
    expect(red(`[10:02] ${name}: hello`)).toBe('[10:02] [NAME]: hello');
    expect(red(`We met Dr. ${name}.`)).toMatch(/^We met Dr\. \[NAME\]\.?$/);
  }
  expect(red('Dear Ms. Connor,\nSarah A Connor and Sarah A. Connor called.')).toBe('Dear Ms. [NAME],\n[NAME] and [NAME] called.');
  expect(red('Name: John Smith2')).toBe('Name: [NAME]');
  expect(red('Name: Doe, John')).toBe('Name: [NAME]');
  expect(red('Name: John "Jack" Smith')).toBe('Name: [NAME]');
  expect(red('Name: Ann City')).toBe('Name: [NAME]');
  expect(red('Name: Ann Smith Email: a@b.co Phone: 5')).toBe('Name: [NAME] Email: [EMAIL] Phone: 5');
  expect(red('Hi John Smith and Mary Jones,')).toBe('Hi [NAME],');
  // One mention finds the others, with the words next to them.
  expect(red('Hi Sarah, thanks.\nSarah Connor called.')).toBe('Hi [NAME], thanks.\n[NAME] called.');
  expect(red('Dear Sarah Connor,\nCONNOR, sarah connor, Connor\u2019s bill, Connor_2024.pdf')).toBe('Dear [NAME],\n[NAME], [NAME], [NAME] bill, [NAME]_2024.pdf');
  expect(findPatternsIn(['Dear Sarah Connor,', 'Ask Dr. Connor', 'Nothing here']).map((f) => f.length)).toEqual([1, 1, 0]);
  // Ordinary text stays.
  expect(red('Dear Customer,\nThe Customer portal is open.')).toBe('Dear Customer,\nThe Customer portal is open.');
  expect(red('Dear Ann\n\nThank you')).toBe('Dear [NAME]\n\nThank you');
});

test('a scan without the model warns that names can be missing, next to the result', async ({ page }) => {
  await openTool(page, 'find-personal-info');
  await expect(page.getByTestId('pi-no-model')).toContainText('names can be missed');
  await scan(page, 'Zara Quill flew to Vexford.');
  await expect(page.getByTestId('pi-check-names')).toContainText('Check for names before you share this.');
  await expect(page.getByTestId('pi-out')).toHaveValue('Zara Quill flew to Vexford.');
  // Not looking for names: nothing to warn about.
  for (const k of [/^Names/, /^Places/]) await page.getByRole('checkbox', { name: k }).uncheck();
  await expect(page.getByTestId('pi-check-names')).toHaveCount(0);
  await seed(page);
  await page.reload();
  await expect(page.getByTestId('model-panel')).toHaveAttribute('data-status', 'ready', { timeout: 30_000 });
  await expect(page.getByTestId('pi-no-model')).toHaveCount(0);
  await scan(page, 'Zara Quill flew to Vexford.');
  await expect(page.getByTestId('pi-out')).toHaveValue('[NAME] flew to [PLACE].');
  await expect(page.getByTestId('pi-check-names')).toHaveCount(0);
});

test('a PDF goes to Redact PDF with a box over each finding', async ({ page, context }) => {
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const p = pdf.addPage([612, 792]);
  ['Customer: Ann Smith', 'Email: ann.smith@example.org', 'Card: 4111 1111 1111 1111', 'Nothing personal on this line.'].forEach((t, i) => p.drawText(t, { x: 72, y: 700 - i * 30, size: 14, font }));
  pdf.addPage([612, 792]).drawText('Page two: call +44 20 7946 0958', { x: 72, y: 700, size: 14, font });
  await openTool(page, 'find-personal-info');
  await page.locator('.dropzone input[type=file]').setInputFiles({ name: 'form.pdf', mimeType: 'application/pdf', buffer: Buffer.from(await pdf.save()) });
  await expect(page.getByTestId('pi-count')).toHaveText('4 items to redact. Untick any you want to keep.', { timeout: 30_000 });
  await expect(page.getByRole('checkbox', { name: /PHONE \+44 20 7946 0958 Phone number, page 2/ })).toBeChecked();
  const [tab] = await Promise.all([context.waitForEvent('page'), page.getByRole('button', { name: 'Send to Redact PDF' }).click()]);
  await expect(tab).toHaveURL(/redact-pdf/, { timeout: 15_000 });
  await expect(tab.getByText(/4 boxes were placed over personal information/)).toBeVisible({ timeout: 15_000 });
  await expect(tab.getByText('3 boxes here, 4 in all')).toBeVisible();
});

test('in a PDF: findings split over lines are boxed whole, and pages without text are named', async ({ page, context }) => {
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const p = pdf.addPage([612, 792]);
  // "Ann Smith" once whole and once over two lines, and a passphrase in lowercase over two runs.
  ['Dear Ann Smith,', 'this is a long line of text, so that it wraps in the middle of the name of Ann', 'Smith and goes on.', 'passphrase: correct horse battery staple'].forEach((t, i) => p.drawText(t, { x: 72, y: 700 - i * 16, size: 12, font }));
  for (let i = 0; i < 2; i++) pdf.addPage([612, 792]).drawRectangle({ x: 50, y: 50, width: 300, height: 300 });
  await openTool(page, 'find-personal-info');
  await page.locator('.dropzone input[type=file]').setInputFiles({ name: 'letter.pdf', mimeType: 'application/pdf', buffer: Buffer.from(await pdf.save()) });
  await expect(page.getByTestId('pi-unread')).toContainText('Pages 2 and 3 have no text, so they weren’t checked.', { timeout: 30_000 });
  const [tab] = await Promise.all([context.waitForEvent('page'), page.getByRole('button', { name: 'Send to Redact PDF' }).click()]);
  await expect(tab.locator('.rd-box').first()).toBeVisible({ timeout: 15_000 });
  const boxes = await tab.locator('.rd-box').evaluateAll((els) => els.map((el) => {
    const r = el.getBoundingClientRect(), s = el.closest('[data-testid=rd-stage]')!.getBoundingClientRect();
    return { x0: (r.left - s.left) / s.width * 612, x1: (r.right - s.left) / s.width * 612, y: 792 - (r.bottom - s.top) / s.height * 792 };
  }));
  /** The words on line `i` from `from` to `to` are under a box. */
  const covered = (i: number, line: string, words: string) => {
    const x0 = 72 + font.widthOfTextAtSize(line.slice(0, line.lastIndexOf(words)), 12), x1 = x0 + font.widthOfTextAtSize(words, 12), y = 700 - i * 16;
    return boxes.some((b) => b.x0 <= x0 && b.x1 >= x1 && b.y < y && b.y > y - 12);
  };
  expect(covered(0, 'Dear Ann Smith,', 'Ann Smith')).toBe(true);
  expect(covered(1, 'this is a long line of text, so that it wraps in the middle of the name of Ann', 'Ann')).toBe(true);
  expect(covered(2, 'Smith and goes on.', 'Smith')).toBe(true);
  expect(covered(3, 'passphrase: correct horse battery staple', 'correct horse battery staple')).toBe(true);
  expect(boxes).toHaveLength(4);
});

test('the model reads all of a very dense text', async ({ page }) => {
  await openTool(page, 'find-personal-info');
  await seed(page);
  await page.reload();
  await expect(page.getByTestId('model-panel')).toHaveAttribute('data-status', 'ready', { timeout: 30_000 });
  // Every sign is a token of its own, so the name is far past the model's 512.
  await scan(page, '!'.repeat(700) + ' Zara Quill flew to Vexford.');
  await expect(page.getByTestId('pi-out')).toHaveValue(/!{700} \[NAME\] flew to \[PLACE\]\./);
});

test('passwords and passphrases are found whole', () => {
  const secrets = (t: string) => merge(findPatterns(t)).filter((f) => f.kind === 'secret').map((f) => t.slice(f.start, f.end));
  for (const [text, want] of [
    ['passphrase: correct horse battery staple', 'correct horse battery staple'],
    ['The pass phrase is correct horse battery staple. Keep it safe.', 'correct horse battery staple'],
    ['Password: correct horse battery staple\nUser: x', 'correct horse battery staple'],
    ['password: Tr0ub4dor3 and then sign in', 'Tr0ub4dor3'],
    ['password: ab12', 'ab12'],
    ['password=abc,def123', 'abc,def123'],
    ['{"user":"x","password": "hunter two, \\"2\\"","n":1}', 'hunter two, \\"2\\"'],
    ["pwd = 'my dog; rex'", 'my dog; rex'],
    ['"api_key": "abcdef123456"', 'abcdef123456'],
    ['your password is hunter2hunter2, ok?', 'hunter2hunter2'],
  ]) expect(secrets(text), text).toEqual([want]);
  for (const text of ['password: ""', 'Reset your password in Settings.', 'the token: abc']) expect(secrets(text), text).toEqual([]);
});

test('the download notice names the exact model', async ({ page }) => {
  await openTool(page, 'find-personal-info');
  await expect(page.getByTestId('model-note')).toContainText(/name recognition model \(6\d\.\d MB\)/);
  await expect(page.getByTestId('model-source')).toContainText('onnx-community/distilbert-NER-ONNX · Apache-2.0 license · version 3a19fe9');
});

test('checksums, patterns, merging and redaction', () => {
  expect(luhn('4111 1111 1111 1111')).toBe(true);
  expect(luhn('4111 1111 1111 1112')).toBe(false);
  expect(ibanValid('DE89 3704 0044 0532 0130 00')).toBe(true);
  expect(ibanValid('DE88 3704 0044 0532 0130 00')).toBe(false);
  expect(abaValid('021000021')).toBe(true);
  expect(abaValid('021000022')).toBe(false);
  expect(verhoeff('2363')).toBe(true);
  expect(verhoeff('2364')).toBe(false);
  const kinds = (t: string) => merge(findPatterns(t)).map((f) => `${f.kind}:${t.slice(f.start, f.end)}`);
  expect(kinds('card 4111 1111 1111 1112 is not valid')).toEqual([]);
  expect(kinds('Routing: 021000021, account no. 12345678')).toEqual(['bank:021000021', 'bank:12345678']);
  expect(kinds('NI number AB 12 34 56 C, PAN ABCPE1234F')).toEqual(['id:AB 12 34 56 C', 'id:ABCPE1234F']);
  expect(kinds('-----BEGIN RSA PRIVATE KEY-----\nMIIB\n-----END RSA PRIVATE KEY-----')).toHaveLength(1);
  expect(kinds('Ship to 221B Baker Street, London NW1 6XE today')).toEqual(['address:221B Baker Street, London NW1 6XE']);
  expect(kinds('DOB: 04/12/1987 and version 1.2.3.4')).toEqual(['birth:04/12/1987', 'ip:1.2.3.4']);
  expect(kinds('[10:02] Priya Shah: hi\nSubject: lunch')).toEqual(['name:Priya Shah']);
  expect(kinds('Meeting on 2024-03-01 at 10:30, room 4')).toEqual([]);
  // Patterns win over the model where they overlap; overlapping names join.
  const m = merge([
    { start: 0, end: 10, kind: 'name', by: 'model', rule: 'name' },
    { start: 5, end: 15, kind: 'name', by: 'pattern', rule: 'name' },
    { start: 20, end: 30, kind: 'place', by: 'model', rule: 'place' },
    { start: 18, end: 40, kind: 'address', by: 'pattern', rule: 'street' },
  ] satisfies Finding[]);
  expect(m.map((f) => [f.kind, f.start, f.end])).toEqual([['name', 0, 15], ['address', 18, 40]]);
  expect(redactText('call 555-0132 now', [{ start: 5, end: 13, kind: 'phone', by: 'pattern', rule: 'phone' }], 'block')).toBe('call ████████ now');
  expect(capitalized('invoice for emily tanaka, thanks')).toBe('invoice for Emily Tanaka, thanks');
  expect(windows('a'.repeat(50) + '\n' + 'b'.repeat(50), 60)).toEqual([[0, 50], [50, 101]]);
});

test('model spans: word pieces join, punctuation is trimmed, labels map to kinds', () => {
  // "Ann Smith-Lee, Paris." as tokens: [CLS] Ann Smith - Lee , Paris . [SEP]
  const text = 'Ann Smith-Lee, Paris.';
  const offsets: [number, number][] = [[0, 0], [0, 3], [4, 9], [9, 10], [10, 13], [13, 14], [15, 20], [20, 21], [0, 0]];
  const lab = ['O', 'B-PER', 'I-PER', 'I-PER', 'I-PER', 'O', 'B-LOC', 'O', 'O'];
  const logits = new Float32Array(offsets.length * NER_LABELS.length);
  lab.forEach((l, i) => { logits[i * NER_LABELS.length + NER_LABELS.indexOf(l)] = 5; });
  expect(entities(logits, offsets, text).map((f) => `${f.kind}:${text.slice(f.start, f.end)}`)).toEqual(['name:Ann Smith-Lee', 'place:Paris']);
});

test('synthetic documents: patterns alone find every planted number, email, key and address', () => {
  const docs = corpus(120, 11);
  const r = recall(docs, (t) => merge(findPatterns(t)), ['email', 'phone', 'card', 'bank', 'id', 'ip', 'secret', 'birth', 'address']);
  expect(r.missed).toEqual([]);
  expect(recall(docs, (t) => merge(findPatterns(t))).recall).toBeGreaterThan(0.8);
});

for (const scheme of ['light', 'dark'] as const) {
  test(`accessibility (${scheme})`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await openTool(page, 'find-personal-info');
    await page.evaluate((s) => { document.documentElement.dataset.scheme = s; }, scheme);
    await scan(page, SAMPLE);
    await page.waitForTimeout(300);
    const v = await new AxeBuilder({ page }).include('.tool-root').withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
    expect(v.violations.map((x) => `${x.id}: ${x.nodes[0]?.target}`)).toEqual([]);
  });
}
