// Screenshot Beautifier (TOOL-124): paste → styled → copy, pixel-exact output at 2×, frames,
// sizes, redaction and annotations.
import AxeBuilder from '@axe-core/playwright';
import { readFileSync } from 'node:fs';
import type { Page } from '@playwright/test';
import { test, expect, openTool, settleToolTransitions, download } from './helpers';
import { fitScale, layout } from '../src/lib/beautify';

/** Makes a fake screenshot (fine 1-pixel detail) in the page and pastes it, as ⌘V would. */
async function paste(page: Page, w = 1600, h = 1000, number = '1234 5678 9012') {
  await page.evaluate(async ([w, h, number]) => {
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const g = c.getContext('2d')!;
    g.fillStyle = '#ffffff'; g.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 2) for (let x = (y / 2) % 2; x < w; x += 7) { g.fillStyle = `rgb(${(x * 3) % 255} ${(y * 5) % 255} 90)`; g.fillRect(x, y, 1, 1); }
    g.fillStyle = '#111'; g.font = '28px sans-serif'; g.fillText(`Account number ${number}`, 100, 200);
    const blob = await new Promise<Blob>((r) => c.toBlob((b) => r(b!), 'image/png'));
    const dt = new DataTransfer();
    dt.items.add(new File([blob], 'image.png', { type: 'image/png' }));
    window.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true }));
  }, [w, h, number] as const);
  await expect(page.getByTestId('sb-preview')).toBeVisible();
}

/** Pixels of a PNG file, decoded in the page: a region as RGBA bytes. */
async function region(page: Page, path: string, x: number, y: number, w: number, h: number) {
  return page.evaluate(async ([b, x, y, w, h]) => {
    const bmp = await createImageBitmap(new Blob([new Uint8Array(b as number[])]));
    const c = document.createElement('canvas'); c.width = bmp.width; c.height = bmp.height;
    const g = c.getContext('2d')!; g.drawImage(bmp, 0, 0);
    return { w: bmp.width, h: bmp.height, px: [...g.getImageData(x as number, y as number, w as number, h as number).data] };
  }, [[...readFileSync(path)], x, y, w, h] as const);
}

test('paste, then copy: two actions, styled by default', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await openTool(page, 'screenshot-beautifier');
  await paste(page);
  // Default: 2× (high-density), 64 points of padding on a gradient.
  const l = layout(1600, 1000, { density: 2, padding: 64, frame: 'none', aspect: 0 });
  await expect(page.getByTestId('sb-size')).toHaveText(`${l.w * 2} × ${l.h * 2}`);
  await page.getByRole('button', { name: 'Copy image' }).click();
  await expect(page.getByTestId('sb-status')).toContainText('Copied a');
  const copied = await page.evaluate(async () => {
    const [item] = await navigator.clipboard.read();
    const bmp = await createImageBitmap(await item.getType('image/png'));
    const c = document.createElement('canvas'); c.width = bmp.width; c.height = bmp.height;
    const g = c.getContext('2d')!; g.drawImage(bmp, 0, 0);
    return { w: bmp.width, h: bmp.height, corner: [...g.getImageData(2, 2, 1, 1).data] };
  });
  expect([copied.w, copied.h]).toEqual([l.w * 2, l.h * 2]);
  expect(copied.corner.slice(0, 3)).not.toEqual([255, 255, 255]); // the gradient, not blank
});

test('at 2× the screenshot is copied pixel for pixel', async ({ page }) => {
  await openTool(page, 'screenshot-beautifier');
  await paste(page);
  // The source, for comparison.
  const src = await page.evaluate(() => {
    const c = document.createElement('canvas'); c.width = 1600; c.height = 1000;
    const g = c.getContext('2d')!;
    g.fillStyle = '#ffffff'; g.fillRect(0, 0, 1600, 1000);
    for (let y = 0; y < 1000; y += 2) for (let x = (y / 2) % 2; x < 1600; x += 7) { g.fillStyle = `rgb(${(x * 3) % 255} ${(y * 5) % 255} 90)`; g.fillRect(x, y, 1, 1); }
    return [...g.getImageData(400, 400, 200, 120).data];
  });
  const d = await download(page, () => page.getByRole('button', { name: 'Download PNG' }).click());
  expect(d.name).toBe('screenshot.styled@2x.png');
  const l = layout(1600, 1000, { density: 2, padding: 64, frame: 'none', aspect: 0 });
  const out = await region(page, d.path, l.x * 2 + 400, l.y * 2 + 400, 200, 120);
  expect(out.px).toEqual(src);
});

test('window frame, sizes, watermark and output scale', async ({ page }) => {
  await openTool(page, 'screenshot-beautifier');
  await paste(page);
  await page.getByRole('radio', { name: 'Dark window' }).click();
  await page.getByLabel('Address bar text (optional)').fill('example.com/dashboard');
  await page.getByLabel('Shape').selectOption({ label: '16:9' });
  await page.getByLabel('Watermark or handle (optional)').fill('@tinybench');
  await page.getByRole('radio', { name: '1×' }).click();
  const d = await download(page, () => page.getByRole('button', { name: 'Download PNG' }).click());
  const r = await region(page, d.path, 0, 0, 1, 1);
  expect(r.w / r.h).toBeCloseTo(16 / 9, 2);
  const l = layout(1600, 1000, { density: 2, padding: 64, frame: 'dark', aspect: 16 / 9 });
  expect([r.w, r.h]).toEqual([l.w, l.h]);
  // The dark title bar sits above the screenshot.
  const bar = await region(page, d.path, l.x + 200, l.y + 4, 1, 1);
  expect(Math.max(...bar.px.slice(0, 3))).toBeLessThan(60);
  await page.getByRole('radio', { name: '3×' }).click();
  await expect(page.getByTestId('sb-size')).toHaveText(`${l.w * 3} × ${l.h * 3}`);
  // Transparent background.
  await page.getByRole('radio', { name: 'Transparent' }).click();
  await page.getByRole('radio', { name: '1×' }).click();
  const t = await download(page, () => page.getByRole('button', { name: 'Download PNG' }).click());
  expect((await region(page, t.path, 1, 1, 1, 1)).px[3]).toBe(0);
});

test('pixelate and blur hide text; boxes, arrows and labels can be removed', async ({ page }) => {
  await openTool(page, 'screenshot-beautifier');
  await paste(page);
  const canvas = page.getByTestId('sb-preview');
  const l = layout(1600, 1000, { density: 2, padding: 64, frame: 'none', aspect: 0 });
  /** Screen point for a screenshot pixel (measured each time: clicking controls can scroll the page). */
  const at = async (x: number, y: number) => {
    await canvas.scrollIntoViewIfNeeded();
    const box = (await canvas.boundingBox())!;
    return { x: box.x + ((l.x + x / 2) / l.w) * box.width, y: box.y + ((l.y + y / 2) / l.h) * box.height };
  };
  const dragOn = async (a: [number, number], b: [number, number]) => {
    const p = await at(...a), q = await at(...b);
    await page.mouse.move(p.x, p.y); await page.mouse.down();
    await page.mouse.move((p.x + q.x) / 2, (p.y + q.y) / 2); await page.mouse.move(q.x, q.y); await page.mouse.up();
  };
  // The text area's detail is gone: neighbouring pixels now mostly match (blocks).
  const detail = async (path: string) => {
    const r = await region(page, path, l.x * 2 + 120, l.y * 2 + 175, 400, 40);
    let changes = 0;
    for (let i = 4; i < r.px.length; i += 4) if (i % 1600 && Math.abs(r.px[i] - r.px[i - 4]) + Math.abs(r.px[i + 1] - r.px[i - 3]) > 6) changes++;
    return changes;
  };
  const before = await download(page, () => page.getByRole('button', { name: 'Download PNG' }).click());
  const was = await detail(before.path); // read now: the next download has the same name
  await page.getByRole('radio', { name: 'Pixelate' }).click();
  await dragOn([80, 160], [560, 230]);
  await page.getByRole('radio', { name: 'Blur' }).click();
  await dragOn([900, 600], [1300, 800]);
  await page.getByRole('radio', { name: 'Box', exact: true }).click();
  await dragOn([1000, 100], [1400, 300]);
  await page.getByRole('radio', { name: 'Arrow' }).click();
  await dragOn([700, 500], [950, 250]);
  await page.getByRole('radio', { name: 'Text' }).click();
  await page.getByLabel('Text to place').fill('New!');
  const p = await at(1100, 900);
  await page.mouse.click(p.x, p.y);
  for (const n of ['Pixelated area 1', 'Blurred area 2', 'Box 3', 'Arrow 4', 'Text 5: “New!”']) await expect(page.getByRole('button', { name: `Remove ${n}` })).toBeVisible();

  const after = await download(page, () => page.getByRole('button', { name: 'Download PNG' }).click());
  const now = await detail(after.path);
  expect(now).toBeLessThan(was / 5);

  await page.getByRole('button', { name: 'Remove Box 3' }).click();
  await expect(page.getByRole('button', { name: /Remove Box/ })).toHaveCount(0);
});

test('a solid box leaves nothing, and pixelated or blurred numbers can hardly be told apart', async ({ page }) => {
  test.setTimeout(150_000);
  // Two screenshots that differ only in the number, covered the same way: what still differs
  // between the results is what someone could read the number from.
  const NUMBERS = ['1234 5678 9012', '8087 3365 2741'];
  const l = layout(1600, 1000, { density: 2, padding: 64, frame: 'none', aspect: 0 });
  const area = { x: 90, y: 150, w: 460, h: 80 };
  const saved: Record<string, number[][]> = {};
  for (const n of NUMBERS) {
    await openTool(page, 'screenshot-beautifier');
    await paste(page, 1600, 1000, n);
    for (const how of ['none', 'Solid box', 'Pixelate', 'Blur']) {
      if (how !== 'none') {
        await page.getByRole('radio', { name: how }).click();
        const canvas = page.getByTestId('sb-preview');
        await canvas.scrollIntoViewIfNeeded();
        const box = (await canvas.boundingBox())!;
        const at = (x: number, y: number) => [box.x + ((l.x + x / 2) / l.w) * box.width, box.y + ((l.y + y / 2) / l.h) * box.height] as const;
        await page.mouse.move(...at(area.x, area.y)); await page.mouse.down();
        await page.mouse.move(...at(area.x + area.w, area.y + area.h), { steps: 3 }); await page.mouse.up();
      }
      const d = await download(page, () => page.getByRole('button', { name: 'Download PNG' }).click());
      (saved[how] ??= []).push((await region(page, d.path, l.x * 2 + 100, l.y * 2 + 165, 430, 50)).px);
      if (how !== 'none') await page.getByRole('button', { name: /^Remove / }).click();
    }
  }
  /** The largest difference in brightness between the two, 0 to 255. */
  const apart = ([a, b]: number[][]) => a.reduce((m, v, i) => Math.max(m, Math.abs(v - b[i])), 0);
  expect(apart(saved.none)).toBeGreaterThan(200);
  expect(new Set(saved['Solid box'][0].map((v, i) => `${i % 4}:${v}`)).size, 'one flat color').toBe(4);
  expect(apart(saved['Solid box'])).toBe(0);
  expect(apart(saved.Pixelate)).toBeLessThan(60);
  expect(apart(saved.Blur)).toBeLessThan(40);
});

test('a huge screenshot stays within the canvas limit', async ({ page }) => {
  test.setTimeout(90_000);
  await openTool(page, 'screenshot-beautifier');
  await paste(page, 5000, 3200);
  await page.getByRole('radio', { name: '3×' }).click();
  await expect(page.getByText('Scaled down to about 16 megapixels')).toBeVisible();
  const [w, h] = (await page.getByTestId('sb-size').textContent())!.split(' × ').map(Number);
  expect(w * h).toBeLessThanOrEqual(16_000_000);
});

test('layout maths', () => {
  const l = layout(1000, 600, { density: 2, padding: 50, frame: 'light', aspect: 0 });
  expect(l).toMatchObject({ w: 600, h: 436, x: 50, sw: 500, sh: 300, bar: 36 });
  const sq = layout(1000, 600, { density: 1, padding: 0, frame: 'none', aspect: 1 });
  expect([sq.w, sq.h, sq.x, sq.y]).toEqual([1000, 1000, 0, 200]);
  expect(fitScale(sq, 3, 16_000_000)).toBe(3);
  expect(fitScale(sq, 5, 16_000_000)).toBe(4);
});

for (const scheme of ['light', 'dark'] as const) {
  test(`accessibility (${scheme})`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await openTool(page, 'screenshot-beautifier');
    await page.evaluate((s) => { document.documentElement.dataset.scheme = s; }, scheme);
    await settleToolTransitions(page);
    const empty = await new AxeBuilder({ page }).include('.tool-root').withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
    expect(empty.violations.map((x) => `${x.id}: ${x.nodes[0]?.target}`)).toEqual([]);
    await paste(page);
    await page.getByRole('radio', { name: 'Light window' }).click();
    await settleToolTransitions(page);
    const v = await new AxeBuilder({ page }).include('.tool-root').withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
    expect(v.violations.map((x) => `${x.id}: ${x.nodes[0]?.target}`)).toEqual([]);
  });
}
