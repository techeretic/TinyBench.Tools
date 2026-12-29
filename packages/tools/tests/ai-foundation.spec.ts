// On-device AI foundation (TOOL-106), end to end with the tiny test model at
// /models/test-double/ (y = x + x, ~600 KB) on the playground's /ai-selftest/ page.
import { AxeBuilder } from './helpers';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { Page } from '@playwright/test';
import { test, expect, openTool } from './helpers';
import { modelSource } from '../src/lib/ai-models';
import { models as catalogModels } from '../src/lib/ai-catalog.js';

const MODEL = readFileSync(fileURLToPath(new URL('../playground/public/models/test-double/model.onnx', import.meta.url)));

async function open(page: Page, model = 'test-double') {
  await page.goto(`/ai-selftest/?model=${model}`);
  await expect(page.getByTestId('model-panel')).not.toHaveAttribute('data-status', 'checking');
}

const panel = (page: Page) => page.getByTestId('model-panel');

test('notice first, then download, verify, run, list and delete', async ({ page }) => {
  const offsite: string[] = [];
  page.on('request', (r) => { if (!r.url().startsWith('http://localhost')) offsite.push(r.url()); });
  await open(page);
  const note = page.getByTestId('model-note');
  await expect(note).toBeVisible();
  await expect(note).toContainText('test model (586 KB)');
  await expect(note).toContainText(`from ${new URL(page.url()).host}`);
  await expect(note).toContainText('Your files never leave your device');

  await page.getByRole('button', { name: 'Download the model (586 KB)' }).click();
  await expect(panel(page)).toHaveAttribute('data-status', 'ready');
  await expect(page.getByTestId('model-ready')).toContainText(/Runs on your (processor \(WebAssembly\)|graphics chip \(WebGPU\))/);

  await page.getByRole('button', { name: 'Run x + x on [1, 2, 3]' }).click();
  await expect(page.getByTestId('ai-out')).toHaveText(/^(wasm|webgpu): 2, 4, 6$/);

  const saved = await page.evaluate(() => (window as any).ai.listSavedModels());
  expect(saved).toEqual([expect.objectContaining({ id: 'test-double', name: 'test model', bytes: MODEL.length })]);

  // Still there after a reload: no second download.
  await page.reload();
  await expect(panel(page)).toHaveAttribute('data-status', 'ready');

  await page.evaluate(() => (window as any).ai.deleteModel('test-double'));
  await expect(panel(page)).toHaveAttribute('data-status', 'needed');
  expect(await page.evaluate(() => (window as any).ai.listSavedModels())).toEqual([]);
  expect(offsite).toEqual([]);
});

test('resumes a partial download with a Range request', async ({ page }) => {
  await open(page);
  const half = 200_000;
  await page.evaluate(async ([bytes]) => {
    const root = await (await navigator.storage.getDirectory()).getDirectoryHandle('ai-models', { create: true });
    const dir = await root.getDirectoryHandle('test-double', { create: true });
    const w = await (await dir.getFileHandle('model.onnx', { create: true })).createWritable();
    await w.write(new Uint8Array(bytes));
    await w.close();
  }, [[...MODEL.subarray(0, half)]]);
  await page.reload();
  const ranges: (string | undefined)[] = [];
  await page.route('**/models/test-double/model.onnx', async (route) => {
    const range = route.request().headers()['range'];
    ranges.push(range);
    const start = Number(/bytes=(\d+)-/.exec(range ?? '')?.[1] ?? 0);
    await route.fulfill({
      status: start ? 206 : 200,
      headers: start ? { 'content-range': `bytes ${start}-${MODEL.length - 1}/${MODEL.length}` } : {},
      body: MODEL.subarray(start),
    });
  });
  await page.getByRole('button', { name: /^Resume download \(195 KB of 586 KB saved\)$/ }).click();
  await expect(panel(page)).toHaveAttribute('data-status', 'ready');
  expect(ranges).toEqual([`bytes=${half}-`]);
  await page.getByRole('button', { name: 'Run x + x on [1, 2, 3]' }).click();
  await expect(page.getByTestId('ai-out')).toHaveText(/: 2, 4, 6$/);
});

test('a file that fails its checksum is discarded', async ({ page }) => {
  await page.route('**/models/test-double-bad/model.onnx', (route) => route.fulfill({ body: MODEL }));
  await open(page, 'test-double-bad');
  await page.getByRole('button', { name: /Download the model/ }).click();
  await expect(panel(page)).toHaveAttribute('data-status', 'error');
  await expect(panel(page)).toContainText('did not match its published checksum');
  expect(await page.evaluate(() => (window as any).ai.listSavedModels())).toEqual([]);
  expect(await page.evaluate(() => (window as any).ai.savedBytes('test-double-bad'))).toBe(0);
  await expect(page.getByRole('button', { name: 'Download the model (586 KB)' })).toBeVisible(); // can retry
});

test('a large (hub) model tries TinyBench’s copy first, and the original repo is the fallback', async ({ page }) => {
  const COPY = '**/huggingface.co/tinybench/test-double/resolve/' + 'b'.repeat(40) + '/model.onnx';
  const cors = { 'access-control-allow-origin': '*' };
  const hits: string[] = [];
  await page.route('**/huggingface.co/test/test-double/resolve/' + 'a'.repeat(40) + '/model.onnx', (route) => { hits.push('site'); return route.fulfill({ body: MODEL, headers: cors }); });
  // 1. The copy works: the site isn't asked.
  await page.route(COPY, (route) => { hits.push('copy'); return route.fulfill({ body: MODEL, headers: cors }); });
  await open(page, 'test-double-mirror');
  await expect(page.getByTestId('model-note')).toContainText('from huggingface.co, once.');
  await expect(page.getByTestId('model-source').getByRole('link', { name: 'TinyBench’s copy' })).toHaveAttribute('href', 'https://huggingface.co/tinybench/test-double/tree/' + 'b'.repeat(40));
  await page.getByRole('button', { name: /Download the model/ }).click();
  await expect(panel(page)).toHaveAttribute('data-status', 'ready');
  expect(hits).toEqual(['copy']);
  // 2. The copy is down: the source is used.
  await page.evaluate(() => (window as any).ai.deleteModel('test-double-mirror'));
  await page.unroute(COPY);
  await page.route(COPY, (route) => { hits.push('copy-404'); return route.fulfill({ status: 404, headers: cors, body: 'gone' }); });
  hits.length = 0;
  await page.getByRole('button', { name: /Download the model/ }).click();
  await expect(panel(page)).toHaveAttribute('data-status', 'ready');
  expect(hits).toEqual(['copy-404', 'site']);
  // 3. The copy sends wrong bytes: they're discarded and the source is used.
  await page.evaluate(() => (window as any).ai.deleteModel('test-double-mirror'));
  await page.unroute(COPY);
  await page.route(COPY, (route) => { hits.push('copy-bad'); return route.fulfill({ body: Buffer.from(MODEL).fill(7, 1000, 2000), headers: cors }); });
  hits.length = 0;
  await page.getByRole('button', { name: /Download the model/ }).click();
  await expect(panel(page)).toHaveAttribute('data-status', 'ready');
  expect(hits).toEqual(['copy-bad', 'site']);
  await page.getByRole('button', { name: 'Run x + x on [1, 2, 3]' }).click();
  await expect(page.getByTestId('ai-out')).toHaveText(/: 2, 4, 6$/);
});

test('a small (site) model with a copy still downloads only from the site', async ({ page }) => {
  const offsite: string[] = [];
  page.on('request', (r) => { if (!r.url().startsWith('http://localhost')) offsite.push(r.url()); });
  await page.route('**/models/test-double-site-copy/model.onnx', (route) => route.fulfill({ body: MODEL }));
  await open(page, 'test-double-site-copy');
  await expect(page.getByTestId('model-note')).toContainText(`from ${new URL(page.url()).host}, once.`);
  await expect(page.getByTestId('model-source').getByRole('link', { name: 'TinyBench’s copy' })).toHaveCount(0);
  await page.getByRole('button', { name: /Download the model/ }).click();
  await expect(panel(page)).toHaveAttribute('data-status', 'ready');
  expect(offsite).toEqual([]);
});

test('cancel stops the download and keeps the button', async ({ page }) => {
  let release!: () => void;
  const held = new Promise<void>((r) => { release = r; });
  await page.route('**/models/test-double/model.onnx', async (route) => {
    await held;
    await route.fulfill({ body: MODEL }).catch(() => {});
  });
  await open(page);
  await page.getByRole('button', { name: /Download the model/ }).click();
  await expect(panel(page)).toHaveAttribute('data-status', 'downloading');
  await expect(page.getByRole('meter', { name: 'Model download progress' })).toBeVisible();
  await page.getByRole('button', { name: 'Cancel' }).click();
  await expect(panel(page)).toHaveAttribute('data-status', 'needed');
  release();
  expect(await page.evaluate(() => (window as any).ai.listSavedModels())).toEqual([]);
});

test('a model that needs WebGPU says so on a device without it', async ({ page }) => {
  await page.addInitScript(() => { Object.defineProperty(Navigator.prototype, 'gpu', { get: () => undefined }); });
  await open(page, 'test-double-gpu');
  await expect(panel(page)).toHaveAttribute('data-status', 'unsupported');
  await expect(panel(page)).toContainText('This tool needs WebGPU');
  await expect(page.getByRole('button', { name: /Download/ })).toHaveCount(0);
  await expect(page.getByTestId('model-note')).toBeVisible();
});

test('a device that reports too little memory gets a clear message', async ({ page }) => {
  await page.addInitScript(() => { Object.defineProperty(Navigator.prototype, 'deviceMemory', { get: () => 0.25 }); });
  await page.goto('/ai-selftest/');
  await page.waitForFunction(() => (window as any).ai); // set when the page's module has run
  await page.evaluate(() => {
    const ai = (window as any).ai;
    ai.registerModels({ ...ai.modelSpec('test-double'), id: 'test-big', memoryMB: 4096 });
    return ai.checkModel(ai.modelSpec('test-big'), { webgpu: false, opfs: true, memoryGB: 0.25 });
  }).then((r) => expect(r).toEqual({ ok: false, reason: expect.stringContaining('needs about 4 GB of memory') }));
});

test('a plain http:// address (not localhost) says why, not "this browser"', async ({ page }) => {
  await page.goto('/ai-selftest/');
  await page.waitForFunction(() => (window as any).ai);
  const r = await page.evaluate(() => {
    const ai = (window as any).ai;
    return [
      ai.checkModel(ai.modelSpec('test-double'), { webgpu: false, opfs: false, secure: false }),
      ai.checkModel(ai.modelSpec('test-double'), { webgpu: false, opfs: false, secure: true }),
    ];
  });
  expect(r[0]).toEqual({ ok: false, reason: expect.stringContaining('need a secure address') });
  expect(r[0].reason).toContain('http://localhost');
  expect(r[1]).toEqual({ ok: false, reason: expect.stringContaining('can’t save AI models') });
});

test('clearModels erases saved and partial models', async ({ page }) => {
  await open(page);
  await page.getByRole('button', { name: /Download the model/ }).click();
  await expect(panel(page)).toHaveAttribute('data-status', 'ready');
  await page.evaluate(() => (window as any).ai.clearModels());
  await expect(panel(page)).toHaveAttribute('data-status', 'needed');
  expect(await page.evaluate(async () => {
    const names: string[] = [];
    for await (const k of (await navigator.storage.getDirectory() as any).keys()) names.push(k);
    return names;
  })).not.toContain('ai-models');
});

for (const scheme of ['light', 'dark'] as const) {
  test(`accessibility: model panel before and after download, ${scheme}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await open(page);
    await page.evaluate((s) => { document.documentElement.dataset.scheme = s; }, scheme);
    const scan = async () => (await new AxeBuilder({ page }).include('.tool-root').withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()).violations.map((v) => v.id);
    await page.waitForTimeout(400);
    expect(await scan()).toEqual([]);
    await page.getByRole('button', { name: /Download the model/ }).click();
    await expect(panel(page)).toHaveAttribute('data-status', 'ready');
    expect(await scan()).toEqual([]);
  });
}

test('the notice names exactly which model downloads, linked to its page at the pinned version', async ({ page }) => {
  await openTool(page, 'portrait-blur');
  const src = page.getByTestId('model-note').getByTestId('model-source');
  await expect(src).toHaveText('Model: onnx-community/depth-anything-v2-small · Apache-2.0 license · version 4472b73');
  await expect(src.getByRole('link', { name: 'onnx-community/depth-anything-v2-small' })).toHaveAttribute('href', 'https://huggingface.co/onnx-community/depth-anything-v2-small/tree/4472b7362082ad9968fee890ca0f1e5aca36b93d');
});

test('every catalog model can be named exactly: repo, license and pinned version', () => {
  for (const m of catalogModels) {
    const s = modelSource(m);
    expect(s, m.id).not.toBeNull();
    expect(s!.license, m.id).toBeTruthy();
    expect(s!.version, m.id).toMatch(/^[0-9a-f]{7}$/);
    expect(s!.url, m.id).toMatch(m.from === 'github' ? /^https:\/\/github\.com\// : /^https:\/\/huggingface\.co\//);
  }
});

test('every catalog model has TinyBench’s copy on the model hub (TOOL-159)', () => {
  for (const m of catalogModels) {
    expect(m.mirror, `${m.id}: copy it with mirror.py and add it to MIRRORS in ai-catalog.js`).toBeTruthy();
    expect(m.mirror!.repo, m.id).toMatch(/^pshetye\/[\w.-]+$/);
    expect(m.mirror!.revision, m.id).toMatch(/^[0-9a-f]{40}$/);
  }
});
