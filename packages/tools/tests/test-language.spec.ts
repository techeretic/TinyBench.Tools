// The tools whose text is all in message files (#64), in the test language: every screen a person
// can get to has no plain English left, nothing is cut off on a phone, and the tool still works.
import { readFileSync } from 'node:fs';
import type { Page } from '@playwright/test';
import { PDFDocument, PDFName } from 'pdf-lib';
import sharp from 'sharp';
import { allowConsole, dng, expect, failDevices, fakeDevices, FIXTURES, makeWebm, openInTestLanguage, plainEnglish, test } from './helpers';

/** These write 0,5. The others write 0.5. */
const COMMA = ['es', 'pt-BR', 'fr', 'de'];

const file = (name: string) => FIXTURES + name;
const broken: { name: string; mimeType: string; buffer: Buffer } = { name: 'broken.pdf', mimeType: 'application/pdf', buffer: Buffer.from('not a PDF') };
const add = (page: Page, files: string | string[] | typeof broken | (typeof broken)[]) => page.locator('input[type=file]').first().setInputFiles(files);
const button = (page: Page, name: string | RegExp) => page.locator('.tool-root').getByRole('button', { name }).first();

/** No plain English, and no sideways scrolling, on the screen as it is now. */
async function clean(page: Page, ...allowed: (string | RegExp)[]) {
  expect(await plainEnglish(page, allowed)).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 'fits the width').toBeLessThanOrEqual(0);
}

test.use({ viewport: { width: 412, height: 900 } });

test('base64', async ({ page }) => {
  await openInTestLanguage(page, 'base64');
  await clean(page, 'Base64');
  await page.getByRole('radio').nth(1).click();
  await page.locator('textarea').first().fill('%%%');
  await expect(page.locator('.error')).toBeVisible();
  await clean(page, 'Base64');
});

test('merge-pdf', async ({ page }) => {
  await openInTestLanguage(page, 'merge-pdf');
  await clean(page);
  await add(page, [file('alpha.pdf'), file('beta.pdf')]);
  await expect(page.locator('.tool-root li')).toHaveCount(2);
  const [d] = await Promise.all([page.waitForEvent('download'), button(page, /Mérgé PDFs/).click()]);
  expect(d.suggestedFilename()).toMatch(/mérgéd\.pdf/);
  await clean(page);
  await add(page, file('locked.pdf'));
  await expect(page.locator('.error')).toBeVisible();
  await clean(page);
  await page.locator('.tool-root li').nth(2).getByRole('button').last().click();
  await add(page, broken);
  await expect(page.locator('.error')).toBeVisible();
  await clean(page);
});

test('compress-pdf', async ({ page }) => {
  await openInTestLanguage(page, 'compress-pdf');
  await clean(page);
  await add(page, file('text.pdf'));
  for (const level of [1, 0]) {
    await page.locator('button.panel').nth(level).click();
    await button(page, /Çómpréss PDF/).click();
    await expect(page.locator('.savings')).toBeVisible();
    await clean(page);
  }
});

test('split-pdf', async ({ page }) => {
  await openInTestLanguage(page, 'split-pdf');
  await clean(page);
  await add(page, file('alpha.pdf'));
  const split = button(page, /Splít PDF/);
  const save = async (name: RegExp) => {
    const [d] = await Promise.all([page.waitForEvent('download'), split.click()]);
    expect(d.suggestedFilename()).toMatch(name);
    await expect(page.locator('.ok')).toBeVisible();
    await clean(page);
  };
  await save(/splít\.zíp/); // several files
  await page.locator('input[type=checkbox]').check();
  await save(/éxtráçt\.pdf/); // one file
  for (const bad of ['4-x', '9-12', '']) {
    await page.locator('input[type=text]').fill(bad);
    await expect(page.locator('.error')).toBeVisible();
    await clean(page);
  }
  await page.getByRole('radio').nth(1).click();
  await clean(page);
  await page.getByRole('radio').nth(2).click();
  await clean(page);
  for (const f of [file('locked.pdf'), broken]) {
    await add(page, f);
    await expect(page.locator('.error')).toBeVisible();
    await clean(page);
  }
});

test('organize-pdf', async ({ page }) => {
  await openInTestLanguage(page, 'organize-pdf');
  await clean(page);
  await add(page, file('alpha.pdf'));
  await expect(page.locator('.tool-root .panel')).toHaveCount(5);
  await clean(page); // some pages may still be on their way
  await expect(page.locator('.tool-root .panel img')).toHaveCount(5);
  await page.locator('.panel input[type=checkbox]').first().check();
  await page.locator('.panel').first().getByRole('button', { name: /Móvé ríght/ }).click();
  await clean(page);
  const save = async (name: RegExp, file: RegExp) => {
    const [d] = await Promise.all([page.waitForEvent('download'), button(page, name).click()]);
    expect(d.suggestedFilename()).toMatch(file);
  };
  await save(/Sávé PDF/, /órgáñízéd\.pdf/);
  await save(/Éxtráçt/, /éxtráçtéd\.pdf/);
  await button(page, /Séléçt áll/).click();
  await clean(page);
  await add(page, file('locked.pdf'));
  await expect(page.locator('.error')).toBeVisible();
  await clean(page);
});

test('images-to-pdf', async ({ page }) => {
  await openInTestLanguage(page, 'images-to-pdf');
  await clean(page, 'JPG');
  await add(page, [file('landscape.jpg'), file('blocks.png')]);
  await clean(page, 'JPG', 'A4');
  const [d] = await Promise.all([page.waitForEvent('download'), button(page, /Çréáté PDF/).click()]);
  expect(d.suggestedFilename()).toMatch(/ímágés\.pdf/);
  await page.getByRole('radio').nth(2).click(); // no orientation for pages that fit their image
  await clean(page, 'JPG', 'A4');
  await add(page, { name: 'broken.webp', mimeType: 'image/webp', buffer: Buffer.from('x') });
  await button(page, /Çréáté PDF/).click();
  await expect(page.locator('.error')).toBeVisible();
  await clean(page, 'JPG', 'A4', 'The source image could not be decoded.'); // the browser's own text
});

test('pdf-to-images', async ({ page }) => {
  await openInTestLanguage(page, 'pdf-to-images');
  await clean(page, 'JPG');
  await add(page, file('beta.pdf'));
  // The button says which page it is at. Keep every text it has: drawing a page takes a moment.
  await page.locator('.tool-root .btn.primary').evaluate((b) => {
    new MutationObserver(() => { document.body.dataset.said = (document.body.dataset.said ?? '') + b.textContent; }).observe(b, { characterData: true, childList: true, subtree: true });
  });
  await button(page, /Çóñvért/).click();
  await expect(page.locator('.tool-root .panel img')).toHaveCount(3);
  expect(await page.evaluate(() => document.body.dataset.said)).toMatch(/Réñdéríñg págé 2 óf 3/);
  await clean(page, 'JPG');
  const save = async (name: RegExp, file: RegExp) => {
    const [d] = await Promise.all([page.waitForEvent('download'), button(page, name).click()]);
    expect(d.suggestedFilename()).toMatch(file);
  };
  await save(/Dówñlóád áll/, /ímágés\.zíp/);
  await save(/Dówñlóád ~/, /págé-001\.png/);
  for (const f of [file('locked.pdf'), broken]) {
    await add(page, f);
    await button(page, /Çóñvért/).click();
    await expect(page.locator('.error')).toBeVisible();
    await clean(page, 'JPG');
  }
});

test('rotate-pdf', async ({ page }) => {
  await openInTestLanguage(page, 'rotate-pdf');
  await clean(page);
  await add(page, file('mixed.pdf'));
  await expect(page.locator('.page-thumb img')).toHaveCount(3);
  await clean(page);
  await page.locator('.page-thumb').first().click();
  await clean(page);
  const [d] = await Promise.all([page.waitForEvent('download'), button(page, /Sávé rótátéd/).click()]);
  expect(d.suggestedFilename()).toMatch(/rótátéd\.pdf/);
  for (const f of [file('locked.pdf'), broken]) {
    await add(page, f);
    await expect(page.locator('.error')).toBeVisible();
    await clean(page);
  }
});

test('pdf-page-numbers', async ({ page, errors }) => {
  await openInTestLanguage(page, 'pdf-page-numbers');
  await clean(page);
  for (const f of [file('locked.pdf'), broken]) {
    await add(page, f);
    await expect(page.locator('.error')).toBeVisible();
    await clean(page);
  }
  await add(page, file('mixed.pdf'));
  const preview = page.locator('.panel img');
  await expect(preview).toBeVisible();
  await clean(page);
  // The numbers on the pages are in the page's language too.
  expect(await page.locator('#pn-format').inputValue()).toMatch(/Págé \{n\} óf \{total\}/);
  const [d] = await Promise.all([page.waitForEvent('download'), button(page, /Ñúmbér 3 págés/).click()]);
  expect(d.suggestedFilename()).toMatch(/ñúmbéréd\.pdf/);
  await page.locator('#pn-format').selectOption('custom');
  await clean(page, '{n}', '{total}');
  await page.locator('#pn-custom').fill('{n} 🚀');
  await expect(page.locator('.error')).toContainText('🚀');
  await clean(page, '{n}', '{total}');
  await page.route('**/vendor/fonts/manifest-*.json', (r) => r.fulfill({ status: 500 }));
  await page.locator('input[type=checkbox]').nth(1).check(); // bold has fonts of its own
  await expect(page.locator('.error')).toContainText('fóñts');
  await clean(page, '{n}', '{total}');
  allowConsole(errors, /500 \(Internal Server Error\)/);
});

test('watermark-pdf', async ({ page }) => {
  await openInTestLanguage(page, 'watermark-pdf');
  await clean(page);
  for (const f of [file('locked.pdf'), broken]) {
    await add(page, f);
    await expect(page.locator('.error')).toBeVisible();
    await clean(page);
  }
  await add(page, file('mixed.pdf'));
  await expect(page.locator('.panel img')).toBeVisible();
  await clean(page);
  const text = page.locator('input[type=text]');
  expect(await text.inputValue()).toMatch(/ÇÓÑFÍDÉÑTÍÁL/); // written on the pages in the page's language
  await page.locator('.chip').nth(1).click();
  await expect(text).toHaveValue(/DRÁFT/);
  await page.getByRole('radio').nth(1).click();
  await clean(page);
  const [d] = await Promise.all([page.waitForEvent('download'), button(page, /Wátérmárk 3 págés/).click()]);
  expect(d.suggestedFilename()).toMatch(/wátérmárkéd\.pdf/);
  await text.fill('🚀');
  await expect(page.locator('.error')).toContainText('🚀');
  await clean(page);
});

test('sign-pdf', async ({ page }) => {
  await openInTestLanguage(page, 'sign-pdf');
  await clean(page);
  for (const f of [file('locked.pdf'), broken]) {
    await add(page, f);
    await expect(page.locator('.error')).toBeVisible();
    await clean(page);
  }
  await add(page, file('form.pdf'));
  await expect(page.locator('.sign-stage > img')).toBeVisible();
  // The names of the form's fields and choices come from the PDF.
  const fields = ['Full name', 'Notes', 'Agree', 'Country', 'Plan', /^(India|USA|UK|Basic|Pro)$/, ...await page.locator('.sign-grid option').allTextContents().then((all) => all.filter((o) => !o.includes('~')))];
  await clean(page, ...fields);
  const place = button(page, /Pláçé sígñátúré/);
  await place.click(); // nothing drawn yet
  await expect(page.locator('.error')).toBeVisible();
  await clean(page, ...fields);
  const pad = page.locator('.sign-pad');
  await pad.scrollIntoViewIfNeeded();
  const box = (await pad.boundingBox())!;
  await page.mouse.move(box.x + 30, box.y + 60);
  await page.mouse.down();
  await page.mouse.move(box.x + 150, box.y + 100, { steps: 5 });
  await page.mouse.up();
  await place.click();
  await expect(page.locator('.sign-item[data-kind=image]')).toHaveCount(1);
  await page.getByRole('radio', { name: /Týpé/ }).click();
  await place.click();
  await expect(page.locator('.error')).toBeVisible();
  await clean(page, ...fields);
  await page.getByRole('radio', { name: /Úplóád/ }).click();
  await place.click();
  await expect(page.locator('.error')).toBeVisible();
  await clean(page, ...fields);
  await page.locator('input[type=file]').nth(1).setInputFiles(file('blocks.png'));
  await clean(page, ...fields);
  await page.locator('#sp-text').fill('123');
  await button(page, /Ádd téxt/).click();
  await expect(page.locator('.sign-item')).toHaveCount(2);
  await clean(page, ...fields);
  const [d] = await Promise.all([page.waitForEvent('download'), button(page, /Sávé sígñéd PDF/).click()]);
  expect(d.suggestedFilename()).toMatch(/sígñéd\.pdf/);
  await page.getByLabel('Full name').fill('🚀');
  await button(page, /Sávé sígñéd PDF/).click();
  await expect(page.locator('.error').last()).toContainText('Full name');
  await clean(page, ...fields);
});

test('redact-pdf', async ({ page }) => {
  await openInTestLanguage(page, 'redact-pdf');
  await clean(page);
  for (const f of [file('locked.pdf'), broken, file('blocks.png')]) {
    await add(page, f);
    await expect(page.locator('.error')).toBeVisible();
    await clean(page);
  }
  // Boxes from Find Personal Info, which comes with a list of them.
  const placed = (pages: object) => ({ name: 'alpha.redact.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ pages })) });
  const box = { x: 0.1, y: 0.1, w: 0.2, h: 0.1 };
  const pdf = { name: 'alpha.pdf', mimeType: 'application/pdf', buffer: readFileSync(file('alpha.pdf')) };
  await page.locator('input[type=file]').first().setInputFiles([pdf, placed({ 2: [box, { ...box, y: 0.5 }] })]);
  await expect(page.getByRole('status')).toContainText('2 bóxés wéré pláçéd');
  await expect(page.locator('.rd-stage img')).toBeVisible();
  await expect(page.locator('.rd-box')).toHaveCount(2);
  await clean(page, 'Find Personal Info');
  const search = async (q: string, says: RegExp) => {
    await page.locator('#rd-q').fill(q);
    await button(page, /Bóx áll mátçhés/).click();
    await expect(page.getByRole('status')).toContainText(says);
    await clean(page);
  };
  await search('page 3', /1 mátçh óñ págé 3/);
  await search('alpha', /5 mátçhés óñ págés 1, 2, 3, 4, 5/);
  await search('nothing', /Ñó mátçhés/);
  // Every text of the button while it saves: a page takes a moment.
  await page.locator('.btn.primary').evaluate((b) => {
    new MutationObserver(() => { document.body.dataset.said = (document.body.dataset.said ?? '') + b.textContent; }).observe(b, { characterData: true, childList: true, subtree: true });
  });
  const [d] = await Promise.all([page.waitForEvent('download'), button(page, /Sávé rédáçtéd PDF/).click()]);
  expect(d.suggestedFilename()).toMatch(/rédáçtéd\.pdf/);
  await expect(page.locator('.ok')).toContainText('5 págés');
  expect(await page.evaluate(() => document.body.dataset.said)).toMatch(/Págé 2 óf 5/);
  await clean(page);
});

// Not here: the engine failing to load or to write a file, which a page can't be made to show.
test('protect-pdf and unlock-pdf', async ({ page }) => {
  await openInTestLanguage(page, 'protect-pdf');
  await clean(page);
  for (const f of [file('locked.pdf'), broken]) {
    await add(page, f);
    await expect(page.locator('.error')).toBeVisible();
    await clean(page);
  }
  await openInTestLanguage(page, 'protect-pdf');
  // Loading the engine takes a moment: hold it back to see what the page says.
  let go = () => {};
  const held = new Promise<void>((r) => { go = r; });
  await page.route('**/qpdf.wasm', async (r) => { await held; await r.continue(); });
  await add(page, file('alpha.pdf'));
  await expect(page.locator('.tool-root')).toContainText('Lóádíñg thé PDF éñgíñé');
  await clean(page);
  go();
  await page.locator('#pp-pw').fill('123');
  await page.locator('#pp-pw2').fill('12');
  await expect(page.locator('.error')).toBeVisible();
  await page.locator('input[type=checkbox]').nth(1).uncheck();
  await clean(page);
  await page.locator('#pp-pw2').fill('123');
  await button(page, /Prótéçt PDF/).click();
  const save = page.locator('.result-card').getByRole('button');
  const [locked] = await Promise.all([page.waitForEvent('download'), save.click()]);
  expect(locked.suggestedFilename()).toMatch(/prótéçtéd\.pdf/);
  await clean(page);

  await openInTestLanguage(page, 'unlock-pdf');
  await clean(page);
  for (const f of [broken, file('alpha.pdf'), file('restricted.pdf')]) {
    await add(page, f);
    await expect(page.locator(f === broken ? '.error' : f === file('alpha.pdf') ? '.ok' : '.btn.primary')).toBeVisible();
    await clean(page);
  }
  await button(page, /Rémóvé réstríçtíóñs/).click();
  await expect(page.locator('.result-card')).toBeVisible();
  await clean(page);
  await openInTestLanguage(page, 'unlock-pdf');
  await page.locator('.dz-sample').click();
  await expect(page.locator('#up-pw')).toBeVisible();
  await clean(page, /\bsample\b/); // the sample's real password
  await page.locator('#up-pw').fill('wrong');
  await button(page, /Úñlóçk PDF/).click();
  await expect(page.locator('.error')).toContainText('ñót çórréçt');
  await clean(page, /\bsample\b/);
  await page.locator('#up-pw').fill('sample');
  await button(page, /Úñlóçk PDF/).click();
  const [open] = await Promise.all([page.waitForEvent('download'), save.click()]);
  expect(open.suggestedFilename()).toMatch(/úñlóçkéd\.pdf/);
});

test('searchable-pdf', async ({ page }) => {
  test.setTimeout(120_000);
  await openInTestLanguage(page, 'searchable-pdf');
  const panel = page.getByTestId('model-panel');
  await expect(panel).toHaveAttribute('data-status', 'needed');
  // The languages are named by the browser. The model's own name and licence stay as they are.
  const languages = await page.locator('#sp-lang option').allTextContents();
  const ok = [/[\w-]+\/tessdata[\w-]*/, ...languages, 'Apache-2.0', 'localhost', /·? ?[0-9a-f]{7}\b/];
  await clean(page, ...ok);
  for (const f of [file('locked.pdf'), broken, file('blocks.png')]) {
    await add(page, f);
    await expect(page.locator('.error')).toBeVisible();
    await clean(page, ...ok);
  }
  await add(page, file('photos.pdf')); // pages without text
  await expect(page.locator('.dropzone')).toContainText('photos.pdf');
  await clean(page, ...ok); // the button waits for the data
  await panel.getByRole('button').click();
  await expect(panel).toHaveAttribute('data-status', 'ready', { timeout: 60_000 });
  await page.evaluate(() => {
    new MutationObserver(() => { document.body.dataset.said = (document.body.dataset.said ?? '') + (document.querySelector('[data-testid=sp-progress]')?.textContent ?? ''); }).observe(document.querySelector('.tool-root')!, { characterData: true, childList: true, subtree: true });
  });
  const run = button(page, /Máké séárçháblé/);
  await run.click();
  await button(page, /Stóp/).click();
  await expect(page.locator('.error')).toContainText('Ñóthíñg wás sávéd', { timeout: 60_000 });
  await clean(page, ...ok);
  await run.click();
  const result = page.getByTestId('sp-result');
  await expect(result).toBeVisible({ timeout: 60_000 });
  await clean(page, ...ok);
  expect(await page.evaluate(() => document.body.dataset.said)).toMatch(/Stártíñg thé téxt réádér.*Réádíñg págé 1 óf/s);
  const [d] = await Promise.all([page.waitForEvent('download'), result.getByRole('button').click()]);
  expect(d.suggestedFilename()).toMatch(/séárçháblé\.pdf/);
  await add(page, file('alpha.pdf')); // every page has text already
  await expect(page.locator('.dropzone')).toContainText('alpha.pdf');
  await run.click();
  await expect(result).toContainText('5 págés álréádý hád téxt');
  await clean(page, ...ok);
});

test('pdf-metadata', async ({ page }) => {
  await openInTestLanguage(page, 'pdf-metadata');
  await clean(page);
  for (const f of [file('locked.pdf'), broken]) {
    await add(page, f);
    await expect(page.locator('.error')).toBeVisible();
    await clean(page);
  }
  // With the second copy of the metadata (XMP), which the page mentions.
  const doc = await PDFDocument.load(readFileSync(file('text.pdf')));
  doc.catalog.set(PDFName.of('Metadata'), doc.context.register(doc.context.stream('<x/>')));
  await page.locator('input[type=file]').first().setInputFiles({ name: 'text.pdf', mimeType: 'application/pdf', buffer: Buffer.from(await doc.save()) });
  await expect(page.locator('#pm-title')).toHaveValue('Secret Plan');
  await expect(page.locator('.tool-root')).toContainText('XMP métádátá');
  await clean(page, 'XMP');
  await page.locator('#pm-title').fill('123');
  const save = async (name: RegExp, file: RegExp) => {
    const [d] = await Promise.all([page.waitForEvent('download'), button(page, name).click()]);
    expect(d.suggestedFilename()).toMatch(file);
  };
  await save(/Sávé édítéd PDF/, /édítéd\.pdf/);
  await save(/Rémóvé áll métádátá/, /çléáñ\.pdf/);
});

test('image-compressor', async ({ page }) => {
  await openInTestLanguage(page, 'image-compressor');
  await clean(page);
  await add(page, [file('landscape.jpg'), file('blocks.png')]);
  await expect(page.locator('.savings')).toBeVisible();
  // A table of files scrolls sideways inside its own box.
  await clean(page);
});

test('image-converter', async ({ page }) => {
  await openInTestLanguage(page, 'image-converter');
  await page.getByRole('radio', { name: 'JPEG' }).click();
  await clean(page, 'JPG');
  await add(page, file('blocks.png'));
  await expect(page.locator('table.list tr')).toHaveCount(1);
  await add(page, { name: 'broken.png', mimeType: 'image/png', buffer: Buffer.from('x') });
  await expect(page.locator('.error')).toBeVisible();
  await add(page, { name: 'photo.dng', mimeType: '', buffer: Buffer.from('x') });
  await expect(page.getByTestId('ic-elsewhere')).toBeVisible();
  await clean(page, 'JPG');
});

test('image-resizer', async ({ page }) => {
  await openInTestLanguage(page, 'image-resizer');
  await clean(page);
  await add(page, [file('landscape.jpg'), file('blocks.png')]);
  await expect(page.locator('table.list tr')).toHaveCount(2);
  for (const i of [2, 3, 4]) { await page.getByRole('radio').nth(i).click(); await clean(page); }
  await button(page, /Résízé 2/).click();
  await expect(button(page, /Sávé/)).toBeVisible();
  await clean(page);
  await add(page, { name: 'broken.png', mimeType: 'image/png', buffer: Buffer.from('x') });
  await expect(page.locator('.error')).toBeVisible();
  await clean(page);
});

const brokenImage = { name: 'broken.png', mimeType: 'image/png', buffer: Buffer.from('x') };
/** Presses a button that downloads something, and gives the file's name. */
async function saved(page: Page, name: string | RegExp) {
  const [d] = await Promise.all([page.waitForEvent('download'), button(page, name).click()]);
  return d.suggestedFilename();
}

test('image-cropper', async ({ page }) => {
  await openInTestLanguage(page, 'image-cropper');
  await clean(page);
  await add(page, brokenImage);
  await expect(page.locator('.error')).toBeVisible();
  await clean(page);
  await add(page, file('landscape.jpg'));
  await expect(page.locator('.crop-box')).toBeVisible();
  await clean(page);
  await button(page, /Çróp/).click();
  await expect(page.locator('.result-card')).toBeVisible();
  await clean(page);
  expect(await saved(page, /Dówñlóád/)).toMatch(/landscape.*çróppéd.*jpg/);
});

test('image-color-picker', async ({ page }) => {
  await openInTestLanguage(page, 'image-color-picker');
  await clean(page);
  await add(page, brokenImage);
  await expect(page.locator('.error')).toBeVisible();
  await clean(page);
  await add(page, file('blocks.png'));
  await expect(page.getByTestId('icp-palette').locator('.icp-swatch')).toHaveCount(3);
  const hex = /#[0-9a-f]{6}/;
  await clean(page, hex, 'JSON');
  await button(page, /Píçk thís/).click();
  await expect(page.locator('.icp-list li')).toHaveCount(1);
  await clean(page, hex, 'JSON');
  expect(await saved(page, /Dówñlóád/)).toMatch(/pálétté/);
  await page.getByRole('radio', { name: 'JSON' }).click();
  await clean(page, hex, 'JSON');
  // An image over 4096 pixels is scaled down, and the page says so.
  const wide = await page.evaluate(() => {
    const c = document.createElement('canvas');
    c.width = 5000; c.height = 10;
    return c.toDataURL('image/png').split(',')[1];
  });
  await page.locator('input[type=file]').first().setInputFiles({ name: 'wide.png', mimeType: 'image/png', buffer: Buffer.from(wide, 'base64') });
  await expect(page.locator('.tool-root')).toContainText('4096×8');
  await clean(page, hex, 'JSON');
});

test('remove-image-metadata', async ({ page }) => {
  await openInTestLanguage(page, 'remove-image-metadata');
  await clean(page);
  // The camera's own values come from the photo.
  const data = ['TestCam', 'Model X', /secret.*/, 'EXIF', 'XMP', 'IPTC / Photoshop'];
  await add(page, [file('gps.jpg'), file('noise.png')]);
  await expect(page.locator('.kv').first()).toBeVisible();
  await expect(page.locator('.tool-root')).toContainText('GPS lóçátíóñ');
  await clean(page, ...data);
  expect(await saved(page, /Çléáñ çópý/)).toMatch(/gps.*çléáñ.*jpg/);
  expect(await saved(page, /Dówñlóád áll/)).toMatch(/çléáñ-phótós.*zíp/);
  await button(page, /Çléár/).click();
  // Every field and block with a name: a PNG with text, a time and XMP, and a file that is no photo.
  const chunk = (type: string, text: string) => { const b = Buffer.alloc(12 + text.length); b.writeUInt32BE(text.length, 0); b.write(type + text, 4, 'latin1'); return b; };
  const png = readFileSync(file('blocks.png'));
  const withBlocks = (...chunks: Buffer[]) => Buffer.concat([png.subarray(0, 33), ...chunks, png.subarray(33)]);
  await page.locator('input[type=file]').first().setInputFiles([
    { name: 'text.png', mimeType: 'image/png', buffer: withBlocks(chunk('tEXt', 'Zz\0' + '123'), chunk('tIME', '1234567')) },
    { name: 'xmp.png', mimeType: 'image/png', buffer: withBlocks(chunk('iTXt', 'XML:com.adobe.xmp\0<x/>')) },
    { name: 'broken.png', mimeType: 'image/png', buffer: Buffer.from('x') },
  ]);
  await expect(page.locator('.tool-root .panel')).toHaveCount(3);
  await expect(page.locator('.tool-root')).toContainText('Tíméstámp');
  await expect(page.locator('.error')).toBeVisible();
  await clean(page, ...data);
});

test('favicon-generator', async ({ page }) => {
  await openInTestLanguage(page, 'favicon-generator');
  await clean(page, '<head>');
  expect(await page.locator('#fv-n').inputValue()).toMatch(/Mý Síté/);
  expect(await saved(page, /Dówñlóád fávíçóñ/)).toMatch(/fávíçóñs.*zíp/);
  await page.getByRole('radio').nth(1).click(); // from an image
  await clean(page, '<head>');
  await add(page, file('blocks.png'));
  await expect(page.locator('.dropzone')).toContainText('200×100');
  await clean(page, '<head>');
});

// Not here: a file that turns out not to meet the limits, which would be a mistake in the tool.
test('fit-upload', async ({ page }) => {
  await openInTestLanguage(page, 'fit-upload');
  await clean(page);
  const prepare = button(page, /Prépáré/);
  await add(page, brokenImage);
  await prepare.click();
  await expect(page.getByRole('alert')).toBeVisible();
  await clean(page, 'The source image could not be decoded.'); // the browser's own text
  await add(page, file('gps.jpg'));
  await prepare.click();
  await expect(page.getByRole('status')).toContainText('GPS ábséñt');
  await clean(page);
  expect(await saved(page, /Dówñlóád/)).toMatch(/gps-úplóád.*jpg/);
  await page.locator('input[type=checkbox]').check();
  await prepare.click();
  await expect(page.getByRole('status')).toContainText('GPS préséñt');
  await clean(page);
  await page.locator('input[type=number]').nth(2).fill('0.001');
  await prepare.click();
  await expect(page.getByRole('alert')).toBeVisible();
  await clean(page);
});

// The two models are small, and the test server has them (id-photo.spec.ts). Not here: more than one
// face, and a head that is turned, in shadow or cut off. The checks are tested on their own below.
test('id-photo', async ({ page }) => {
  test.setTimeout(120_000);
  await openInTestLanguage(page, 'id-photo');
  // Countries are named by the browser. The models' own names and licences stay as they are.
  const names = await page.evaluate(() => ['US', 'GB', 'IN', 'CA', 'CN'].map((c) => new Intl.DisplayNames(['en'], { type: 'region' }).of(c)!));
  const ok = [...names, /[\w-]+\/[\w.-]+/, 'Apache-2.0', 'MIT', 'localhost', /·? ?[0-9a-f]{7}\b/];
  const panels = page.getByTestId('model-panel');
  await expect(panels).toHaveCount(2);
  for (const p of await panels.all()) await expect(p).toHaveAttribute('data-status', 'needed');
  await clean(page, ...ok);
  const documents = page.locator('#ip-preset');
  for (const id of await documents.locator('option').evaluateAll((all) => all.map((o) => (o as HTMLOptionElement).value))) {
    await documents.selectOption(id);
    await clean(page, ...ok);
  }
  await add(page, brokenImage);
  await expect(page.locator('.error')).toBeVisible();
  await clean(page, ...ok);
  for (const p of await panels.all()) {
    await p.getByRole('button').first().click();
    await expect(p).toHaveAttribute('data-status', 'ready', { timeout: 60_000 });
  }
  await clean(page, ...ok);
  // What it says while it works.
  await page.evaluate(() => {
    new MutationObserver(() => { document.body.dataset.said = (document.body.dataset.said ?? '') + document.querySelector('.tool-root')!.textContent; }).observe(document.querySelector('.tool-root')!, { characterData: true, childList: true, subtree: true });
  });
  await add(page, file('blocks.png'));
  await expect(page.locator('.error')).toContainText('Ñó fáçé', { timeout: 60_000 });
  await clean(page, ...ok);
  await add(page, 'tests/assets/portrait.jpg');
  const list = page.getByTestId('ip-checks');
  await expect(list).toBeVisible({ timeout: 60_000 });
  expect(await page.evaluate(() => document.body.dataset.said)).toMatch(/Fíñdíñg thé fáçé.*Rémóvíñg thé báçkgróúñd/s);
  for (const id of ['cn-visa', 'us-passport']) { await documents.selectOption(id); await clean(page, ...ok); } // with and without an eye line
  await page.locator('#ip-size').fill('110');
  await expect(list.locator('.ip-warn').first()).toBeVisible();
  await clean(page, ...ok);
  expect(await saved(page, /Dówñlóád phótó/)).toMatch(/us-passport-phótó.*jpg/);
  await expect(page.getByTestId('ip-saved')).toContainText('51 × 51 mm');
  await clean(page, ...ok);
  expect(await saved(page, /Dówñlóád príñt shéét/)).toMatch(/us-passport-shéét-4x6.*jpg/);
  await expect(page.getByTestId('ip-saved')).toContainText('6 çópíés');
  await clean(page, ...ok);
});

test('id-photo: every check is in the message file', async () => {
  const { configureTools } = await import('../src/config');
  const { useTestLanguage } = await import('../src/i18n/test-language');
  const { setDisguise } = await import('../src/i18n');
  const { checks, place, PRESETS } = await import('../src/lib/id-photo');
  useTestLanguage();
  try {
    for (const p of PRESETS) {
      const pl = place({ eyeX: 500, eyeY: 400, angle: 0, chinY: 550, crownY: 250 }, p);
      for (const bad of [0, 1, 20]) for (const c of checks(pl, p, { tiltDeg: bad, yaw: bad, light: bad, upscale: bad + 1, crownCut: !!bad })) expect(c.text).toMatch(/^\[.*~\]$/);
    }
  } finally { configureTools({ language: 'en' }); setDisguise(undefined); }
});

// Not here: a camera the RAW decoder doesn't know yet, and a photo too large for this device. They
// need big files.
test('heic-raw-converter', async ({ page }) => {
  await openInTestLanguage(page, 'heic-raw-converter');
  const ok = ['HEIC', 'AVIF', 'EXIF'];
  await clean(page, ...ok);
  const drop = (...files: { name: string; mimeType: string; buffer: Buffer }[]) => page.locator('input[type=file]').first().setInputFiles(files);
  await drop({ name: 'a.png', mimeType: 'image/png', buffer: Buffer.from('x') });
  await expect(page.locator('.error')).toContainText('ísñ’t');
  await clean(page, ...ok);
  await drop({ name: 'a.png', mimeType: 'image/png', buffer: Buffer.from('x') }, { name: 'b.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('x') });
  await expect(page.locator('.error')).toContainText('áréñ’t');
  await clean(page, ...ok);
  const heic = { name: 'phone.heic', mimeType: 'image/heic', buffer: readFileSync('tests/assets/phone-rotated.heic') };
  const raw = { name: 'sensor.dng', mimeType: 'image/x-adobe-dng', buffer: dng() };
  const all = [...ok, 'RAW', /0 EV/, /\w+\.(heic|avif)/, 'TestMaker Phone 12', 'TestCam Model 1'];
  await drop(heic);
  await clean(page, ...all);
  const list = page.getByTestId('hr-list');
  expect(await saved(page, /Çóñvért áñd dówñlóád/)).toBe('phone.jpg');
  await expect(list).toContainText('wíth lóçátíóñ');
  await clean(page, ...all);
  await page.locator('input[type=checkbox]').nth(1).check();
  await saved(page, /Çóñvért áñd dówñlóád/);
  await expect(list).toContainText('lóçátíóñ rémóvéd');
  await page.locator('input[type=checkbox]').nth(0).uncheck();
  await saved(page, /Çóñvért áñd dówñlóád/);
  await expect(list).toContainText('ÉXÍF rémóvéd');
  await clean(page, ...all);
  await page.locator('input[type=checkbox]').nth(0).check();
  await drop(raw, { name: 'bad.heic', mimeType: 'image/heic', buffer: Buffer.from('x') });
  await page.getByRole('radio', { name: 'AVIF' }).click();
  await clean(page, ...all);
  expect(await saved(page, /Çóñvért áll 3/)).toMatch(/çóñvértéd-phótós.*zíp/);
  await expect(page.getByTestId('hr-summary')).toContainText('2 óf 3');
  await expect(list).toContainText('ÉXÍF ñót képt');
  await expect(list.locator('.hr-err')).toBeVisible();
  await clean(page, ...all);
});

/** A plain picture of any size, made in the page. */
async function picture(page: Page, name: string, w: number, h: number, box?: string) {
  const type = name.endsWith('.png') ? 'image/png' : 'image/jpeg';
  const data = await page.evaluate(([w, h, box, type]) => {
    const c = document.createElement('canvas');
    c.width = w as number; c.height = h as number;
    const g = c.getContext('2d')!;
    g.fillStyle = '#2050a0'; g.fillRect(0, 0, c.width, c.height);
    if (box) { g.fillStyle = box as string; g.fillRect(c.width / 4, c.height / 4, c.width / 8, c.height / 8); }
    return c.toDataURL(type as string).split(',')[1];
  }, [w, h, box ?? '', type] as const);
  return { name, mimeType: type, buffer: Buffer.from(data, 'base64') };
}
const notAnImage = { name: 'b.txt', mimeType: 'text/plain', buffer: Buffer.from('x') };

test('photo-editor', async ({ page }) => {
  test.setTimeout(120_000);
  await openInTestLanguage(page, 'photo-editor');
  const ok = ['AVIF'];
  await clean(page, ...ok);
  await add(page, notAnImage);
  await expect(page.locator('.error')).toContainText('Çhóósé phótós');
  await add(page, brokenImage);
  await expect(page.locator('.error')).toContainText('Çóúldñ’t réád broken.png');
  await clean(page, ...ok);
  await openInTestLanguage(page, 'photo-editor');
  await add(page, [file('gps.jpg'), file('blocks.png')]);
  await expect(page.getByTestId('pe-speed')).toBeVisible({ timeout: 20_000 });
  await clean(page, ...ok);
  // Comparing with the original.
  const hold = button(page, /Hóld tó çómpáré/);
  await hold.focus();
  await page.keyboard.down('Space');
  await expect(page.locator('.pe-badge')).toBeVisible();
  await clean(page, ...ok);
  await page.keyboard.up('Space');
  // Crop & rotate.
  await page.getByRole('radio').nth(1).click();
  await expect(page.locator('.crop-box')).toBeVisible();
  await clean(page, ...ok);
  await button(page, /Dóñé/).click();
  // A look of one's own is saved with its name; the ready-made ones have names in the page's language.
  await button(page, /Ñóír/).click();
  await expect(button(page, /Ñóír/)).toHaveAttribute('aria-pressed', 'true');
  await page.locator('#pe-preset').fill('Zz');
  await button(page, /Sávé lóók/).click();
  await expect(button(page, 'Zz')).toHaveAttribute('aria-pressed', 'true');
  await expect(button(page, /Délété “Zz”/)).toBeVisible();
  await clean(page, ...ok);
  expect(await page.evaluate(() => localStorage.getItem('tb:photo-editor:presets'))).toMatch(/^\[\{"name":"Zz","adjust":\{[a-z":,\d-]+\}\}\]$/);
  await button(page, /Délété “Zz”/).click();
  // Color grading files.
  const cube = async (text: string, said: RegExp | string) => {
    await page.locator('.pe-file input').setInputFiles({ name: 'zz.cube', mimeType: 'text/plain', buffer: Buffer.from(text) });
    await expect(page.locator('.tool-root')).toContainText(said);
    await clean(page, 'LUT', ...ok, '.cube', 'LUT_3D_SIZE');
  };
  await cube('LUT_1D_SIZE 4', '1D LÚT');
  await cube('LUT_3D_SIZE 2\n0 0 zz', '“0 0 zz”');
  await cube('0 0 0', 'bétwééñ 2 áñd 128');
  await cube('LUT_3D_SIZE 2\n0 0 0', '8 éñtríés bút hás 1');
  await cube('LUT_3D_SIZE 2\n' + '0 0 0\n'.repeat(8), 'zz (2³)');
  // Saving, one and all.
  expect(await saved(page, /Dówñlóád phótó/)).toMatch(/gps\.édítéd.*jpg/);
  await expect(page.getByTestId('pe-saved')).toBeVisible();
  await page.locator('input[type=checkbox]').check();
  await page.getByRole('radio', { name: 'AVIF' }).click();
  await clean(page, ...ok);
  await page.getByRole('radio', { name: 'JPEG' }).click();
  expect(await saved(page, /Ápplý tó áll 2/)).toMatch(/édítéd-phótós.*zíp/);
  await expect(page.getByTestId('pe-saved')).toContainText('Sávéd 2');
  await clean(page, ...ok);
  // More than 16 megapixels.
  await openInTestLanguage(page, 'photo-editor');
  await page.locator('input[type=file]').first().setInputFiles(await picture(page, 'big.jpg', 5000, 3400));
  await expect(page.getByTestId('pe-speed')).toBeVisible({ timeout: 20_000 });
  await saved(page, /Dówñlóád phótó/);
  await expect(page.getByTestId('pe-saved')).toContainText('16 mégápíxéls');
  await clean(page, ...ok);
  // A browser without WebGL 2.
  await openInTestLanguage(page, 'photo-editor');
  await page.evaluate(() => {
    const get = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, id: string, ...rest: unknown[]) { return id === 'webgl2' ? null : (get as (...a: unknown[]) => unknown).call(this, id, ...rest); } as typeof get;
  });
  await add(page, file('blocks.png'));
  await expect(page.locator('.error')).toContainText('WébGL 2');
  await clean(page, ...ok);
});

test('collage-maker', async ({ page }) => {
  test.setTimeout(120_000);
  await openInTestLanguage(page, 'collage-maker');
  await clean(page);
  await add(page, notAnImage);
  await expect(page.locator('.error')).toContainText('Çhóósé ímágé');
  await add(page, brokenImage);
  await expect(page.locator('.error')).toContainText('broken.png');
  await clean(page);
  await add(page, file('blocks.png'));
  await expect(page.locator('.tool-root')).toContainText('óñé móré phótó');
  await clean(page);
  // Every number of photos has layouts of its own.
  const layouts = page.locator('.cm-layout');
  for (let n = 2; n <= 12; n++) {
    await add(page, file(n % 2 ? 'blocks.png' : 'landscape.jpg'));
    await expect(page.locator('.cm-photos li')).toHaveCount(n);
    await clean(page);
  }
  await layouts.first().click();
  await add(page, file('blocks.png'));
  await expect(page.locator('.error')).toContainText('1 wás léft');
  await clean(page);
  await add(page, [file('blocks.png'), file('landscape.jpg')]);
  await expect(page.locator('.error')).toContainText('2 wéré léft');
  await clean(page);
  await page.locator('.cm-cell').nth(1).focus();
  await clean(page);
  expect(await saved(page, /Dówñlóád 2048/)).toMatch(/çóllágé.*jpg/);
  await expect(page.getByTestId('cm-result')).toBeVisible();
  await clean(page);
});

test('add-text-watermark', async ({ page, errors }) => {
  test.setTimeout(120_000);
  await openInTestLanguage(page, 'add-text-watermark');
  await clean(page);
  expect(await page.locator('#wm-text').inputValue()).toMatch(/Ýóúr ñámé/);
  await add(page, notAnImage);
  await expect(page.locator('.error')).toContainText('ímágés');
  await add(page, brokenImage);
  await expect(page.locator('.error')).toContainText('broken.png');
  await clean(page);
  // It can't be saved either; the browser says why.
  await button(page, /Dówñlóád phótó/).click();
  await expect(page.locator('.error')).toContainText('Sóméthíñg wéñt wróñg');
  await clean(page, 'The source image could not be decoded.');
  await button(page, /Çléár/).click();
  await add(page, file('landscape.jpg'));
  await expect(page.getByTestId('wm-preview')).toBeVisible();
  await clean(page);
  expect(await saved(page, /Dówñlóád phótó/)).toMatch(/landscape.*wátérmárkéd.*jpg/);
  await expect(page.getByTestId('wm-done')).toBeVisible();
  await clean(page, 'landscape');
  await page.locator('input[type=checkbox]').nth(1).check(); // tiled
  await clean(page);
  const kinds = page.getByRole('radiogroup').first().getByRole('radio');
  await kinds.nth(1).click(); // a logo
  await clean(page);
  const logo = page.locator('input[type=file]').nth(1);
  await logo.setInputFiles(brokenImage);
  await expect(page.locator('.error')).toContainText('broken.png');
  await clean(page);
  await logo.setInputFiles(file('blocks.png'));
  await expect(page.locator('.dropzone').nth(1)).toContainText('blocks.png');
  await clean(page);
  await kinds.nth(2).click(); // captions
  await clean(page);
  // A photo over 16 megapixels, on its own and with others.
  await button(page, /Çléár/).click();
  const big = await picture(page, 'big.jpg', 5000, 3400);
  await page.locator('input[type=file]').first().setInputFiles(big);
  await saved(page, /Dówñlóád phótó/);
  await expect(page.getByTestId('wm-done')).toContainText('Ít wás sçáléd');
  await clean(page, 'big');
  await add(page, file('blocks.png'));
  expect(await saved(page, /Dówñlóád áll 2/)).toMatch(/wátérmárkéd-ímágés.*zíp/);
  await expect(page.getByTestId('wm-done')).toContainText('1 wás sçáléd');
  await clean(page);
  await page.locator('input[type=file]').first().setInputFiles(big);
  await saved(page, /Dówñlóád áll 3/);
  await expect(page.getByTestId('wm-done')).toContainText('2 wéré sçáléd');
  await clean(page);
  // The font can't be downloaded.
  await page.route('**/vendor/fonts/**', (r) => r.abort());
  await openInTestLanguage(page, 'add-text-watermark');
  await expect(page.locator('.error')).toContainText('lóád thé fóñt');
  await clean(page);
  allowConsole(errors, /fonts|Failed to load resource/);
});

test('image-compare', async ({ page }) => {
  test.setTimeout(120_000);
  await openInTestLanguage(page, 'image-compare');
  await clean(page);
  await add(page, notAnImage);
  await expect(page.locator('.error')).toContainText('ímágés');
  await add(page, brokenImage);
  await expect(page.locator('.error')).toContainText('fórmát');
  await clean(page);
  const both = async (a: Awaited<ReturnType<typeof picture>>, b: typeof a) => {
    await page.locator('input[type=file]').first().setInputFiles([a, b]);
    await expect(page.getByTestId('ic-stats')).toContainText('PSÑR', { timeout: 30_000 });
    await expect(page.getByTestId('ic-stats')).not.toContainText('…', { timeout: 30_000 });
  };
  const plain = await picture(page, 'a.png', 400, 300);
  const changed = await picture(page, 'b.png', 400, 300, '#ff0000');
  await both(plain, { ...plain, name: 'c.png' });
  await expect(page.getByTestId('ic-stats')).toContainText('ídéñtíçál');
  await clean(page, 'PSNR', 'dB');
  await both(plain, changed);
  for (const i of [0, 1, 2, 3]) { await page.getByRole('radiogroup').first().getByRole('radio').nth(i).click(); await clean(page, 'PSNR'); }
  await expect(page.getByTestId('ic-stats')).toContainText('PSÑR');
  expect(await saved(page, /Dówñlóád dífféréñçé/)).toMatch(/héát-máp/);
  await page.getByRole('radiogroup').nth(1).getByRole('radio').nth(1).click();
  await clean(page, 'PSNR');
  expect(await saved(page, /Dówñlóád dífféréñçé/)).toMatch(/márkéd/);
  expect(await saved(page, /Dówñlóád sídé/)).toMatch(/sídé-bý-sídé/);
  // Two sizes, and more than 16 megapixels.
  await both(plain, await picture(page, 'd.png', 300, 300));
  await expect(page.locator('.tool-root')).toContainText('400 × 300 áñd 300 × 300');
  await clean(page, 'PSNR');
  const big = await picture(page, 'big.png', 5000, 3400);
  await both(big, big);
  await expect(page.locator('.tool-root')).toContainText('16 mégápíxéls');
  await clean(page, 'PSNR');
});

test('image-compare: every verdict is in the message file', async () => {
  const { verdict } = await import('../src/lib/image-compare');
  const en = (await import('../src/i18n/en/image-compare')).default;
  const s = { width: 1, height: 1, mismatchPct: 0, psnr: 50, ms: 0 };
  const said = [[0, 0, 1], [3, 0, 1], [90, 9, 0.99], [90, 9, 0.95], [90, 9, 0.5]].map(([maxDelta, mismatched, ssim]) => en[verdict({ ...s, maxDelta, mismatched, ssim })]);
  expect(said).toEqual([
    'The images are identical, pixel for pixel.', 'No visible difference: the pixels differ only slightly, below the threshold.',
    'Very close: small differences, hard to see.', 'Similar, with some visible differences.', 'Clearly different.',
  ]);
});

test('image-splitter', async ({ page }) => {
  await openInTestLanguage(page, 'image-splitter');
  await clean(page);
  await add(page, brokenImage);
  await expect(page.locator('.error')).toBeVisible();
  await clean(page);
  await add(page, file('blocks.png')); // 200 × 100
  await expect(page.getByTestId('sp-summary')).toContainText('9 tílés');
  await expect(page.getByTestId('sp-summary')).toContainText('1 píxél lárgér');
  await clean(page);
  expect(await saved(page, /Dówñlóád tílés/)).toMatch(/blocks-3x3.*zíp/);
  await expect(page.getByTestId('sp-done')).toContainText('9 tílés');
  await clean(page);
  await page.locator('#sp-gutter').fill('2000');
  await expect(page.locator('.error')).toContainText('tóó wídé');
  await clean(page);
  // Sprites: some empty frames, only empty ones, and none.
  await page.getByRole('radiogroup').nth(1).getByRole('radio').nth(1).click();
  const sheet = await page.evaluate(() => {
    const c = document.createElement('canvas');
    c.width = 128; c.height = 64;
    c.getContext('2d')!.fillRect(0, 0, 64, 64);
    return c.toDataURL('image/png').split(',')[1];
  });
  await page.locator('input[type=file]').first().setInputFiles({ name: 'sheet.png', mimeType: 'image/png', buffer: Buffer.from(sheet, 'base64') });
  await expect(page.getByTestId('sp-summary')).toContainText('2 frámés');
  await clean(page);
  expect(await saved(page, /Dówñlóád tílés/)).toMatch(/sheet-frámés.*zíp/);
  await expect(page.getByTestId('sp-done')).toContainText('1 émptý frámé wás');
  await clean(page);
  await page.locator('#sp-offsetX').fill('64');
  await button(page, /Dówñlóád tílés/).click();
  await expect(page.locator('.error')).toContainText('Évérý frámé');
  await clean(page);
  await page.locator('#sp-frameW').fill('900');
  await expect(page.getByTestId('sp-summary')).toContainText('0 frámés');
  await clean(page);
  // Join.
  await page.getByRole('radiogroup').first().getByRole('radio').nth(1).click();
  await clean(page);
  await add(page, brokenImage);
  await expect(page.locator('.error')).toContainText('broken.png');
  await add(page, [file('blocks.png'), file('landscape.jpg')]);
  await expect(page.locator('.jn-list li')).toHaveCount(2);
  await clean(page);
  expect(await saved(page, /Dówñlóád jóíñéd/)).toMatch(/jóíñéd-vértíçál.*png/);
  await expect(page.getByTestId('jn-done')).toBeVisible();
  await page.getByRole('radiogroup').nth(1).getByRole('radio').nth(1).click();
  await clean(page);
  expect(await saved(page, /Dówñlóád jóíñéd/)).toMatch(/jóíñéd-hórízóñtál.*png/);
  await clean(page);
  const wide = await picture(page, 'big.jpg', 5000, 3000);
  await page.locator('input[type=file]').first().setInputFiles([wide, wide]);
  await page.getByRole('radiogroup').nth(2).getByRole('radio').nth(1).click(); // keep sizes
  await expect(page.locator('.tool-root')).toContainText('sávéd át');
  await clean(page);
});

test('screenshot-beautifier', async ({ page }) => {
  test.setTimeout(120_000);
  await openInTestLanguage(page, 'screenshot-beautifier');
  const ok = ['example.com'];
  await clean(page, ...ok);
  // The clipboard: closed, without an image, and with one.
  const clipboard = (types: string) => page.evaluate((types) => {
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: {
      read: async () => { if (types === 'closed') throw new Error('no'); return [{ types: [types], getType: async () => (await new Promise<Blob>((r) => { const c = document.createElement('canvas'); c.width = 1400; c.height = 900; c.toBlob((b) => r(b!)); })) }]; },
      write: async (items: ClipboardItem[]) => { if (types === 'closed') throw new Error('no'); await items[0].getType('image/png'); },
    } });
  }, types);
  const paste = button(page, /Pásté fróm/);
  await clipboard('closed');
  await paste.click();
  await expect(page.locator('.error')).toContainText('réádíñg');
  await clean(page, ...ok);
  await clipboard('text/plain');
  await paste.click();
  await expect(page.locator('.error')).toContainText('ñó ímágé');
  await clean(page, ...ok);
  await add(page, brokenImage);
  await expect(page.locator('.error')).toContainText('ópéñéd');
  await clean(page, ...ok);
  await clipboard('image/png');
  await paste.click();
  const canvas = page.getByTestId('sb-preview');
  await expect(canvas).toBeVisible();
  await clean(page, ...ok);
  await button(page, /Çópý ímágé/).click();
  await expect(page.getByTestId('sb-status')).toContainText('Çópíéd');
  await clean(page, ...ok);
  await clipboard('closed');
  await button(page, /Çópý ímágé/).click();
  await expect(page.locator('.error')).toContainText('çópýíñg');
  await clean(page, ...ok);
  expect(await saved(page, /Dówñlóád PÑG/)).toMatch(/sçrééñshót.*stýléd@2x.*pñg/);
  await expect(page.getByTestId('sb-status')).toContainText('Sávéd');
  await clean(page, ...ok);
  await page.getByRole('radio', { name: '3×' }).click();
  // Everything that can be drawn.
  const tools = page.getByRole('radiogroup').nth(1).getByRole('radio');
  for (let i = 0; i < 6; i++) {
    await tools.nth(i).click();
    await canvas.scrollIntoViewIfNeeded();
    const b = (await canvas.boundingBox())!;
    await page.mouse.move(b.x + b.width * 0.3, b.y + b.height * (0.3 + i * 0.08));
    await page.mouse.down();
    await page.mouse.move(b.x + b.width * 0.5, b.y + b.height * (0.35 + i * 0.08), { steps: 3 });
    await page.mouse.up();
    await expect(page.locator('.chips .chip')).toHaveCount(i + 1);
    await clean(page, ...ok);
  }
  await expect(page.locator('.chips .chip').nth(2)).toContainText('Lóók héré');
  // Backgrounds and frames.
  const backgrounds = page.getByRole('radiogroup').nth(2).getByRole('radio');
  for (const i of [1, 3, 2]) { await backgrounds.nth(i).click(); await clean(page, ...ok); }
  await page.locator('.pe-file input').setInputFiles(brokenImage);
  await expect(page.locator('.error')).toContainText('báçkgróúñd');
  await page.locator('.pe-file input').setInputFiles(file('blocks.png'));
  await expect(page.locator('.pe-file')).toContainText('Çháñgé');
  await clean(page, ...ok);
  await page.locator('#sb-shadow').selectOption('Glow'); // saved by id
  await page.getByRole('radiogroup').nth(3).getByRole('radio').nth(1).click();
  await clean(page, ...ok);
  // More than 16 megapixels.
  await page.locator('input[type=file]').first().setInputFiles(await picture(page, 'big.jpg', 5000, 3400));
  await expect(page.locator('.tool-root')).toContainText('16 mégápíxéls');
  await clean(page, ...ok);
});

test('json-formatter', async ({ page }) => {
  await openInTestLanguage(page, 'json-formatter');
  await clean(page);
  for (const bad of ['{"a":1,}', "{'a':1}", '["a', '[1 2]', '{"a" 1}', '[1]x', '[01]', '["\\x"]', '["\\u12"]', '[tru]', '["a\nb"]']) {
    await page.locator('textarea').first().fill(bad);
    await expect(page.locator('.error')).toBeVisible();
    await clean(page);
  }
});

test('json-query', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await openInTestLanguage(page, 'json-query');
  const query = page.locator('#jq-q');
  // The examples are queries, shown whole when pointed at.
  const own = ['JSON', /^\$.*/, /^\[\s[^]*\]$/]; // and the result
  await clean(page, ...own);
  await page.locator('.jq-row').first().click();
  await expect(page.locator('.jq-copied').first()).toContainText('Páth çópíéd');
  await clean(page, ...own);
  await page.getByRole('radio').nth(1).click();
  await clean(page, ...own);
  await query.fill('$.zz');
  await expect(page.getByTestId('jq-count')).toContainText('Ñó mátçhés');
  await clean(page, ...own);
  for (const bad of ['x', ' $', '$ ', '$x', '$..', '$.', '$[', '$[01]', '$[99999999999999999]', '$["x', '$["\\u12"]', '$["\\ud800"]', '$["\\q"]', '$["\t"]', '$[?!1]', '$[?!@.x == 1]', '$[?length(@.x)]', '$[?1]', '$[?@.* == 1]', '$[?match(@.x, "x") == true]', '$[?@.x == 01]', '$[?zz(@.x)]', '$[?count(1) > 1]', '$[?length(@.x, 1) > 1]', '$[?length() > 1]', '$[?@.x ==', '$[?@.x == )]', '$[0:1:x]', '$[0 1]']) {
    await query.fill(bad);
    if (bad.trim() !== '$') await expect(page.locator('.error'), bad).toBeVisible();
    // The query itself is repeated above the caret.
    await clean(page, ...own, bad, '!(a == b)', '\\u', 'length(…)', 'length()', 'match()', 'count()', 'zz()', /length, count, match, search, value/);
  }
  await query.fill('$[*]');
  await page.locator('#jq-json').fill(JSON.stringify(Array.from({ length: 501 }, () => 1)));
  await expect(page.locator('.jq-list li')).toHaveCount(500);
  await clean(page, ...own);
  await page.locator('#jq-json').fill('{"x" 1}');
  await expect(page.locator('.error')).toContainText('líñé 1, çólúmñ');
  await clean(page, ...own);
  await page.locator('#jq-json').fill('');
  await clean(page, ...own);
});

test('json-schema-validator', async ({ page }) => {
  await openInTestLanguage(page, 'json-schema-validator');
  const [schema, data, result] = [page.locator('#js-schema'), page.locator('#js-data'), page.getByTestId('js-result')];
  const own = ['JSON', '$ref', 'URI']; // names; places in the data and the schema are below
  const paths = [/#\/[\w/$-]*/];
  await expect(result.locator('li')).toHaveCount(3);
  await clean(page, ...own, ...paths, /'email'|\binteger\b|\bstring\b/);
  await data.fill('{"name":"x","email":"x@x.xx"}');
  await expect(result).toContainText('Válíd:');
  await clean(page, ...own);
  await page.getByRole('radio').filter({ hasText: '7' }).click();
  await clean(page, ...own);
  await page.getByRole('radio', { name: /Áútó/ }).click();

  // Options under a message, which is about the whole document
  await schema.fill('{"oneOf":[{"required":["x"]},{"minProperties":2},{"properties":{"z":{"enum":[1,"x"]}},"required":["z"]}],"not":{"maxProperties":0}}');
  await data.fill('{}');
  await expect(result).toContainText('óptíóñs');
  await clean(page, ...own, ...paths);
  for (const [s, d] of [['{"contains":{"type":"string"},"minItems":3}', '[1]'], ['{"uniqueItems":true,"items":{"multipleOf":2}}', '[1,1]'], ['{"additionalProperties":false,"propertyNames":{"pattern":"z"},"dependentRequired":{"x":["zz"]}}', '{"x":1}'], ['{"const":1}', '2'], ['false', '1']]) {
    await schema.fill(s); await data.fill(d);
    await expect(result.locator('li').first(), s).toBeVisible();
    await clean(page, ...own, ...paths, /'contains'|\bstring\b/);
  }

  // What can't be checked at all
  for (const s of ['', '{', '{"$schema":"x:zz"}', '{"type":1}', '{"type":"zz"}', '{"$ref":"x:zz"}', `{"$ref":"x:${'z'.repeat(80)}"}`, '{"$ref":"#/zz"}', '{"pattern":"("}']) {
    await schema.fill(s);
    await expect(result.locator('.error'), s).toBeVisible();
    // A pattern's error is the browser's own text.
    await clean(page, ...own, '$defs', /Invalid regular expression.*/);
  }
  await schema.fill('{}');
  for (const d of ['', '[1,]']) { await data.fill(d); await expect(result.locator('.error')).toBeVisible(); await clean(page, ...own); }

  await page.getByRole('radio', { name: /Géñéráté/ }).click();
  await clean(page, ...own);
  for (const samples of ['[]', '', '{x', '{"x":1}']) { await page.locator('#js-samples').fill(samples); await clean(page, ...own); }
  await expect(page.getByTestId('js-generated')).toHaveValue(/"type": "object"/);
});

test('xml-formatter', async ({ page }) => {
  await openInTestLanguage(page, 'xml-formatter');
  const names = ['XPath', 'XML', 'JSON', '.json'];
  const mode = (i: number) => page.getByRole('radio').nth(i).click();
  await clean(page, ...names);
  const [d] = await Promise.all([page.waitForEvent('download'), button(page, /Dówñlóád/).click()]);
  expect(d.suggestedFilename()).toMatch(/fórmáttéd.*\.xml/);
  for (const bad of ['', '<x>', '<x><z></x>']) {
    await page.locator('#xf-in').fill(bad);
    await expect(page.locator('.error')).toBeVisible();
    await clean(page, ...names, /: [^:]*(Opening and ending|Premature end|Extra content|Document is empty|Start tag expected).*/); // the browser's own words
  }
  await page.locator('#xf-in').fill(`<r xmlns:z="x:z">${'<x z:k="1">z</x>'.repeat(501)}</r>`);
  await mode(1);
  const expression = page.locator('#xf-expr');
  const out = page.getByTestId('xf-xpath');
  for (const [xpath, says] of [['//x', '501 mátçhés'], ['//x[1]', '1 mátçh'], ['//zz', '0 mátçhés'], ['count(//x)', 'ñúmbér'], ['string(//x)', 'stríñg'], ['1=1', 'bóóléáñ'], ['//q:x', 'Úñkñówñ'], ['//[', 'válíd']]) {
    await expression.fill(xpath);
    await expect(out, xpath).toContainText(new RegExp(says));
    await clean(page, ...names, /<[^>]*>/, ...(xpath === '1=1' ? ['true'] : []));
  }
  await page.locator('#xf-in').fill('<x/>');
  await expression.fill('//q:x');
  await expect(out.locator('.error')).toBeVisible(); // no prefixes at all
  await clean(page, ...names);
  await mode(2);
  await page.locator('#xf-ap').fill('');
  await clean(page, ...names, 'true/false');
  await mode(3);
  await clean(page, ...names);
  await page.locator('#xf-json').fill('{x');
  await expect(page.locator('.error')).toBeVisible();
  await clean(page, ...names);
});

test('csv-viewer', async ({ page }) => {
  await openInTestLanguage(page, 'csv-viewer');
  const names = ['CSV', 'TSV', 'JSON', 'Markdown', /name,age\s+Ada,36/];
  await clean(page, ...names);
  const table = (text: string, name = 'x.csv') => ({ name, mimeType: 'text/csv', buffer: Buffer.from(text) });
  await add(page, table('x,,z,q\n1,2024-01-01,true,z\n2,2024-01-02,false,zz\nz,,,\n'));
  await expect(page.locator('tbody tr')).toHaveCount(3);
  const data = [...names, 'x.csv', '.csv', '.tsv', '.json', 'x.json', 'true', 'false'];
  await clean(page, ...data);
  await expect(page.locator('.csv-table')).toContainText('[Çólúmñ 2');
  for (const c of ['1', '2', '3', '0']) { await page.locator('#csv-sc').selectOption(c); await clean(page, ...data); }
  await page.locator('#csv-q').fill('zzz');
  await expect(page.locator('.csv-empty')).toBeVisible();
  await clean(page, ...data);
  await page.locator('#csv-q').fill('z');
  await clean(page, ...data);
  await page.locator('input[type=checkbox]').first().uncheck();
  for (const f of ['TSV', 'JSON', 'Markdown']) { await page.getByRole('radio', { name: f, exact: true }).click(); await clean(page, ...data); }
  // Quotes that don't fit, and every sign between columns
  for (const text of ['x;z\n1;"2', 'x\tz\n1\t2', 'x|z\n1|2', 'x,z\n1,"2"3\n']) {
    await add(page, table(text));
    await expect(page.getByText('dróp áñóthér', { exact: false })).toBeVisible();
    await expect(page.locator('tbody tr').first()).toBeVisible();
    await clean(page, ...data);
  }
  await expect(page.locator('.tool-root')).toContainText('Tráílíñg qúóté');
  for (const [json, says] of [['[]', 'Éxpéçtéd á JSÓÑ'], ['[1,[2]]', 'Éxpéçtéd évérý'], ['[1', 'JSÓÑ']]) {
    await add(page, table(json, 'x.json'));
    await expect(page.locator('.error')).toContainText(says);
    await clean(page, ...data);
  }
  await add(page, table('[{"x":1}]', 'x.json'));
  await expect(page.locator('.tool-root')).toContainText('sóúrçé');
  await clean(page, ...data);
  await page.getByRole('radio').nth(1).click();
  await clean(page, ...data);
});

test('yaml-json', async ({ page }) => {
  await openInTestLanguage(page, 'yaml-json');
  const names = ['YAML', 'JSON'];
  await clean(page, ...names);
  const input = page.locator('textarea').first();
  await input.fill('x: [1');
  await expect(page.locator('pre.error')).toBeVisible();
  const said = await page.locator('pre.error').innerText(); // the parser's own words
  await clean(page, ...names, said);
  await input.fill('x: 1');
  await page.getByRole('radio').nth(1).click();
  await clean(page, ...names);
  await input.fill('{"x" 1}');
  await expect(page.locator('pre.error')).toBeVisible();
  await clean(page, ...names);
  await input.fill('');
  await clean(page, ...names);
});

test('json-to-typescript', async ({ page }) => {
  await openInTestLanguage(page, 'json-to-typescript');
  const names = ['JSON', 'TypeScript', 'interface', 'type', 'readonly'];
  await clean(page, ...names);
  await page.locator('#j2t-in').fill('{"x":');
  await expect(page.locator('.error')).toBeVisible();
  await clean(page, ...names);
});

test('sql-formatter', async ({ page }) => {
  await openInTestLanguage(page, 'sql-formatter');
  const names = ['PostgreSQL', 'MySQL', 'MariaDB', 'SQLite', 'SQL Server (T-SQL)', 'Oracle PL/SQL', 'BigQuery', 'Snowflake', 'Redshift', 'Spark SQL', 'Trino / Presto', 'DuckDB'];
  await clean(page, ...names, 'SQL');
  await page.locator('textarea').first().fill('select )');
  await expect(page.locator('pre.error')).toBeVisible();
  await clean(page, await page.locator('pre.error').innerText(), ...names, 'SQL');
  await page.getByRole('radio').nth(1).click();
  await clean(page, ...names, 'SQL');
});

test('url-encoder', async ({ page }) => {
  await openInTestLanguage(page, 'url-encoder');
  const parts = ['https:', 'example.com', '/search', /hello.world/, /^lang$/, '#top', 'URL'];
  await expect(page.locator('.kv')).toBeVisible();
  await clean(page, ...parts, /^en$/);
  await page.getByRole('radio').nth(1).click();
  await clean(page, ...parts, /^en$/);
  await page.locator('textarea').first().fill('%zz');
  await expect(page.locator('.error')).toBeVisible();
  await clean(page);
});

test('html-entities', async ({ page }) => {
  await openInTestLanguage(page, 'html-entities');
  await clean(page, '&copy;');
  await page.getByRole('radio').nth(1).click();
  await clean(page);
});

test('diff-checker', async ({ page }) => {
  await openInTestLanguage(page, 'diff-checker');
  await expect(page.locator('.ok')).toHaveText('+3');
  await clean(page); // the sample is a message too, and its last line is longer here
  await page.locator('textarea').evaluateAll((boxes) => boxes.forEach((box, i) => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(box, Array.from({ length: 6000 }, (_, k) => `${i}-${k}`).join('\n'));
    box.dispatchEvent(new Event('input', { bubbles: true }));
  }));
  await expect(page.locator('p.error')).toBeVisible();
  await clean(page);
});

test('regex-tester', async ({ page }) => {
  await openInTestLanguage(page, 'regex-tester');
  const data = [/\w+@\w+\.com/, /^(alice|example|bob|test|[gimsuy])$/, '$<name>'];
  await clean(page, ...data);
  await page.locator('input').last().fill('$2');
  await clean(page, ...data, /example|test/);
  const [pattern, text] = [page.locator('input').first(), page.locator('textarea')];
  await pattern.fill('(');
  await expect(page.locator('.error').first()).toBeVisible();
  await clean(page, /Invalid regular expression.*/, ...data); // the browser's own words
  await pattern.fill('(?<z>x)');
  for (const n of [1, 101, 1001]) { await text.fill('x'.repeat(n)); await clean(page, ...data); }
  await expect(page.locator('.tool-root')).toContainText('Móré tháñ 1,000 mátçhés');
});

test('password-generator', async ({ page }) => {
  await openInTestLanguage(page, 'password-generator');
  for (const length of ['6', '10', '14', '60']) { await page.locator('input[type=range]').fill(length); await clean(page, 'a–z', 'A–Z', 'Il1O0o'); }
  await page.getByRole('radio').nth(1).click();
  await clean(page);
});

test('pdf-to-text', async ({ page }) => {
  await openInTestLanguage(page, 'pdf-to-text');
  await clean(page);
  await add(page, file('text.pdf'));
  await expect(page.locator('textarea')).toBeVisible();
  await page.locator('input[type=search]').fill('e');
  await clean(page);
  await page.locator('input[type=search]').fill('zzzz');
  await clean(page);
  await add(page, file('photos.pdf')); // no text: offers OCR
  await expect(page.getByTestId('model-panel')).toHaveAttribute('data-status', 'needed');
  // The languages are named by the browser. The model's own name and licence stay as they are.
  const languages = await page.locator('#ptt-ocr-lang option').allTextContents();
  await clean(page, /[\w-]+\/tessdata[\w-]*/, ...languages, 'Apache-2.0', 'localhost', /·? ?[0-9a-f]{7}\b/);
});

test('qr-code-generator', async ({ page }) => {
  await openInTestLanguage(page, 'qr-code-generator');
  await expect(page.locator('img')).toBeVisible();
  await clean(page);
  await page.getByRole('radio').nth(1).click();
  await expect(page.locator('img')).toHaveCount(0);
  await clean(page, 'WPA/WPA2/WPA3', 'WEP');
});

// ---------- Image tools that run an AI model ----------

/** What the notice about a model says as it is: its published name, licence and version, and where it comes from. */
const modelText = [/[\w-]+\/[\w.-]+/, 'Apache-2.0', 'BSD-3-Clause', 'MIT', 'localhost', 'huggingface.co', /·? ?[0-9a-f]{7}\b/];

/** Downloads the model in every panel on the page, from the test server. */
async function getModels(page: Page) {
  for (const p of await page.getByTestId('model-panel').all()) {
    await expect(p).toHaveAttribute('data-status', /ready|needed/);
    if (await p.getAttribute('data-status') === 'needed') await p.getByRole('button').first().click();
    await expect(p).toHaveAttribute('data-status', 'ready', { timeout: 60_000 });
  }
}

/** Puts a small stand-in for a large model (tests/assets) in the browser's storage, and opens the tool with it. */
async function withModel(page: Page, slug: string, id: string, name: string, asset: string) {
  await openInTestLanguage(page, slug);
  await page.evaluate(async ([id, name, bytes]) => {
    const root = await (await navigator.storage.getDirectory()).getDirectoryHandle('ai-models', { create: true });
    const dir = await root.getDirectoryHandle(id, { create: true });
    const put = async (n: string, b: BlobPart) => { const w = await (await dir.getFileHandle(n, { create: true })).createWritable(); await w.write(b as FileSystemWriteChunkType); await w.close(); };
    await put(name, new Uint8Array(bytes));
    await put('meta.json', JSON.stringify({ id, name: 'x', bytes: 1, savedAt: new Date().toISOString() }));
  }, [id, name, Array.from(readFileSync(`tests/assets/${asset}/model.onnx`))] as const);
  await openInTestLanguage(page, slug);
  await expect(page.getByTestId('model-panel').first()).toHaveAttribute('data-status', 'ready');
}

/** Keeps every text the tool shows from now on. The function it returns gives them all. */
async function listen(page: Page) {
  await page.evaluate(() => {
    const root = document.querySelector('.tool-root')!;
    document.body.dataset.said = '';
    new MutationObserver(() => { document.body.dataset.said += root.textContent!; }).observe(root, { characterData: true, childList: true, subtree: true });
  });
  return () => page.evaluate(() => document.body.dataset.said!);
}

const png = async (w: number, h: number, name = 'photo.png') => ({ name, mimeType: 'image/png', buffer: await sharp({ create: { width: w, height: h, channels: 3, background: '#a08060' } }).png().toBuffer() });

/** Drags over an element, from and to these parts of it. */
async function drag(page: Page, selector: string, from: number, to: number) {
  await page.locator(selector).scrollIntoViewIfNeeded();
  const r = (await page.locator(selector).boundingBox())!;
  await page.mouse.move(r.x + r.width * from, r.y + r.height * from);
  await page.mouse.down();
  await page.mouse.move(r.x + r.width * to, r.y + r.height * to, { steps: 5 });
  await page.mouse.up();
}

// The model is a stand-in. The real one is 88 MB.
test('object-eraser', async ({ page }) => {
  await openInTestLanguage(page, 'object-eraser');
  await expect(page.getByTestId('model-panel')).toHaveAttribute('data-status', 'needed');
  await clean(page, ...modelText);
  await add(page, brokenImage);
  await expect(page.locator('.error')).toBeVisible();
  await clean(page, ...modelText);
  await add(page, file('landscape.jpg'));
  await expect(page.locator('.tool-root')).toContainText('tó stárt érásíñg');
  await clean(page, ...modelText);
  await withModel(page, 'object-eraser', 'inpaint-v1', 'inpainting_lama_2025jan.onnx', 'inpaint-double');
  await add(page, await png(5000, 4000, 'large.png'));
  await expect(page.locator('.tool-root')).toContainText('lárgér tháñ phóñés çáñ édít');
  await clean(page, ...modelText);
  const said = await listen(page);
  await drag(page, '.oe-mask', 0.4, 0.5);
  await expect(page.getByTestId('oe-info')).toContainText('Fílléd íñ', { timeout: 30_000 });
  expect(await said()).toMatch(/Stártíñg thé módél.*Fíllíñg íñ/s);
  await clean(page, ...modelText);
  expect(await saved(page, /Dówñlóád/)).toMatch(/large-édítéd.*png/);
  await button(page, /Shów órígíñál/).click();
  await clean(page, ...modelText);
  // Filling fails.
  await button(page, /Shów édítéd/).click();
  await page.evaluate(() => { CanvasRenderingContext2D.prototype.putImageData = () => { throw new Error('X'); }; });
  await drag(page, '.oe-mask', 0.2, 0.3);
  await expect(page.locator('.error')).toContainText('fíll thát áréá');
  await clean(page, ...modelText);
});

// The depth model is a stand-in. The real one is 26 MB. The subject model is small, and real.
test('portrait-blur', async ({ page }) => {
  await openInTestLanguage(page, 'portrait-blur');
  await expect(page.getByTestId('model-panel')).toHaveAttribute('data-status', 'needed');
  await clean(page, ...modelText);
  await add(page, brokenImage);
  await expect(page.locator('.error')).toBeVisible();
  await add(page, file('landscape.jpg'));
  await expect(page.locator('.tool-root')).toContainText('dépth módél ábóvé tó stárt');
  await clean(page, ...modelText);
  await withModel(page, 'portrait-blur', 'depth-v1', 'onnx__model_quantized.onnx', 'depth-double');
  await page.locator('input[type=checkbox]').check();
  await expect(page.getByTestId('model-panel')).toHaveCount(2);
  await getModels(page);
  const said = await listen(page);
  await add(page, await png(5000, 4000, 'large.png'));
  const info = page.getByTestId('pb-info');
  await expect(info).toContainText('Dépth réádý', { timeout: 60_000 });
  await expect(page.locator('.tool-root')).toContainText('lárgér tháñ phóñés çáñ édít');
  await clean(page, ...modelText);
  await page.locator('.pb-view').click({ position: { x: 20, y: 20 } });
  await button(page, /Shów dépth máp/).click();
  await clean(page, ...modelText);
  expect(await saved(page, /Dówñlóád/)).toMatch(/large-pórtráít.*jpg/);
  await expect(info).toContainText('réñdéréd íñ');
  await clean(page, ...modelText);
  expect(await said()).toMatch(/Éstímátíñg dépth.*Fíñdíñg thé súbjéçt.*Réñdéríñg át fúll sízé/s);
  // The picture can't be saved.
  await page.evaluate(() => { HTMLCanvasElement.prototype.toBlob = () => { throw new Error('X'); }; });
  await button(page, /Dówñlóád/).click();
  await expect(page.locator('.error')).toContainText('sávé thé phótó');
  await clean(page, ...modelText);
});

// Not here: a result of the fine model, which is 110 MB and needs a graphics chip, and running out of memory.
test('background-remover', async ({ page }) => {
  test.setTimeout(120_000);
  await openInTestLanguage(page, 'background-remover');
  await expect(page.getByTestId('model-panel')).toHaveAttribute('data-status', 'needed');
  await clean(page, ...modelText);
  await page.getByRole('radio').nth(1).click();
  await clean(page, ...modelText);
  await page.getByRole('radio').nth(0).click();
  await add(page, brokenImage);
  await expect(page.locator('.error')).toBeVisible();
  await add(page, 'tests/assets/portrait.jpg');
  await expect(page.locator('.tool-root')).toContainText('módél ábóvé fírst');
  await clean(page, ...modelText);
  await getModels(page);
  const said = await listen(page);
  await button(page, /Rémóvé báçkgróúñd/).click();
  const result = page.getByTestId('bgr-result');
  await expect(result).toBeVisible({ timeout: 60_000 });
  expect(await said()).toMatch(/Stártíñg thé módél.*1 óf 1/s);
  await clean(page, ...modelText);
  expect(await saved(page, /Dówñlóád PNG/)).toMatch(/portrait\.ñó-báçkgróúñd.*png/);
  await add(page, await png(5000, 4000, 'large.png'));
  await expect(page.locator('.dropzone').first()).toContainText('2 ímágés');
  await button(page, /Rémóvé báçkgróúñds.*2 phótós/).click();
  await page.locator('.bgr-thumb').nth(1).click();
  await expect(result).toContainText('4472×3577', { timeout: 60_000 });
  await clean(page, ...modelText);
  const kinds = result.getByRole('radiogroup').first().getByRole('radio');
  for (const k of [1, 2, 3]) { await kinds.nth(k).click(); await clean(page, ...modelText); }
  await result.locator('input[type=file]').setInputFiles(brokenImage);
  await expect(page.locator('.error')).toContainText('báçkgróúñd ímágé');
  await clean(page, ...modelText);
  await result.locator('input[type=file]').setInputFiles(file('blocks.png'));
  await expect(result).toContainText('ímágé çhóséñ');
  await clean(page, ...modelText);
  expect(await saved(page, /Dówñlóád áll/)).toMatch(/ñó-báçkgróúñd.*zíp/);
  await button(page, /Ímágé Çómpréssór/).click();
  await page.waitForURL(/image-compressor/);
});

// The two models are small, and the test server has them. Not here: a photo that a detector fails on.
test('blur-faces', async ({ page }) => {
  test.setTimeout(180_000);
  await openInTestLanguage(page, 'blur-faces');
  await expect(page.getByTestId('model-panel')).toHaveAttribute('data-status', 'needed');
  await clean(page, ...modelText);
  await add(page, brokenImage);
  await expect(page.locator('.error')).toContainText('broken.png');
  await clean(page, ...modelText);
  await add(page, await png(5000, 4000, 'large.png'));
  await expect(page.locator('.tool-root')).toContainText('dróp móré');
  await expect(page.locator('.tool-root')).toContainText('ábóút 16 MP');
  await expect(page.locator('.tool-root')).toContainText('drág bóxés bý háñd');
  await clean(page, ...modelText);
  await page.locator('.tool-root input[type=checkbox]').check();
  await getModels(page);
  await clean(page, ...modelText);
  const summary = page.getByTestId('fb-summary');
  const said = await listen(page);
  await button(page, /Fíñd fáçés áñd plátés/).click();
  await expect(summary).toContainText(/Fóúñd 0 fáçés áñd .*\d pláté/, { timeout: 60_000 });
  await clean(page, ...modelText);
  await page.locator('.tool-root input[type=checkbox]').uncheck();
  await add(page, file('group-gps.jpg'));
  // Saving all before they are checked.
  await button(page, /Dówñlóád áll/).click();
  await expect(page.getByTestId('fb-unchecked')).toContainText('group-gps.jpg');
  await clean(page, ...modelText);
  await button(page, /Fíñd fáçés.*2 phótós/).click();
  await page.locator('.bgr-thumb').nth(1).click();
  await expect(summary).toContainText(/Fóúñd 1[01] fáçés/, { timeout: 120_000 });
  expect(await said()).toMatch(/Stártíñg thé détéçtór.*Fíñdíñg fáçés….*Fíñdíñg líçéñsé plátés….*Fíñdíñg fáçés íñ phótó 2 óf 2/s);
  await clean(page, ...modelText);
  await page.locator('.fb-box').first().click(); // leave one uncovered
  await expect(page.locator('.fb-box.off')).toHaveCount(1);
  await drag(page, '.fb-layer', 0.02, 0.1); // cover more
  await expect(page.locator('.fb-box.manual')).toHaveCount(1);
  await clean(page, ...modelText);
  await page.locator('.tool-root').getByRole('radio').nth(2).click(); // a solid colour
  await clean(page, ...modelText);
  expect(await saved(page, /Dówñlóád JPG/)).toMatch(/group-gps-blúrréd.*jpg/);
  expect(await saved(page, /Dówñlóád áll/)).toMatch(/blúrréd-phótós.*zíp/);
  // Both detectors on two photos: the last thing they can say.
  await page.locator('.tool-root input[type=checkbox]').check();
  await button(page, /Fíñd fáçés áñd plátés.*2 phótós/).click();
  await expect.poll(said, { timeout: 60_000 }).toMatch(/Fíñdíñg líçéñsé plátés íñ phótó 1 óf 2/);
});

test('blur-faces: every box on the photo has a name', async () => {
  const en = (await import('../src/i18n/en/blur-faces')).default;
  for (const k of ['face-on', 'face-off', 'plate-on', 'plate-off', 'manual-on'] as const) expect(en[k]).toContain('{number}: ');
});

test('image-to-text', async ({ page }) => {
  test.setTimeout(120_000);
  await openInTestLanguage(page, 'image-to-text');
  await expect(page.getByTestId('model-panel')).toHaveAttribute('data-status', 'needed');
  // The languages are named by the browser.
  const ok = [...modelText, ...await page.locator('#ocr-lang option').allTextContents(), '.csv'];
  await clean(page, ...ok);
  await add(page, broken);
  await expect(page.locator('.error')).toBeVisible();
  await clean(page, ...ok);
  // Pasted, under a name of its own.
  const table = await page.evaluate(() => new Promise<string>((done) => {
    const c = document.createElement('canvas'); c.width = 1400; c.height = 600;
    const g = c.getContext('2d')!;
    g.fillStyle = '#fff'; g.fillRect(0, 0, 1400, 600); g.fillStyle = '#000'; g.font = '36px sans-serif';
    g.fillText('Monthly order summary', 80, 100);
    [['Item', 'Quantity', 'Price'], ['Apples', '12', '4.50'], ['Oranges', '30', '9.75'], ['Lemons', '8', '2.20']].forEach((r, i) => r.forEach((x, j) => g.fillText(x, 80 + j * 420, 260 + i * 80)));
    c.toBlob((b) => {
      const d = new DataTransfer();
      d.items.add(new File([b!], 'image.png', { type: 'image/png' }));
      window.dispatchEvent(new ClipboardEvent('paste', { clipboardData: d }));
      done('image.png');
    });
  }));
  expect(table).toBe('image.png');
  await expect(page.locator('.dropzone')).toContainText('1 ímágé');
  await expect(page.locator('.tool-root')).toContainText('réçógñítíóñ dátá ábóvé');
  await clean(page, ...ok);
  await getModels(page);
  const said = await listen(page);
  await button(page, /Réád téxt/).click();
  const result = page.getByTestId('ocr-result');
  await expect(result).toContainText(/\d líñés/, { timeout: 60_000 });
  await expect(result).toContainText(/pástéd-1/);
  await expect(button(page, /Çópý ás táblé.*4 róws/)).toBeVisible();
  await clean(page, ...ok);
  await add(page, [file('blocks.png'), 'tests/assets/portrait.jpg']);
  await button(page, /Réád téxt.*3 ímágés/).click();
  await expect(button(page, /Áll ímágés/)).toBeVisible({ timeout: 60_000 });
  expect(await saved(page, /Áll ímágés/)).toMatch(/téxt-fróm-ímágés.*txt/);
  expect(await said()).toMatch(/Stártíñg thé téxt réádér.*Réádíñg thé ímágé.*Réádíñg ímágé 2 óf 3/s);
  await page.locator('.bgr-thumb').nth(1).click();
  await expect(result).toContainText('Ñó téxt fóúñd');
  await clean(page, ...ok);
  await add(page, brokenImage);
  await button(page, /Réád téxt.*4 ímágés/).click();
  await page.locator('.bgr-thumb').nth(3).click();
  await expect(page.locator('.error')).toBeVisible({ timeout: 60_000 });
  await clean(page, ...ok, 'The source image could not be decoded.'); // the browser's own text
});

// The models are small, and the test server has them. Not here: running out of memory (its message is tested
// below) and the line that says the graphics chip was used.
test('image-upscaler', async ({ page }) => {
  test.setTimeout(240_000);
  await openInTestLanguage(page, 'image-upscaler');
  await expect(page.getByTestId('model-panel')).toHaveAttribute('data-status', 'needed');
  const ok = [...modelText, 'MP'];
  await clean(page, ...ok);
  for (const f of [broken, brokenImage]) {
    await add(page, f);
    await expect(page.locator('.error')).toBeVisible();
    await clean(page, ...ok);
  }
  await page.getByRole('radio').nth(1).click();
  await add(page, await png(3000, 2000, 'large.png'));
  await expect(page.locator('.tool-root')).toContainText('smállér tháñ 4×');
  await clean(page, ...ok);
  await getModels(page);
  await button(page, /Úpsçálé 4×/).click();
  await expect(page.getByTestId('up-progress')).toContainText(/Éñlárgíñg: párt \d/, { timeout: 60_000 });
  await clean(page, ...ok);
  await button(page, /Stóp/).click();
  await expect(page.getByTestId('up-progress')).toHaveCount(0, { timeout: 60_000 });
  await expect(page.locator('.error')).toHaveCount(0);
  await add(page, await png(120, 80, 'small.png'));
  await page.locator('.tool-root').getByRole('radio').nth(2).click();
  await button(page, /Úpsçálé 2×/).click();
  const result = page.getByTestId('up-result');
  await expect(result).toBeVisible({ timeout: 120_000 });
  await clean(page, ...ok);
  await result.getByRole('radio').nth(1).click(); // at actual pixels
  await clean(page, ...ok);
  expect(await saved(page, /Dówñlóád PNG/)).toBe('small-2x.png');
  await button(page, /Çómpréss ít/).click();
  await page.waitForURL(/image-compressor/);
});

test('photo-noise-remover and image-upscaler: running out of memory is in the message files', async () => {
  const { configureTools } = await import('../src/config');
  const { useTestLanguage } = await import('../src/i18n/test-language');
  const { setDisguise } = await import('../src/i18n');
  const upscale = await import('../src/lib/upscale'), denoise = await import('../src/lib/photo-denoise-run');
  useTestLanguage();
  try {
    for (const m of [upscale.memoryMessage, denoise.memoryMessage]) {
      expect(m(new Error('std::bad_alloc'))).toMatch(/^\[Thís dévíçé.*~\]$/);
      expect(m(new Error('X'))).toBe('X');
    }
  } finally { configureTools({ language: 'en' }); setDisguise(undefined); }
});

// The model is a stand-in. The real one is 118 MB. Not here: a camera the RAW decoder doesn't know
// yet, which needs a big file, and the lines that name another chip than this machine used.
test('photo-noise-remover', async ({ page }) => {
  test.setTimeout(180_000);
  const ok = [...modelText, 'RAW', 'HEIC', 'AVIF', 'EXIF', 'TIFF', 'ISO', 'TestCam Model 1', 'TestCam', /-déñóíséd[^\s]*/];
  await openInTestLanguage(page, 'photo-noise-remover');
  await expect(page.getByTestId('model-panel')).toHaveAttribute('data-status', 'needed');
  await clean(page, ...ok);
  await add(page, file('landscape.jpg'));
  await expect(page.locator('.tool-root')).toContainText('ór úsé Çlássíç');
  await clean(page, ...ok);
  await withModel(page, 'photo-noise-remover', 'photo-denoise-v1', 'nafnet_sidd_width32_fp16.onnx', 'photo-denoise-double');
  await add(page, file('landscape.jpg'));
  await button(page, /Rémóvé ñóísé/).click();
  await button(page, /Stóp/).click(); // at once: later, the filter keeps the page too busy to be pressed
  await expect(page.getByTestId('pn-progress')).toHaveCount(0, { timeout: 60_000 });
  await expect(page.locator('.error')).toHaveCount(0);
  await button(page, /Çléár/).click();
  await add(page, await png(300, 280));
  let said = await listen(page);
  await button(page, /Rémóvé ñóísé/).click();
  await expect(page.getByTestId('pn-result')).toBeVisible({ timeout: 60_000 });
  expect(await said()).toMatch(/Réádíñg .*photo\.png.*Rémóvíñg ñóísé, párt \d óf \d.*só fár.*ábóút .*léft/s);
  await expect(page.getByTestId('pn-info')).toContainText(/óñ thé (próçéssór|gráphíçs çhíp)/);
  await clean(page, ...ok);
  await button(page, /Çléár/).click();
  await page.locator('.tool-root').getByRole('radio').nth(1).click();
  await clean(page, ...ok);
  const raw = { name: 'sensor.dng', mimeType: 'image/x-adobe-dng', buffer: dng() };
  const result = page.getByTestId('pn-result');
  await add(page, file('landscape.jpg')); // big enough for two parts
  said = await listen(page);
  await button(page, /Rémóvé ñóísé/).click();
  await expect(result).toBeVisible({ timeout: 60_000 });
  expect(await said()).toMatch(/Fíltéríñg, párt 2 óf 2/);
  await button(page, /Çléár/).click();
  await page.locator('.dropzone input[type=file]').setInputFiles(raw);
  await button(page, /Rémóvé ñóísé/).click();
  await expect(result).toBeVisible({ timeout: 60_000 });
  await expect(page.getByTestId('pn-info')).toContainText('16-bít RÁW');
  await clean(page, ...ok);
  const formats = result.getByRole('radiogroup').getByRole('radio');
  for (let i = 1; i < await formats.count(); i++) { await formats.nth(i).click(); await clean(page, ...ok); }
  expect(await saved(page, /Dówñlóád TIFF/)).toMatch(/sensor-déñóíséd.*tif/);
  await formats.first().click();
  await page.locator('.dropzone input[type=file]').setInputFiles([{ name: 'landscape.jpg', mimeType: 'image/jpeg', buffer: readFileSync(file('landscape.jpg')) }, brokenImage]);
  await expect(button(page, /Rémóvé ñóísé.*prévíéw/)).toBeVisible();
  await clean(page, ...ok);
  expect(await saved(page, /Áll 3 phótós/)).toMatch(/déñóíséd-phótós.*zíp/);
  await expect(page.getByTestId('pn-summary')).toContainText('2 óf 3');
  await expect(page.locator('.hr-err')).toContainText('réád ás á phótó');
  await expect(page.locator('.error')).toContainText('1 phótó');
  expect(await said()).toMatch(/Phótó 2 óf 3, párt 2 óf 2/);
  await clean(page, ...ok);
});

test('word-counter', async ({ page }) => {
  await openInTestLanguage(page, 'word-counter');
  await clean(page);
  const text = page.locator('textarea');
  await text.fill('zzzz '.repeat(20));
  await expect(page.locator('.stat').nth(5)).toContainText('5 séç');
  await clean(page, 'zzzz');
  await text.fill('zzzz. '.repeat(1234));
  await expect(page.locator('.stat').nth(5)).toContainText('5 míñ');
  await expect(page.locator('.stat').nth(3)).toContainText('1,234');
  await clean(page, 'zzzz');
});

test('case-converter', async ({ page }) => {
  await openInTestLanguage(page, 'case-converter');
  await page.locator('textarea').fill('zz bb vs zz');
  const styles = ['camelCase', 'PascalCase', 'snake_case', 'kebab-case', 'CONSTANT_CASE', 'dot.case'];
  await clean(page, ...styles, /zz.?bb.?vs.?zz/i);
  await button(page, /Títlé Çásé/).click();
  await expect(page.locator('textarea')).toHaveValue('Zz Bb vs Zz');
  await clean(page, ...styles, /zz.?bb.?vs.?zz/i);
});

test('text-cleaner', async ({ page }) => {
  await openInTestLanguage(page, 'text-cleaner');
  await expect(page.locator('textarea').first()).toHaveValue(/<b>bóld<\/b> “qúótéd”/);
  await clean(page);
  const steps = page.locator('.chip input');
  for (let i = 0; i < await steps.count(); i++) await steps.nth(i).click();
  await page.locator('input[type=text]').first().fill('p+');
  await page.getByLabel('Régéx').check();
  await expect(page.locator('.tool-root')).toContainText(/[1-9] répláçéd/);
  await clean(page);
  await page.locator('input[type=text]').first().fill('(');
  await expect(page.locator('.error')).toBeVisible();
  await clean(page, /Invalid regular expression.*/); // the browser's own text
  await page.locator('input[type=text]').first().fill('');
  await page.locator('textarea').first().fill('one');
  await expect(page.locator('.tool-root')).toContainText('1 líñé ');
  await button(page, /Úsé résúlt/).click();
});

test('find-replace', async ({ page }) => {
  await openInTestLanguage(page, 'find-replace');
  const text = ['$<name>', /zz.*zz/s];
  await expect(page.getByTestId('fr-count-0')).toContainText('3 mátçhés'); // the rule works on the sample in any language
  await page.locator('#fr-text').fill('zz 2026-12-01 zz');
  await expect(page.getByTestId('fr-count-0')).toContainText('1 mátçh ');
  await clean(page, ...text);
  await button(page, /Ádd rúlé/).click();
  await page.locator('#fr-find-1').fill('01');
  await clean(page, ...text);
  await page.locator('.check input').nth(3).check();
  await page.locator('#fr-find-1').fill('(');
  await expect(page.locator('.error')).toBeVisible();
  await clean(page, ...text, /Invalid regular expression.*/); // the browser's own text
  expect(await saved(page, /Dówñlóád/)).toMatch(/répláçéd\.txt/);
  await page.locator('.tool-root').getByRole('button', { name: /Rémóvé rúlé 2/ }).click();
  await button(page, /Úsé ás íñpút/).click();
  await expect(page.locator('#fr-text')).toHaveValue('zz 01/12/2026 zz');
});

test('markdown-editor', async ({ page }) => {
  await openInTestLanguage(page, 'markdown-editor');
  await expect(page.locator('.md-preview')).toContainText('Ýóúr dráft ís sávéd íñ thís brówsér');
  await expect(page.locator('.md-preview pre').first()).toContainText('const greet');
  await clean(page, 'Markdown', '.html');
  // Only what the person wrote is kept, not the sample: it has to follow the page's language.
  const kept = () => page.evaluate(() => localStorage.getItem('pa:markdown-draft'));
  await page.waitForTimeout(500);
  expect(await kept()).toBeNull();
  await page.locator('textarea').fill('# Zz bb\n\n- [x] zz');
  await expect.poll(kept).toBe('# Zz bb\n\n- [x] zz');
  await expect(page.locator('.md-preview input')).toHaveAttribute('aria-label', /Tásk/);
  await clean(page, 'Markdown', '.html');
  for (const i of [1, 2]) { await page.getByRole('radio').nth(i).click(); await clean(page, 'Markdown', '.html'); }
  expect(await saved(page, '.md')).toBe('zz-bb.md');
  // An image from another site.
  await page.getByRole('radio').first().click();
  await page.locator('textarea').fill('# Zz bb\n\n![zz](https://images.example/zz.png)');
  await expect(page.getByTestId('md-blocked')).toBeVisible();
  await clean(page, 'Markdown', '.html');
  page.once('dialog', (d) => { expect(d.message()).toMatch(/Thís délétés ýóúr sávéd dráft/); void d.accept(); });
  await button(page, /Çléár/).click();
  await expect(page.locator('.md-preview')).toContainText('Ñóthíñg tó prévíéw');
  await clean(page, 'Markdown', '.html');
  const [d] = await Promise.all([page.waitForEvent('download'), button(page, '.html').click()]);
  expect(d.suggestedFilename()).toBe('document.html'); // names have no accents
  expect(readFileSync(await d.path(), 'utf8')).toMatch(/<html lang="en-XA">.*<title>\[dóçúméñt/s);
});

test('markdown-editor: the English sample from an earlier visit is not a draft', async ({ page }) => {
  await page.goto('/tools/markdown-editor/', { waitUntil: 'networkidle' });
  const sample = await page.locator('textarea').inputValue();
  expect(sample).toContain('const greet = (name) => `Hello, ${name}!`;');
  await page.evaluate((s) => localStorage.setItem('pa:markdown-draft', s), sample);
  await openInTestLanguage(page, 'markdown-editor');
  await expect(page.locator('textarea')).toHaveValue(/Hélló, Márkdówñ/);
});

test('lorem-ipsum', async ({ page }) => {
  await openInTestLanguage(page, 'lorem-ipsum');
  await clean(page, '<p>');
  await page.getByRole('radio').nth(2).click();
  await page.locator('#li-n').fill('1');
  await page.locator('.check input').nth(1).check();
  await expect(page.locator('.tool-root')).toContainText('1 wórd ');
  await expect(page.locator('textarea')).toHaveValue('<p>Lorem</p>');
  await clean(page, '<p>');
  await button(page, /Régéñéráté/).click();
});

test('slug-generator', async ({ page }) => {
  await openInTestLanguage(page, 'slug-generator');
  const styles = ['kebab-case', 'snake_case', 'dot.case', /[\w-]+-[\w-]+/];
  await clean(page, ...styles);
  await page.getByLabel(/Títlés, óñé pér líñé/).fill('Zz & the zz');
  await expect(page.locator('td.mono')).toHaveText('zz-and-the-zz');
  await page.locator('.check input').nth(1).check();
  await expect(page.locator('td.mono')).toHaveText('zz-zz');
  await clean(page, ...styles);
});

const hexes = /#[0-9a-f]{6}\b/;

test('color-converter', async ({ page }) => {
  await openInTestLanguage(page, 'color-converter');
  const code = ['#fff, rgb(…), hsl(…), oklch(…), tomato', hexes, 'HEX', 'OKLCH', /(rgb|hsl|oklch)\([\d ,.%]+\)/];
  await clean(page, ...code);
  await page.locator('input[type=text]').fill('tomato');
  await expect(page.locator('td.mono').first()).toHaveText('#ff6347');
  await clean(page, ...code);
  await page.locator('input[type=text]').fill('zz');
  await expect(page.locator('.error')).toBeVisible();
  await clean(page, ...code);
});

test('contrast-checker', async ({ page }) => {
  await openInTestLanguage(page, 'contrast-checker');
  await clean(page);
  await expect(page.locator('.stat').first()).toContainText('14.04:1'); // 14.0467, cut down, not rounded up
  await page.locator('input[type=text]').first().fill('#999');
  await expect(page.locator('.stat .error').first()).toHaveText(/Fáíl/);
  await clean(page);
  await page.locator('input[type=text]').first().fill('zz');
  await expect(page.locator('p.error')).toBeVisible();
  await clean(page);
});

test('svg-optimizer', async ({ page, context }) => {
  await openInTestLanguage(page, 'svg-optimizer');
  const code = ['<svg …>…</svg>', 'SVG', 'sun.svg', 'zz.svg', /<\w+>/];
  await clean(page, ...code);
  await add(page, broken);
  await expect(page.locator('.error')).toBeVisible();
  await clean(page, ...code);
  await button(page, /Trý á sámplé/).click();
  await expect(page.locator('#svg-out')).toHaveValue(/^<svg/);
  await clean(page, ...code);
  await button(page, /Çhóósé óptímízátíóñs/).click();
  await page.locator('fieldset').nth(1).locator('input').first().check();
  await expect(page.locator('.tool-root')).toContainText('1 çháñgé ');
  await page.locator('fieldset').first().locator('input').first().uncheck();
  await expect(page.locator('.tool-root')).toContainText('2 çháñgés ');
  await page.locator('#svg-prec').fill('1');
  await expect(page.locator('.tool-root')).toContainText('1 déçímál ');
  await clean(page, ...code);
  for (const i of [1, 2]) { await page.getByRole('radio').nth(i).click(); await clean(page, ...code); }
  await add(page, { name: 'zz.svg', mimeType: 'image/svg+xml', buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 9 9"><path d="M1 1h7v7z"/></svg>') });
  await expect(page.locator('.dz-title')).toContainText('zz.svg');
  expect(await saved(page, /Dówñlóád/)).toBe('zz.min.svg');
  await page.locator('#svg-in').fill(await page.locator('#svg-in').inputValue() + ' ');
  await expect(page.locator('.dz-title')).not.toContainText('zz.svg');
  expect(await saved(page, /Dówñlóád/)).toMatch(/ímágé.*\.min\.svg/);
  await page.locator('#svg-in').fill('<svg><g></svg');
  await expect(page.locator('.error')).toBeVisible();
  await clean(page, ...code, /: .*/s); // what the optimizer says is in English
  // The optimizer can't be loaded.
  await context.route(/svgo\.worker/, (r) => r.fulfill({ status: 404, body: '' }));
  await openInTestLanguage(page, 'svg-optimizer');
  await button(page, /Trý á sámplé/).click();
  await expect(page.locator('.error')).toHaveText(/fáíléd tó lóád/);
  await clean(page, ...code);
});

test('gradient-generator', async ({ page }) => {
  await openInTestLanguage(page, 'gradient-generator');
  await clean(page);
  await button(page, /Ádd stóp/).click();
  await expect(page.locator('code.output')).toHaveText(/^background: linear-gradient\(135deg, #4f46e5 0%, #9537ae 50%, #db2777 100%\);$/);
  await page.locator('.segmented').first().getByRole('radio').nth(1).click();
  await clean(page);
  await page.locator('.segmented').first().getByRole('radio').nth(2).click();
  await clean(page);
  await button(page, /Émbér/).click();
  await button(page, /Révérsé/).click();
  await button(page, /Rémóvé stóp/).click();
  await clean(page);
});

test('palette-generator', async ({ page }) => {
  await openInTestLanguage(page, 'palette-generator');
  const code = [hexes, 'Tailwind', 'brand', 'accent', 'support', 'extra', /^(:root|colors:) \{.*\}$/s]; // the code people copy, and names in it
  await clean(page, ...code);
  for (const i of [0, 1, 3, 4, 5]) { await page.locator('.segmented').first().getByRole('radio').nth(i).click(); await clean(page, ...code); }
  await expect(page.locator('pre.output')).toContainText('--brand-500: #');
  await page.locator('.segmented').nth(1).getByRole('radio').nth(1).click();
  await expect(page.locator('pre.output')).toContainText('"brand": {');
  await page.locator('#pg-t').fill('zz');
  await expect(page.locator('.error')).toBeVisible();
  await clean(page, ...code);
});

test('box-shadow-generator', async ({ page }) => {
  await openInTestLanguage(page, 'box-shadow-generator');
  const code = ['CSS', /^box-shadow: .*;$/s];
  await clean(page, ...code);
  await button(page, /Shárp/).click();
  await expect(page.locator('pre.output')).toHaveText('box-shadow: 6px 6px 0px 0px rgb(22 22 29 / 1);');
  await button(page, /\+ Ádd/).click();
  await button(page, /Rémóvé/).click();
  await page.locator('.check input[type=checkbox]').check();
  await expect(page.locator('pre.output')).toContainText('inset');
  await clean(page, ...code);
});

test('unit-converter', async ({ page }) => {
  await openInTestLanguage(page, 'unit-converter');
  const categories = page.locator('.chips .chip');
  await expect(categories).toHaveCount(10);
  for (let i = 0; i < 10; i++) { await categories.nth(i).click(); await clean(page); }
  await expect(page.locator('.tool-root')).toContainText('10 [Kílóçálóríé'); // a unit inside a sentence
  await page.locator('input').fill('zz');
  await expect(page.locator('.result-card')).toContainText('—');
  await clean(page, 'zz');
});

test('unit-converter: the same numbers in every language, only written another way', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  const { parseNumber } = await import('../src/i18n');
  const { configureTools } = await import('../src/config');
  const all: number[][] = [];
  for (const language of ['en', 'es', 'pt-BR', 'fr', 'de', 'hi', 'mr', 'zh-Hans', 'ko']) {
    await page.goto(`/tools/unit-converter/?lang=${language}`, { waitUntil: 'networkidle' });
    const read = async () => {
      configureTools({ language });
      try { return (await page.locator('td.mono').allTextContents()).map(parseNumber); } finally { configureTools({ language: 'en' }); }
    };
    const numbers: number[] = [];
    for (let i = 0; i < 10; i++) {
      await page.locator('.chips .chip').nth(i).click();
      for (const typed of ['12345,67', '0.5']) { await page.locator('input').fill(typed); numbers.push(...await read()); }
    }
    expect(numbers.every(Number.isFinite)).toBe(true);
    all.push(numbers);
    // The decimal sign of the page, and no thousands separators.
    await page.locator('.chips .chip').first().click();
    await page.locator('input').fill('12345,5');
    await page.locator('.result-card').getByRole('button').last().click();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(COMMA.includes(language) ? '7671,138054' : '7671.138054');
  }
  for (const numbers of all.slice(1)) expect(numbers).toEqual(all[0]);
});

test('focus-timer', async ({ page, context }) => {
  // Kept notifications: the test browser shows none.
  await page.addInitScript(() => {
    const kept: string[] = [];
    class Fake { static permission = 'default'; static requestPermission = async () => (Fake.permission = (window as unknown as { answer?: string }).answer ?? 'denied'); constructor(title: string, o: { body: string }) { kept.push(title, o.body); } }
    Object.assign(window, { Notification: Fake, kept });
  });
  await page.clock.install({ time: new Date('2026-12-06T09:00:00') });
  await openInTestLanguage(page, 'focus-timer');
  await clean(page);
  const notify = page.locator('.ft-opts input').nth(2);
  await notify.click(); // the person says no
  await expect(page.locator('.tool-root')).toContainText('Ñótífíçátíóñs áré blóçkéd');
  await clean(page);
  await page.evaluate(() => { (window as unknown as { answer: string }).answer = 'granted'; });
  await notify.click();
  await expect(notify).toBeChecked();
  await page.clock.pauseAt(new Date((await page.evaluate(() => Date.now())) + 2000));
  await button(page, /Stárt/).click();
  await page.clock.runFor(60_000);
  await expect(page).toHaveTitle(/^\[24:00 · \[Fóçús/);
  await clean(page);
  await button(page, /Páúsé/).click();
  await expect(page).toHaveTitle(/\(páúséd\)/);
  await clean(page);
  await button(page, /Résúmé/).click();
  await page.clock.runFor(24 * 60_000);
  await expect(page.getByTestId('ft-announce')).toHaveText(/Tímé fór á shórt bréák.*Préss Stárt/);
  await expect(page.getByTestId('ft-round')).toHaveText(/1 séssíóñ dóñé/);
  expect(await page.evaluate(() => (window as unknown as { kept: string[] }).kept)).toEqual([expect.stringMatching(/Shórt bréák/), expect.stringMatching(/Tímé fór á shórt bréák.*Préss Stárt/)]);
  await clean(page);
  for (let i = 0; i < 6; i++) await button(page, /Skíp/).click();
  await expect(page.getByTestId('ft-phase')).toHaveText(/Lóñg bréák/);
  await clean(page);
  // A browser without notifications.
  await context.addInitScript(() => { Reflect.deleteProperty(window, 'Notification'); });
  await page.clock.resume();
  await openInTestLanguage(page, 'focus-timer');
  await notify.click(); // off: it was remembered
  await notify.click();
  await expect(page.locator('.tool-root')).toContainText('dóésñ’t súppórt ñótífíçátíóñs');
  await clean(page);
});

test('date-calculator', async ({ page }) => {
  await openInTestLanguage(page, 'date-calculator');
  const date = /[A-Z][a-z]+day, [A-Z][a-z]+ \d+, \d+/; // from the browser, which writes English here
  await page.locator('#dc-a').fill('2024-01-31');
  for (const [to, text] of [['2024-01-31', /0 dáýs.*sámé dáý/], ['2024-02-01', /1 dáý .*ápárt/], ['2025-03-02', /1 ýéár.*1 móñth.*2 dáýs/], ['2023-12-31', /31 dáýs.*béfóré/]] as const) {
    await page.locator('#dc-b').fill(to);
    await expect(page.locator('.result-card')).toHaveText(text);
    await clean(page, date);
  }
  await page.getByRole('radio').nth(1).click();
  await clean(page, date);
  await page.locator('#dc-base').fill('2026-12-04'); // a Friday
  await page.locator('#dc-days').fill('1');
  for (const [sign, text] of [[0, /2026-12-07 · 3 çáléñdár dáýs áftér.*wéékéñds/], [1, /2026-12-03 · 1 çáléñdár dáý béfóré.*wéékéñds/]] as const) {
    await page.locator('.segmented').nth(1).getByRole('radio').nth(sign).click();
    await clean(page, date);
    await page.locator('.check input').check();
    await expect(page.locator('.result-card')).toHaveText(text);
    await clean(page, date);
    await page.locator('.check input').uncheck();
  }
});

test('time-zone-converter', async ({ page }) => {
  await openInTestLanguage(page, 'time-zone-converter');
  // Names of zones, dates from the browser (English here), and offsets.
  const own = [/\d\d:\d\d [AP]M/, /\b(Africa|America|Antarctica|Arctic|Asia|Atlantic|Australia|Europe|Indian|Pacific)\/[\w/-]+/, /[A-Z][a-z]{2}, [A-Z][a-z]{2} \d+/, /UTC[+−]\d\d:\d\d/, 'UTC'];
  await expect(page.locator('#tz-f')).toContainText('Europe/London · [Lóñdóñ');
  await page.locator('#tz-f').selectOption('America/New_York');
  await page.locator('#tz-d').fill('2026-03-09');
  await page.locator('#tz-t').fill('23:30');
  await expect(page.locator('.result-card')).toContainText('(+1 dáý)');
  await clean(page, ...own);
  const rows = page.locator('.result-card tr');
  await page.locator('.result-card input').fill('[lóndon ~~~]'); // found without its accents
  const before = await rows.count();
  await page.keyboard.press('Enter');
  await expect(rows).toHaveCount(before); // London is there already
  await page.locator('.result-card input').fill('berlin');
  await page.keyboard.press('Enter');
  await expect(rows).toHaveCount(before + 1);
  await clean(page, ...own);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('pa:tz-list')!))).toContain('Europe/Berlin'); // saved by its zone
});

test('time-zone-converter: a city is found by its name in the page\'s language', async ({ page }) => {
  for (const [language, typed, zone, shown] of [['es', 'nueva york', 'America/New_York', 'Nueva York'], ['fr', 'Pékin', '', ''], ['de', 'Warschau', 'Europe/Warsaw', 'Warschau'], ['pt-BR', 'xangai', 'Asia/Shanghai', 'Xangai'], ['de', 'Lisbon', 'Europe/Lisbon', 'Lissabon'],
    // Kyjiw today in German; the old "Kiew", the English "Kiev" and "Kyiv" find it too.
    ['de', 'kyjiw', 'Europe/Kiev', 'Kyjiw'], ['de', 'Kiew', 'Europe/Kiev', 'Kyjiw'], ['de', 'Kyiv', 'Europe/Kiev', 'Kyjiw'], ['es', 'Kyiv', 'Europe/Kiev', 'Kiev'], ['fr', 'calcutta', 'Asia/Calcutta', 'Calcutta'], ['en', 'Kolkata', 'Asia/Calcutta', 'Calcutta'],
    ['hi', 'लंदन', 'Europe/London', 'लंदन'], ['mr', 'शांघाय', 'Asia/Shanghai', 'शांघाय'], ['zh-Hans', '纽约', 'America/New_York', '纽约'], ['ko', '런던', 'Europe/London', '런던'], ['ko', '키예프', 'Europe/Kiev', '키이우']]) {
    await page.goto('/tools/slug-generator/');
    await page.evaluate(() => localStorage.setItem('pa:tz-list', '["Asia/Tokyo"]'));
    await page.goto(`/tools/time-zone-converter/?lang=${language}`, { waitUntil: 'networkidle' });
    await page.locator('.result-card input').fill(typed);
    await page.keyboard.press('Enter');
    await expect(page.locator('.result-card tr')).toHaveCount(zone ? 2 : 1);
    if (zone) await expect(page.locator('.result-card tr').last()).toContainText(`${shown}${zone} · UTC`);
  }
});

test('time-zone-converter: the English cities are the ones in the zones', async () => {
  const cities = (await import('../src/i18n/en/cities')).default;
  for (const [key, city] of Object.entries(cities)) {
    const zone = key.replace(/^former:/, ''); // a name that used to be right: it finds the zone, and is never shown
    if (zone === key) expect(city).toBe(zone.split('/').pop()!.replace(/_/g, ' '));
    expect(() => new Intl.DateTimeFormat('en', { timeZone: zone }), zone).not.toThrow();
  }
});

test('invoice-generator', async ({ page }) => {
  await openInTestLanguage(page, 'invoice-generator');
  const own = [/[A-Z]{3}$/, /INV-\d+/, 'A4', /[$€]/, 'zz'];
  await expect(page.locator('.inv-preview img')).toBeVisible();
  await expect(page.locator('#inv-taxl')).toHaveValue(/Táx/);
  await clean(page, ...own);
  await page.locator('#inv-tax').fill('8,87');
  await page.locator('#inv-disc').fill('5');
  await page.locator('#inv-to-name').fill('zz');
  await page.locator('.inv-item input').nth(2).fill('100');
  await button(page, /Ádd ítém/).click();
  await expect(page.locator('.inv-totals')).toContainText('8.87%');
  await expect(page.locator('.inv-preview img')).toBeVisible();
  await clean(page, ...own);
  expect(await saved(page, /Dówñlóád PDF/)).toMatch(/íñvóíçé.*zz.*\.pdf$/);
  await expect(page.getByRole('status')).toContainText('Sávéd ýóúr détáíls');
  await clean(page, ...own);
  const logo = page.locator('.inv-logo-btn input');
  await logo.setInputFiles(broken);
  await expect(page.locator('.error')).toBeVisible();
  await clean(page, ...own);
  await logo.setInputFiles(file('blocks.png'));
  await expect(page.locator('.inv-logo')).toBeVisible();
  await clean(page, ...own);
  await page.locator('#inv-notes').fill('zz\n'.repeat(60));
  await expect(page.locator('.tool-root')).toContainText(/Págé 1 óf \d/);
  await clean(page, ...own);
  await button(page, /Ñéw íñvóíçé/).click();
  await expect(page.locator('#inv-to-name')).toHaveValue('');
});

test('barcode-generator', async ({ page }) => {
  await openInTestLanguage(page, 'barcode-generator');
  const names = [/Code \d+/, /(EAN|UPC|ITF)-\w+/, 'Codabar', 'MSI', /\b[A-Z\d-]{7,}\b/, 'SVG', 'zz', 'CAFÉ'];
  for (const [f, sample] of [['CODE128', 'PRATHAMESH-0042'], ['EAN13', '5901234123457'], ['EAN8', '96385074'], ['UPC', '036000291452'], ['CODE39', 'ABC-1234'], ['ITF14', '15400141288763'], ['codabar', 'A40156B'], ['MSI', '1234567']]) {
    await page.locator('#bc-f').selectOption(f);
    await expect(page.locator('#bc-v')).toHaveValue(sample); // what goes in the barcode is never translated
    await clean(page, ...names);
  }
  await page.locator('#bc-v').fill('zz');
  await expect(page.locator('.error')).toBeVisible();
  await clean(page, ...names);
  await page.locator('#bc-f').selectOption('CODE128');
  await page.locator('#bc-v').fill('CAFÉ');
  await expect(page.locator('.error')).toContainText('áççéñtéd');
  await clean(page, ...names);
  await page.locator('#bc-v').fill('zz-42');
  expect(await saved(page, 'SVG')).toMatch(/bárçódé-code128-zz-42.*\.svg$/);
  expect(await saved(page, 'PNG')).toMatch(/bárçódé-code128-zz-42.*\.png$/);
});

test('hash-generator', async ({ page }) => {
  await openInTestLanguage(page, 'hash-generator');
  const own = [/SHA-\d+/, 'HMAC-', 'Base64', /[0-9a-f]{40,}/, /[\w+/]{27,}=*/];
  await expect(page.locator('.tool-root tr')).toHaveCount(4);
  await clean(page, ...own);
  await page.locator('.tool-root input[type=text]').fill('zz'); // HMAC
  await expect(page.locator('.tool-root tr').first()).toContainText('HMAC-SHA-1');
  await page.locator('.check input').check();
  await clean(page, ...own, /[0-9A-F]{40,}/);
  await page.getByRole('radio').nth(3).click(); // Base64: no upper case to choose
  await expect(page.locator('.check')).toHaveCount(0);
  await clean(page, ...own);
  await page.getByRole('radio').nth(1).click();
  await clean(page, ...own);
  await add(page, file('alpha.pdf'));
  await expect(page.locator('.dz-title')).toContainText('alpha.pdf');
  await expect(page.locator('.tool-root tr')).toHaveCount(4);
  await clean(page, ...own);
});

test('encrypt-decrypt', async ({ page }) => {
  await openInTestLanguage(page, 'encrypt-decrypt');
  const own = ['AES-256-GCM', 'PBKDF2-SHA-256'];
  const box = page.locator('.tool-root textarea').first(), pw = page.locator('input[type=password]'), go = page.locator('.btn.primary').first();
  const run = async (error: boolean) => {
    await go.click();
    await expect(page.locator(error ? '.error' : '.result-card')).toBeVisible();
    await clean(page, ...own);
  };
  await clean(page, ...own);
  await page.locator('.tool-root .btn').first().click(); // the sample
  await expect(box).toHaveValue(/ñórth tráíl/);
  await pw.first().fill('zz');
  await pw.nth(1).fill('z');
  await expect(page.locator('.error')).toBeVisible();
  await clean(page, ...own);
  await pw.nth(1).fill('zz');
  const said = await listen(page);
  await run(false);
  expect(await said()).toMatch(/Éñçrýptíñg/);
  const secret = await page.locator('.result-card textarea').inputValue();
  const decrypt = page.getByRole('radio').nth(3);
  await decrypt.click();
  await clean(page, ...own);
  await box.fill(secret);
  await run(false);
  expect(await said()).toMatch(/Déçrýptíñg/);
  await expect(page.locator('.result-card textarea')).toHaveValue(/ñórth tráíl/);
  for (const [text, password] of [['%%%', 'zz'], ['abcd', 'zz'], [secret, 'y']]) {
    await box.fill(text);
    await pw.first().fill(password);
    await run(true);
  }
  // A file, and a file that had no name.
  await page.getByRole('radio').nth(1).click();
  await clean(page, ...own);
  await page.getByRole('radio').nth(2).click();
  await clean(page, ...own);
  await add(page, file('alpha.pdf'));
  await pw.first().fill('zz');
  await pw.nth(1).fill('zz');
  await go.click();
  await expect(page.locator('.result-card')).toContainText('alpha.pdf.enc');
  await clean(page, ...own, '.enc');
  const { encrypt, packFile } = await import('../src/lib/crypt');
  await add(page, { name: 'zz.enc', mimeType: 'application/octet-stream', buffer: Buffer.from(await encrypt(packFile('', new Uint8Array([1])), 'zz', 1)) });
  await expect(decrypt).toHaveAttribute('aria-checked', 'true');
  await clean(page, 'zz.enc', ...own);
  await go.click();
  await expect(page.locator('.result-card')).toContainText('déçrýptéd');
  await clean(page, 'zz.enc', ...own);
  expect(await saved(page, /Dówñlóád/)).toMatch(/déçrýptéd/);
});

test('encrypt-decrypt: what one language encrypted opens in every other, and so does what was encrypted before', async ({ page }) => {
  // Made with the code as it was before the tool had other languages: a text, and a file with its name.
  const before = [
    'UEFFMQDQDT/8wmE0uuTteGyDVdo1sN3tE5zMSeGkMYFrToKJuRkyT0SYQrjC5cXrZeC3C9qu59lll8kqoQG/LaoyUg==',
    'UEFFMQGukxFW+RWtuoWbexTs8OGfwhBS0L5FVTGz68riWnHN4c12LIwtWI/VKWRWnwH2G/jRcKw+BCXOy2D6RSpOO4gsACbadDV2uh7VveiR',
  ];
  const languages = ['es', 'pt-BR', 'fr', 'de', 'hi', 'mr', 'zh-Hans', 'ko', 'en'];
  const open = async (language: string) => {
    await page.goto(`/tools/encrypt-decrypt/?lang=${language}`, { waitUntil: 'networkidle' });
    await page.waitForFunction(() => !document.querySelector('.tool-loading'));
  };
  const box = page.locator('.tool-root textarea').first(), pw = page.locator('input[type=password]'), go = page.locator('.btn.primary').first();
  const read = async (secret: string, password: string) => {
    await page.getByRole('radio').nth(3).click();
    await box.fill(secret);
    await pw.first().fill(password);
    await go.click();
  };
  const made: string[] = [];
  for (const language of languages) {
    await open(language);
    await box.fill(`Größe ✓ 日本 ${language}`);
    await pw.first().fill('pässwörd 1');
    await pw.nth(1).fill('pässwörd 1');
    await go.click();
    made.push(await page.locator('.result-card textarea').inputValue());
  }
  for (const [i, language] of languages.entries()) {
    await open(language);
    // One made in another language: over the whole loop, each one is opened elsewhere.
    const other = (i + 1) % languages.length;
    await read(made[other], 'pässwörd 1');
    await expect(page.locator('.result-card textarea')).toHaveValue(`Größe ✓ 日本 ${languages[other]}`);
    await read(before[0], 'pässwörd 1');
    await expect(page.locator('.result-card textarea')).toHaveValue('Größe ✓ 日本');
    await read(before[1], 'pässwörd 1');
    await expect(page.locator('.result-card')).toContainText('résumé.txt');
    const [d] = await Promise.all([page.waitForEvent('download'), page.locator('.result-card .btn').click()]);
    expect(d.suggestedFilename()).toBe('résumé.txt');
    expect(readFileSync((await d.path())!, 'utf8')).toBe('file contents ✓\n');
  }
});

test('ssh-key-generator', async ({ page }) => {
  await openInTestLanguage(page, 'ssh-key-generator');
  const own = [/ssh-(ed25519|rsa) \S+/, /-----BEGIN[^]*KEY-----/, 'Ed25519', /RSA \d+/, /id_\w+(\.pub)?/, /SHA256:[\w+/]+/, /\+?-*\[[^\]\n]+\]-*\+[^\0]*\[SHA256\]-*\+/];
  await clean(page, ...own);
  await button(page, /Géñéráté kéý páír/).click();
  await expect(page.getByTestId('sk-private')).toBeVisible();
  // Commands and files to copy have no accents.
  for (const code of ['~/.ssh/authorized_keys', '~/.ssh/id_ed25519', 'chmod 600 ~/.ssh/id_ed25519', 'ssh-keygen -p -f ~/.ssh/id_ed25519', 'ssh-keygen -l']) await expect(page.locator('code').getByText(code, { exact: true })).toHaveCount(1);
  await clean(page, ...own);
  const said = await listen(page);
  await button(page, /Géñéráté áñóthér/).click();
  await expect.poll(said).toMatch(/Géñérátíñg/);
  await page.getByRole('radio').nth(1).click();
  await clean(page, ...own);
  // The browser refuses to make the key.
  await page.evaluate(() => { crypto.subtle.generateKey = (() => Promise.reject(new Error('X'))) as never; });
  for (const type of [0, 1]) {
    await page.getByRole('radio').nth(type).click();
    await button(page, /Géñéráté kéý páír/).click();
    await expect(page.locator('.error')).toContainText(type ? 'Çóúld ñót' : 'Çhóósé RSÁ');
    await clean(page, ...own);
  }
  // A browser without Ed25519.
  await page.addInitScript(() => { crypto.subtle.generateKey = (() => Promise.reject(new Error('X'))) as never; });
  await openInTestLanguage(page, 'ssh-key-generator');
  await expect(page.getByRole('radio')).toHaveCount(2);
  await clean(page, ...own);
});

test('totp-generator', async ({ page }) => {
  await page.clock.install({ time: new Date('2026-12-23T10:00:05Z') });
  await openInTestLanguage(page, 'totp-generator');
  const own = [/^SHA-1$/, 'TinyBench'];
  const codes = page.locator('.result-card .mono');
  await expect(codes.nth(1)).toHaveText(/^\d{6}$/);
  await clean(page, ...own);
  const right = (await codes.first().innerText()).replace(/\s/g, ''), next = await codes.nth(2).innerText();
  for (const [code, text] of [[right, 'Mátçhés thé çúrréñt'], [next, 'Mátçhés thé prévíóús'], [String((+right + 1) % 1e6).padStart(6, '0'), 'Dóésñ’t mátçh']]) {
    await page.locator('#tp-c').fill(code);
    await expect(page.locator('.result-card')).toContainText(text);
    await clean(page, ...own);
  }
  await page.getByRole('radio').nth(1).click();
  await expect(codes.nth(1)).toHaveText(/^\d{8}$/);
  await button(page, /Ñéw séçrét/).click();
  await page.locator('#tp-s').fill('189');
  await expect(page.getByText('Á séçrét úsés óñlý')).toBeVisible();
  await clean(page, ...own);
});

test('certificate-decoder', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2030-01-01T12:00:00Z'));
  await openInTestLanguage(page, 'certificate-decoder');
  const pem = (f: string) => readFileSync(`tests/certs/${f}`, 'utf8');
  // What the certificate says itself, algorithms, and dates from the browser (English here).
  const own = [/[A-Z][a-z]+\s\d+,\s\d{4}\sat\s[\d:]+\sUTC/, /[\w.*@/:-]*example[\w./]*/g, /\b(C|ST|L|O|OU|CN)=[^,]*,? ?/, /Example \w+( \w+)?/, /EC P-\d+/, /(ECDSA|SHA-\d+) with [\w-]+/, /\bRSA\b/, /\b(DNS|URI|IP|OCSP): /, /IP: [\d.a-f:]+/, 'OCSP', /SHA-\d+/, /([0-9A-F]{2}:)+[0-9A-F]{2}/, 'Bäckerei Müller', /old\S*/];
  const cards = page.getByTestId('cd-card'), show = async (text: string, count = 1) => {
    await page.locator('#cd-in').fill(text);
    await expect(cards).toHaveCount(count);
    await clean(page, ...own);
  };
  await clean(page, ...own);
  await button(page, /Trý wíth á sámplé/).click();
  await expect(cards).toContainText('Válíd:');
  await expect(cards).toContainText(/December\s\d+,\s2026\sat\s\d\d:\d\d:\d\d\sUTC/);
  await clean(page, ...own);
  await show(`${pem('leaf.pem')}\n${pem('ca.pem')}`, 2);
  await expect(cards.first()).toContainText('Íssúéd bý çértífíçáté 2');
  await expect(cards.nth(1)).toContainText('ÇÁ çértífíçáté');
  await show(pem('old.pem'));
  await expect(page.getByTestId('cd-status')).toContainText('Éxpíréd');
  await show(pem('req.csr'));
  await show(pem('many.pem')); // every extension, every use of a key, a curve of its own; valid from 2040
  await expect(page.getByTestId('cd-status')).toContainText('Ñót válíd ýét');
  for (const text of ['Çértífíçáté áúthórítý: ýés', 'Páth léñgth límít: 2', 'Régístéréd ÍD', 'Óthér ñámé (tág 0', 'Díréçtórý', '2 sígñéd tíméstámps', '3 býtés', 'çóúld ñót bé déçódéd', 'ÉÇ çústóm çúrvé', 'Éñçíphér óñlý', 'Áñý pólíçý']) await expect(cards).toContainText(text);
  const block = (label: string, body: string) => `-----BEGIN ${label}-----\n${body}\n-----END ${label}-----`;
  const b64 = (...bytes: number[]) => Buffer.from(bytes).toString('base64');
  for (const [label, body, text] of [
    ['CERTIFICATE', b64(0), 'Úñéxpéçtéd éñd'], ['CERTIFICATE', b64(0x30, 0x80, 0), 'Íñdéfíñíté'], ['CERTIFICATE', b64(0x30, 0x85, 1, 1, 1, 1, 1), 'tóó lárgé'],
    ['CERTIFICATE', b64(0x30, 9, 0), 'rúñs pást'], ['CERTIFICATE', b64(0x30, 0, 0), 'Éxtrá dátá'], ['CERTIFICATE REQUEST', b64(0x30, 0), 'çértífíçáté réqúést: '], ['X509 CRL', b64(0x30, 0), 'x509 crl'],
    ['PRIVATE KEY', b64(0), 'príváté kéý'],
  ]) {
    await page.locator('#cd-in').fill(block(label, body));
    await expect(cards).toContainText(text);
    await clean(page, 'x509 crl');
  }
  // A date that isn't one: the first digit of the year becomes a letter.
  const der = Buffer.from(pem('leaf.pem').replace(/-----.*-----|\s/g, ''), 'base64');
  der[der.indexOf(Buffer.from([0x17, 13])) + 2] = 0x5a;
  await page.locator('#cd-in').fill(block('CERTIFICATE', der.toString('base64')));
  await expect(cards).toContainText('Úñréádáblé tímé');
  await clean(page, /“Z\d+Z”/);
  await show('zz !');
  await show(block('CERTIFICATE', 'A'));
});

/** A PDF with a line of text on each page. */
const textPdf = async (...pages: string[]) => {
  const doc = await PDFDocument.create();
  for (const p of pages) doc.addPage([612, 792]).drawText(p, { x: 72, y: 700, size: 14, lineHeight: 30 });
  return { name: 'zz.pdf', mimeType: 'application/pdf', buffer: Buffer.from(await doc.save()) };
};

test('find-personal-info', async ({ page, context }) => {
  await openInTestLanguage(page, 'find-personal-info');
  const own = [...modelText, 'zz.pdf', 'zz.exe', /█+/];
  const box = page.locator('#pi-text'), out = page.getByTestId('pi-out');
  // What the tool reads is English on every page, and it says so before and next to the result.
  await expect(page.getByTestId('pi-no-model')).toBeVisible();
  await expect(page.getByTestId('pi-languages')).toContainText('óñlý Éñglísh');
  await expect(page.getByTestId('pi-check-language')).toHaveCount(0);
  await clean(page, ...own);
  await button(page, /Trý wíth á sámplé/).click();
  await expect(box).toHaveValue(/Name: Maria Lopez/);
  const found = async (count: number) => {
    await button(page, /Fíñd pérsóñál íñfó/).click();
    await expect(page.locator('.pi-list li')).toHaveCount(count);
    await expect(page.getByTestId('pi-check-language')).toBeVisible();
    // The marked text is the person's own.
    await page.locator('.pi-list mark').evaluateAll((all) => { for (const m of all) m.setAttribute('data-no-i18n', ''); });
    await clean(page, ...own);
  };
  await found(8);
  await expect(page.getByTestId('pi-check-names')).toBeVisible();
  await expect(out).toHaveValue(/Name: \[\[ÑÁMÉ ~+\]\]/); // in the page's language: it is the person's own text
  expect(await saved(page, /Dówñlóád$|Dówñlóád ~/)).toMatch(/téxt.*-rédáçtéd\.txt/);
  // One of every kind of finding.
  await box.fill([
    'Name: Zed Zulu', '[10:02] Yan Yak: hello', 'Dear Wim Wolf,', 'Dr. Vic Vale', 'Zulu',
    '-----BEGIN PRIVATE KEY-----\nMII\n-----END PRIVATE KEY-----', `ghp_${'a1'.repeat(18)}`, 'eyJhbGciOiJI.eyJzdWIiOiIx.c2lnbmF0dXJl', 'password: zzzzzz9',
    'NW1 6XE', 'zz@example.com', '4111 1111 1111 1111', 'DE89 3704 0044 0532 0130 00', 'routing 021000021', 'account: 12345678', '078-05-1120', 'AB 12 34 56 C', '2345 6789 0124', 'ABCPE1234F', '046-454-286',
    'passport: X1234567', '192.0.2.1', '2001:db8:0:0:0:0:0:1', 'born 04/12/1987', '+44 20 7946 0958', '221B Baker Street',
  ].join('\n\n'));
  await button(page, /Fíñd pérsóñál íñfó/).click();
  const shown = page.locator('.pi-list');
  for (const rule of ['Ñámé (áftér á lábél)', 'Ñámé (á spéákér', 'Ñámé (áftér á gréétíñg)', 'Ñámé (áftér á títlé)', 'Ñámé (álsó', 'Príváté kéý', 'Áççéss tókéñ', 'Sígñéd wéb tókéñ', 'Kéý ór pásswórd', 'Émáíl áddréss', 'Çárd ñúmbér', 'ÍBÁÑ', 'Róútíñg', 'Áççóúñt ñúmbér',
    'ÚS Sóçíál', 'ÚK Ñátíóñál', 'Áádháár', 'PÁÑ', 'Çáñádíáñ', 'Pásspórt', 'ÍPv4', 'ÍPv6', 'Dáté óf bírth', 'Phóñé ñúmbér', 'Stréét áddréss', 'Póstál çódé']) await expect(shown).toContainText(rule);
  await found(await page.locator('.pi-list li').count());
  await page.getByRole('radio').nth(1).click();
  await clean(page, ...own);
  for (const c of await page.locator('.pi-kinds input').all()) await c.uncheck();
  await expect(page.locator('.pi-list li')).toHaveCount(0);
  await clean(page, ...own);

  for (const c of await page.locator('.pi-kinds input').all()) await c.check();

  // Files that can't be used.
  for (const f of [{ ...broken, name: 'zz.exe', mimeType: 'application/zz' }, file('locked.pdf'), { ...broken, name: 'zz.pdf' }, await textPdf('')]) {
    await add(page, f);
    await expect(page.locator('.error')).toBeVisible();
    await clean(page, ...own);
  }
  // A PDF. Its name goes on to a second line, in small letters: both parts get a box.
  await add(page, await textPdf('The one who comes on Monday. Full name: zed\nzulu', 'Email: zz@example.com'));
  await expect(page.locator('.pi-list li')).toHaveCount(2);
  await clean(page, ...own, 'zed', 'zulu', 'zz@example.com');
  expect(await saved(page, /Dówñlóád rédáçtéd/)).toMatch(/zz-rédáçtéd\.txt/);
  await page.evaluate(() => { const db = indexedDB; const open = db.open.bind(db); let failed = false; db.open = (...a) => { if (failed) return open(...a); failed = true; throw new Error('X'); }; });
  const send = async () => { const [tab] = await Promise.all([context.waitForEvent('page'), button(page, /Séñd tó Rédáçt PDF/).click()]); return tab; };
  await (await send()).close();
  await expect(page.locator('.error')).toContainText('Çóúldñ’t pláçé');
  await clean(page, ...own, 'zed', 'zulu', 'zz@example.com');
  const redact = await send();
  await expect(redact.locator('.rd-box')).toHaveCount(2); // the name, on page 1
  await redact.close();
  // "notLocated" isn't shown here: every finding has a place on the page.
  await expect(page.locator('.error')).toHaveCount(0);
  await clean(page, ...own, 'zed', 'zulu', 'zz@example.com');
});

// "Scan again with the model" only shows after downloading the model, 66 MB, next to a result: not here.
test('find-personal-info with the model', async ({ page }) => {
  const model = async (bytes: Buffer) => {
    await openInTestLanguage(page, 'find-personal-info');
    await page.evaluate(async ([model, tokens]) => {
      const root = await (await navigator.storage.getDirectory()).getDirectoryHandle('ai-models', { create: true });
      const dir = await root.getDirectoryHandle('ner-v1', { create: true });
      const put = async (n: string, b: BlobPart) => { const w = await (await dir.getFileHandle(n, { create: true })).createWritable(); await w.write(b as FileSystemWriteChunkType); await w.close(); };
      await put('onnx__model_quantized.onnx', new Uint8Array(model));
      await put('tokenizer.json', new Uint8Array(tokens));
      await put('meta.json', JSON.stringify({ id: 'ner-v1', name: 'x', bytes: 1, savedAt: new Date().toISOString() }));
    }, [Array.from(bytes), Array.from(readFileSync('tests/assets/ner-double/tokenizer.json'))] as const);
    await openInTestLanguage(page, 'find-personal-info');
    await expect(page.getByTestId('model-panel')).toHaveAttribute('data-status', 'ready');
    await page.locator('#pi-text').fill('Zara Quill flew to Vexford for Omnicorp.');
    await button(page, /Fíñd pérsóñál íñfó/).click();
  };
  await model(readFileSync('tests/assets/ner-double/model.onnx'));
  await expect(page.locator('.pi-list li')).toHaveCount(2);
  await page.locator('.pi-kinds input').nth(5).check(); // organizations
  await expect(page.locator('.pi-list li')).toHaveCount(3);
  await expect(page.getByTestId('pi-languages')).toBeVisible(); // still true with the model
  await expect(page.getByTestId('pi-check-language')).toBeVisible();
  await clean(page, ...modelText, 'Zara Quill', 'Vexford', 'Omnicorp');
  const said = await listen(page);
  await add(page, await textPdf('Zara Quill', 'Vexford'));
  await expect(page.locator('.pi-list li')).toHaveCount(2);
  expect(await said()).toMatch(/Sçáññíñg págé 2 óf 2/);
  // A page without text, as in a scan.
  await add(page, await textPdf('Zara Quill', ''));
  await expect(page.getByTestId('pi-unread')).toContainText(/Págé 2 hás ñó téxt/);
  await clean(page, ...modelText, 'Zara Quill');
  await model(Buffer.from('zz'));
  await expect(page.locator('.error')).toContainText('Çóúldñ’t sçáñ');
});

// ---------- Audio and video ----------

/** A 16-bit WAV with a tone in it. `quiet` with one loud click can't be made louder without clipping. */
function toneWav(channels = 1, seconds = 2, quiet = false) {
  const rate = 48000, n = seconds * rate * channels, b = Buffer.alloc(44 + n * 2);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20);
  b.writeUInt16LE(channels, 22); b.writeUInt32LE(rate, 24); b.writeUInt32LE(rate * channels * 2, 28); b.writeUInt16LE(channels * 2, 32); b.writeUInt16LE(16, 34);
  b.write('data', 36); b.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(Math.sin(i / channels / 20) * (quiet ? 300 : 12000)) + (quiet && i > 1000 && i < 1100 ? 30000 : 0), 44 + i * 2);
  return b;
}
const wavFile = (name = 'tone.wav', ...a: Parameters<typeof toneWav>): typeof broken => ({ name, mimeType: 'audio/wav', buffer: toneWav(...a) });
/** A file with this name that isn't what it says. */
const fake = (name: string, mimeType: string) => ({ name, mimeType, buffer: Buffer.from('nothing of the kind') });
const webm = async (page: Page, seconds = 1, sound = false, name = 'clip.webm') => ({ name, mimeType: 'video/webm', buffer: await makeWebm(page, seconds, 320, 180, sound) });

test('audio-trimmer', async ({ page }) => {
  await openInTestLanguage(page, 'audio-trimmer');
  const ok = ['WAV'];
  await clean(page);
  for (const f of [broken, fake('broken.mp3', 'audio/mpeg')]) {
    await add(page, f);
    await expect(page.locator('.error')).toBeVisible();
    await clean(page);
  }
  const said = await listen(page);
  await add(page, wavFile('two.wav', 2));
  await expect(page.locator('.dropzone')).toContainText('stéréó');
  expect(await said()).toContain('Déçódíñg');
  await clean(page, ...ok);
  await add(page, wavFile());
  await expect(page.locator('.dropzone')).toContainText('móñó');
  await clean(page, ...ok);
  await button(page, /Pláý séléçtíóñ/).click();
  await expect(button(page, /Stóp/)).toBeVisible();
  await clean(page, ...ok);
  expect(await saved(page, /Dówñlóád WAV/)).toMatch(/tone-trímméd\.wáv/);
});

// Studio's model is small, and the test server has it.
test('noise-remover', async ({ page }) => {
  test.setTimeout(180_000);
  await openInTestLanguage(page, 'noise-remover');
  const ok = [...modelText, 'LUFS', 'WAV', 'MP3', 'M4A'];
  await clean(page, ...ok);
  await add(page, fake('broken.mp3', 'audio/mpeg'));
  await expect(page.locator('.error')).toBeVisible();
  await clean(page, ...ok);
  await add(page, wavFile());
  await expect(page.locator('.nr-wave')).toBeVisible();
  let said = await listen(page);
  await add(page, wavFile('memo.wav', 1, 2, true));
  await expect(page.locator('.dropzone')).toContainText('memo.wav');
  await clean(page, ...ok);
  await page.locator('input[type=checkbox]').check();
  await button(page, /Rémóvé ñóísé/).click();
  await expect(page.getByTestId('nr-done')).toContainText('héld lówér');
  expect(await said()).toMatch(/Réádíñg thé sóúñd.*Rémóvíñg ñóísé…/s);
  await clean(page, ...ok);
  await button(page, /Héár órígíñál/).click();
  await expect(button(page, /Héár çléáñéd/)).toBeVisible();
  await clean(page, ...ok);
  expect(await saved(page, /Dówñlóád/)).toMatch(/memo.*-çléáñ.*\.wav/);
  await page.getByRole('radio', { name: 'MP3' }).click();
  said = await listen(page);
  expect(await saved(page, /Dówñlóád/)).toMatch(/memo.*-çléáñ.*\.mp3/);
  expect(await said()).toContain('Sávíñg');
  const silence = wavFile('silence.wav');
  silence.buffer.fill(0, 44);
  await add(page, silence);
  await expect(page.locator('.dropzone')).toContainText('silence.wav');
  await button(page, /Rémóvé ñóísé/).click();
  await expect(page.getByTestId('nr-done')).toContainText('síléñt');
  await add(page, await webm(page, 1, true));
  await expect(page.locator('.dropzone')).toContainText('clip.webm');
  await button(page, /Rémóvé ñóísé/).click();
  await expect(page.getByRole('radio', { name: /Vídéó/ })).toBeVisible();
  await clean(page, ...ok);
  expect(await saved(page, /Dówñlóád/)).toMatch(/clip.*-çléáñ.*\.webm/);
  await page.getByRole('radio', { name: /Stúdíó/ }).click();
  await expect(page.locator('.tool-root')).toContainText('Dówñlóád thé stúdíó módél ábóvé');
  await clean(page, ...ok);
  await getModels(page);
  said = await listen(page);
  await button(page, /Rémóvé ñóísé/).click();
  await expect(page.getByTestId('nr-done')).toBeVisible({ timeout: 60_000 });
  expect(await said()).toContain('(stúdíó)');
  await clean(page, ...ok);
});

test('noise-remover: an engine that can’t load, and saving that fails', async ({ page }) => {
  await page.route('**/ort.webgpu.min.mjs', (r) => r.abort('failed'));
  await openInTestLanguage(page, 'noise-remover');
  await page.getByRole('radio', { name: /Stúdíó/ }).click();
  await getModels(page);
  await add(page, wavFile());
  await button(page, /Rémóvé ñóísé/).click();
  await expect(page.locator('.error')).toContainText('Çóúldñ’t rémóvé thé ñóísé'); // then the browser's own text
  await page.getByRole('radio', { name: /Stáñdárd/ }).click();
  await button(page, /Rémóvé ñóísé/).click();
  await expect(page.getByTestId('nr-done')).toBeVisible();
  await page.route('**/*.js', (r) => r.abort('failed'));
  await page.getByRole('radio', { name: 'MP3' }).click();
  await button(page, /Dówñlóád/).click();
  await expect(page.locator('.error')).toContainText('Çóúldñ’t sávé'); // then the browser's own text
});

test('voice-recorder', async ({ page }) => {
  await fakeDevices(page);
  await openInTestLanguage(page, 'voice-recorder');
  const ok = ['TestMic', '.webm', '.wav'];
  await expect(page.locator('#vr-dev option')).toHaveCount(3);
  await clean(page, ...ok);
  for (const [mic, says] of [['NotAllowedError', 'wás blóçkéd'], ['NotFoundError', 'Ñó míçróphóñé'], ['NotReadableError', 'áñóthér ápp'], ['AbortError', 'stárt thé míçróphóñé']] as const) {
    await failDevices(page, { mic });
    await button(page, /Stárt réçórdíñg/).click();
    await expect(page.locator('.error')).toContainText(says);
    await clean(page, ...ok);
  }
  await failDevices(page, {});
  const status = page.getByRole('status');
  await button(page, /Stárt réçórdíñg/).click();
  await expect(status).toContainText('Réçórdíñg');
  await clean(page, ...ok);
  await page.waitForTimeout(400);
  await button(page, /Páúsé/).click();
  await expect(status).toContainText('Páúséd');
  await clean(page, ...ok);
  await button(page, /Résúmé/).click();
  await button(page, /Stóp/).click();
  await expect(status).toContainText(/Sávéd .*Réçórdíñg 1/);
  await expect(page.locator('.vr-take')).toHaveCount(1);
  await expect(page.locator('.vr-name')).toHaveValue(/Réçórdíñg 1/);
  await clean(page, ...ok);
  expect(await saved(page, /Dówñlóád \.webm/)).toMatch(/réçórdíñg-1.*\.webm/);
  await page.evaluate(() => { AudioContext.prototype.decodeAudioData = () => Promise.reject(new Error()); });
  await button(page, /Dówñlóád \.wav/).click();
  await expect(page.locator('.error')).toBeVisible();
  await clean(page, ...ok);
  await page.addInitScript(() => { Object.defineProperty(window, 'MediaRecorder', { value: undefined }); });
  await openInTestLanguage(page, 'voice-recorder');
  await expect(page.locator('.error')).toContainText('çáñ’t réçórd áúdíó');
  await clean(page);
});

test('screen-recorder', async ({ page }) => {
  await fakeDevices(page);
  await openInTestLanguage(page, 'screen-recorder');
  const ok = ['WEBM', '.webm'];
  await clean(page);
  const start = button(page, /Çhóósé whát tó réçórd/);
  for (const [screen, says] of [['NotAllowedError', 'çáñçélléd ór blóçkéd'], ['NotFoundError', 'Ñó sçrééñ'], ['NotReadableError', 'áñóthér ápp'], ['AbortError', 'stárt thé sçrééñ']] as const) {
    await failDevices(page, { screen });
    await start.click();
    await expect(page.locator('.error')).toContainText(says);
    await clean(page);
  }
  await failDevices(page, { mic: 'NotAllowedError' });
  await page.locator('input[type=checkbox]').nth(1).check();
  await start.click();
  await expect(page.locator('.error')).toContainText('Réçórdíñg wíthóút ít');
  await expect(page.getByRole('status')).toContainText('Réçórdíñg ýóúr sçrééñ');
  await clean(page);
  await page.waitForTimeout(1200);
  await button(page, /Stóp réçórdíñg/).click();
  await expect(page.locator('video')).toBeVisible();
  await expect(page.getByRole('status')).toContainText('stóppéd áftér');
  await expect(button(page, /Réçórd ágáíñ/)).toBeVisible();
  await clean(page, ...ok);
  expect(await saved(page, /Dówñlóád \.webm/)).toMatch(/sçrééñ-réçórdíñg.*\.webm/);
  await page.addInitScript(() => { Object.defineProperty(window, 'MediaRecorder', { value: undefined }); });
  await openInTestLanguage(page, 'screen-recorder');
  await expect(page.locator('.error')).toContainText('çáñ’t réçórd thé sçrééñ');
  await clean(page);
});

/** Files the video tools can't open, then one they can. What they say about it is the same in all of them. */
async function openVideo(page: Page, slug: string, sound = true) {
  await openInTestLanguage(page, slug);
  await clean(page, ...codecs);
  for (const f of [fake('old.avi', 'video/x-msvideo'), fake('broken.mp4', 'video/mp4')]) {
    await add(page, f);
    await expect(page.locator('.error')).toBeVisible();
    await clean(page, ...codecs);
  }
  const said = await listen(page);
  await add(page, await webm(page, 1, sound));
  await expect(page.getByTestId('video-info')).toContainText('clip.webm');
  expect(await said()).toContain('Réádíñg thé vídéó');
  await clean(page, ...codecs);
}
const codecs = [/clip.*-(çómprésséd|trímméd)/, 'MP4', 'MOV', 'WebM', 'MKV', 'MP3', 'M4A', 'WAV', 'Opus', 'VP9'];
/** Runs the job, keeps what it says on the way, and gives the name of the file. */
async function convertVideo(page: Page, name: RegExp) {
  const said = await listen(page);
  await button(page, name).click();
  await expect(page.getByTestId('video-result')).toBeVisible({ timeout: 90_000 });
  expect(await said()).toMatch(/Wórkíñg… \d+%.*Çáñçél|Çáñçél.*Wórkíñg… \d+%/s);
  await clean(page, ...codecs);
  const [d] = await Promise.all([page.waitForEvent('download'), page.getByTestId('video-result').getByRole('button', { name: /Dówñlóád/ }).click()]);
  return d.suggestedFilename();
}

test('compress-video', async ({ page }) => {
  test.setTimeout(180_000);
  await openVideo(page, 'compress-video');
  await page.locator('#cv-target').fill('0');
  await expect(page.locator('.error')).toContainText('át léást');
  await clean(page, ...codecs);
  await page.getByRole('radio').nth(1).click();
  await page.locator('input[type=checkbox]').check();
  await clean(page, ...codecs);
  expect(await convertVideo(page, /Çómpréss vídéó/)).toMatch(/clip.*-çómprésséd.*\.mp4/);
  await page.addInitScript(() => { VideoEncoder.isConfigSupported = async (config) => ({ supported: false, config }); });
  await openInTestLanguage(page, 'compress-video');
  await add(page, await webm(page));
  await expect(page.locator('.error')).toContainText('çáñ’t éñçódé vídéó');
  await clean(page, ...codecs);
});

test('compress-video: a video that doesn’t get small enough', async ({ page }) => {
  test.setTimeout(180_000);
  await openInTestLanguage(page, 'compress-video');
  // Noise in every frame, which nothing can compress.
  await page.evaluate(() => {
    const p = CanvasRenderingContext2D.prototype, fill = p.fillRect;
    p.fillRect = function (...a) {
      fill.apply(this, a);
      const d = this.getImageData(0, 0, 320, 180);
      for (let i = 0; i < d.data.length; i++) if (i % 4 < 3) d.data[i] = Math.random() * 255;
      this.putImageData(d, 0, 0);
    };
  });
  await add(page, await webm(page, 2));
  await page.locator('input[type=checkbox]').check();
  await page.locator('#cv-target').fill('0.1');
  await convertVideo(page, /Çómpréss vídéó/);
  const result = page.getByTestId('video-result');
  await expect(result).toContainText('sávéd wíth VP9 íñstéád');
  await expect(result).toContainText('hárd tó çómpréss');
});

test('trim-video', async ({ page }) => {
  test.setTimeout(180_000);
  await openVideo(page, 'trim-video');
  await page.getByRole('radio').last().click(); // fast
  await clean(page, ...codecs);
  expect(await convertVideo(page, /Trím vídéó/)).toMatch(/clip.*-trímméd.*\.webm/);
  await page.locator('.vt-seg input').nth(1).fill('0,4');
  await button(page, /Ádd á párt/).click();
  await page.locator('.vt-seg input').nth(2).fill('0.6');
  await page.locator('.vt-seg input').nth(3).fill('0.9');
  await expect(page.getByTestId('vt-kept')).toContainText('íñ 2 párts');
  await clean(page, ...codecs);
  await convertVideo(page, /Çút áñd jóíñ/);
});

test('convert-video', async ({ page }) => {
  test.setTimeout(180_000);
  await openVideo(page, 'convert-video');
  for (let i = 1; i < 4; i++) {
    await page.getByRole('radio').nth(i).click();
    await clean(page, ...codecs);
  }
  expect(await convertVideo(page, /Çóñvért tó MKV/)).toBe('clip.mkv');
});

test('extract-audio', async ({ page }) => {
  test.setTimeout(180_000);
  await openVideo(page, 'extract-audio', false);
  await expect(page.locator('.error')).toContainText('ñó sóúñd');
  await add(page, await webm(page, 1, true));
  await expect(page.locator('.error')).toHaveCount(0);
  await clean(page, ...codecs);
  expect(await convertVideo(page, /Éxtráçt MP3/)).toBe('clip.mp3');
  await page.getByRole('radio', { name: 'WAV' }).click();
  await clean(page, ...codecs);
  // A browser without an AAC encoder.
  await page.evaluate(() => { AudioEncoder.isConfigSupported = async (config) => ({ supported: false, config }); });
  await page.getByRole('radio', { name: 'M4A' }).click();
  await clean(page, ...codecs);
  await button(page, /Éxtráçt M4A/).click();
  await expect(page.locator('.error')).toContainText('çáñ’t máké M4Á');
  await clean(page, ...codecs);
});

// What a video tool leaves out, and why, depends on the browser's codecs. Not here: joining parts of a video that
// this browser can't decode (the messages next to these in video.ts).
test('video tools: what was left out is said in the page’s language', async () => {
  const { configureTools } = await import('../src/config');
  const { useTestLanguage } = await import('../src/i18n/test-language');
  const { setDisguise } = await import('../src/i18n');
  const { discardNotes } = await import('../src/lib/video');
  const reasons = ['max_track_count_reached', 'max_track_count_of_type_reached', 'unknown_source_codec', 'undecodable_source_codec', 'no_encodable_target_codec', 'cannot_copy', 'unknown_maximum_packet_count', 'discarded_by_user'];
  const notes = () => ['video', 'audio'].map((type) => discardNotes({ discardedTracks: reasons.map((reason) => ({ reason, track: { type, codec: 'hevc' }, trackOptions: {} })) } as never));
  expect(notes()[0]).toEqual(['The video was left out (max track count reached).', 'The video was left out (max track count of type reached).', 'The video was left out (unknown source codec).',
    'The video uses a format this browser can’t read (hevc), so it was left out.', 'The video couldn’t be saved: this browser can’t encode a format this file type allows.', 'The video was left out (cannot copy).', 'The video was left out (unknown maximum packet count).']);
  useTestLanguage();
  try {
    for (const [i, what] of ['vídéó', 'sóúñd'].entries()) {
      expect(notes()[i]).toHaveLength(7);
      for (const n of notes()[i]) { expect(n).toContain(`Thé ${what}`); expect(n.replaceAll('hevc', '')).not.toMatch(/[aeiou]/); }
    }
  } finally { configureTools({ language: 'en' }); setDisguise(undefined); }
});

// Not here: a video that stops responding (15 seconds of silence), and an encoder that can't load.
test('video-to-gif', async ({ page }) => {
  test.setTimeout(120_000);
  await openInTestLanguage(page, 'video-to-gif');
  await clean(page);
  for (const [f, says] of [[broken, 'Çhóósé á vídéó'], [fake('broken.webm', 'video/webm'), 'çáñ’t bé pláýéd'], [{ ...wavFile('sound.webm'), mimeType: 'video/webm' }, 'ñó vídéó tráçk']] as const) {
    await add(page, f as typeof broken);
    await expect(page.locator('.error')).toContainText(says);
    await clean(page);
  }
  await add(page, await webm(page, 2));
  await expect(page.locator('.dropzone')).toContainText('320×180');
  await clean(page, 'GIF');
  const end = page.locator('#vg-end');
  for (const [text, says] of [['x', '4.5'], ['99', 'lóñg'], ['0', 'áftér thé stárt']] as const) {
    await end.fill(text);
    await expect(page.locator('.error')).toContainText(says);
    await clean(page, 'GIF');
  }
  await end.fill('1');
  await page.locator('#vg-fps').fill('30');
  const said = await listen(page);
  // A one-second clip is done before Cancel can be clicked, so the encoder is kept from finishing.
  await page.evaluate(() => {
    const post = Worker.prototype.postMessage;
    const w = window as unknown as { hold: boolean };
    w.hold = true;
    Worker.prototype.postMessage = function (this: Worker, ...a: unknown[]) {
      if (w.hold && (a[0] as { type?: string })?.type === 'finish') return;
      return (post as (...x: unknown[]) => void).apply(this, a);
    };
  });
  await button(page, /Máké GÍF/).click();
  await button(page, /Çáñçél/).click();
  await page.evaluate(() => { (window as unknown as { hold: boolean }).hold = false; });
  await expect(button(page, /Máké GÍF/)).toBeVisible();
  await expect(page.locator('.error')).toHaveCount(0);
  await button(page, /Máké GÍF/).click();
  await expect(page.locator('.vg-result')).toBeVisible({ timeout: 60_000 });
  expect(await said()).toMatch(/Çáptúríñg frámés: \d+ óf 30/);
  await clean(page, 'GIF');
  expect(await saved(page, /Dówñlóád GIF/)).toBe('clip.gif');
  // A longer video than it is worth recording here.
  await page.evaluate(() => { Object.defineProperty(HTMLMediaElement.prototype, 'duration', { get: () => 60 }); });
  await add(page, await webm(page, 1));
  await end.fill('50');
  await expect(page.locator('.tool-root')).toContainText('450 frámés');
  await clean(page, 'GIF');
});

// ---------- AI ----------

// The fast model is small enough for the test server to have it, and the sample is a computer voice. Not here:
// the two larger models at work (76 and 240 MB), which show the same screens.
test('transcribe-audio', async ({ page }) => {
  test.setTimeout(240_000);
  await fakeDevices(page);
  await openInTestLanguage(page, 'transcribe-audio');
  const ok = [...modelText, 'Markdown'];
  await expect(page.getByTestId('model-panel')).toHaveAttribute('data-status', 'needed');
  for (const i of [1, 2, 0]) {
    await page.getByRole('radio').nth(i).click();
    await expect(page.getByTestId('model-panel')).toHaveAttribute('data-status', 'needed');
    await clean(page, ...ok);
  }
  await add(page, fake('notes.txt', 'text/plain'));
  await expect(page.locator('.error')).toContainText('Çhóósé áñ áúdíó');
  await clean(page, ...ok);
  await failDevices(page, { mic: 'NotAllowedError' });
  await button(page, /Réçórd fróm/).click();
  await expect(page.locator('.error')).toContainText('wás blóçkéd');
  await clean(page, ...ok);
  await failDevices(page, {});
  await button(page, /Réçórd fróm/).click();
  await expect(button(page, /Stóp réçórdíñg/)).toBeVisible();
  await clean(page, ...ok);
  await page.waitForTimeout(400);
  await button(page, /Stóp réçórdíñg/).click();
  await expect(page.locator('.dropzone')).toContainText(/réçórdíñg-20.*\.webm/);
  await expect(page.locator('.tool-root')).toContainText('Dówñlóád thé módél ábóvé fírst');
  // The choice of languages is the browser's, in English here.
  await page.locator('#tr-lang option:not(:first-child)').evaluateAll((all) => { for (const o of all) o.setAttribute('data-no-i18n', ''); });
  await clean(page, ...ok);
  await getModels(page);
  await add(page, fake('broken.mp3', 'audio/mpeg'));
  await button(page, /Tráñsçríbé/).click();
  await expect(page.locator('.error')).toContainText('çóúldñ’t réád thé áúdíó íñ broken.mp3');
  await clean(page, ...ok);
  const silence = wavFile('silence.wav');
  silence.buffer.fill(0, 44);
  await add(page, silence);
  await button(page, /Tráñsçríbé/).click();
  await expect(page.getByTestId('tr-empty')).toBeVisible({ timeout: 60_000 });
  await expect(button(page, /Tráñsçríbé ágáíñ/)).toBeVisible();
  await clean(page, ...ok);
  // Speech, with the language found by the model.
  await openInTestLanguage(page, 'transcribe-audio');
  await expect(page.getByTestId('model-panel')).toHaveAttribute('data-status', 'ready');
  await button(page, /Trý wíth á sámplé/).click();
  await expect(page.locator('audio')).toBeVisible();
  await page.locator('#tr-lang option:not(:first-child)').evaluateAll((all) => { for (const o of all) o.setAttribute('data-no-i18n', ''); });
  const said = await listen(page);
  await button(page, /Tráñsçríbé/).click();
  await expect(page.locator('.tr-line').first()).toBeVisible({ timeout: 120_000 });
  await expect(button(page, /Tráñsçríbé ágáíñ/)).toBeVisible({ timeout: 120_000 });
  expect(await said()).toMatch(/Réádíñg thé áúdíó….*Stártíñg thé módél….*Tráñsçríbéd 0:00 óf 0:1\d/s);
  await expect(page.getByTestId('tr-result')).toContainText('(détéçtéd)');
  const lines = await page.locator('.tr-line span:last-child').allTextContents();
  await clean(page, ...ok, ...lines, 'English');
  for (const [name, ending] of [[/\[Téxt/, 'txt'], ['Markdown', 'md'], [/SRT/, 'srt'], [/VTT/, 'vtt']] as const) expect(await saved(page, name)).toMatch(new RegExp(`\\.${ending}$`));
  await page.locator('#tr-lang').selectOption('en');
  await button(page, /Tráñsçríbé ágáíñ/).click();
  await button(page, /\[Stóp/).click();
  await expect(button(page, /Tráñsçríbé ágáíñ/)).toBeVisible({ timeout: 60_000 });
  await clean(page, ...ok, ...lines, 'English');
});

/** Puts small stand-ins for large models in the browser's storage: files of tests/assets, under the names they are saved by. */
async function seedModels(page: Page, models: Record<string, Record<string, string | number>>) {
  const all = Object.entries(models).map(([id, files]) => [id, Object.entries(files).map(([name, from]) => [name, typeof from === 'number' ? from : Array.from(readFileSync(`tests/assets/${from}`))])] as const);
  await page.evaluate(async (all) => {
    const root = await (await navigator.storage.getDirectory()).getDirectoryHandle('ai-models', { create: true });
    for (const [id, files] of all as [string, [string, number | number[]][]][]) {
      const dir = await root.getDirectoryHandle(id, { create: true });
      const put = async (n: string, b: BlobPart) => { const w = await (await dir.getFileHandle(n, { create: true })).createWritable(); await w.write(b as FileSystemWriteChunkType); await w.close(); };
      for (const [name, bytes] of files) await put(name, new Uint8Array(bytes as number[]));
      await put('meta.json', JSON.stringify({ id, name: 'x', bytes: 1, savedAt: new Date().toISOString() }));
    }
  }, all);
}
/** Names of languages come from the browser, in English here. */
const languageNames = ['English', 'Spanish', 'French', 'German', 'Hindi', 'Japanese'];

// The models are stand-ins that write in capitals: a real pair is over 100 MB. Not here: a model that can't start.
test('translate', async ({ page }) => {
  test.setTimeout(120_000);
  await openInTestLanguage(page, 'translate');
  const ok = [...modelText, ...languageNames, 'movie.srt', 'readme.md', '.txt', '.md', '.srt', '.vtt', /OPUS-MT|CC-BY-4\.0/, /University of Helsinki/];
  await expect(page.getByTestId('tr-languages')).toContainText('áré ñót áváíláblé');
  await clean(page, ...ok);
  const from = page.locator('#tr-from'), to = page.locator('#tr-to'), text = page.locator('#tr-in');
  await button(page, /Trý wíth á sámplé/).click();
  await expect(from.locator('option').first()).toHaveText(/Détéçt \(English\)/);
  await expect(page.getByTestId('model-panel')).toHaveAttribute('data-status', 'needed');
  await clean(page, ...ok);
  await to.selectOption('en');
  await expect(page.locator('.tool-root')).toContainText('álréádý íñ English');
  await clean(page, ...ok);
  await to.selectOption('ja');
  await expect(page.locator('.tool-root')).toContainText('English tó Japanese ísñ’t áváíláblé');
  await clean(page, ...ok);
  await from.selectOption('es');
  await to.selectOption('fr');
  await expect(page.getByTestId('model-panel')).toHaveCount(2);
  await expect(page.locator('.tool-root')).toContainText('góés thróúgh Éñglísh');
  await expect(page.getByTestId('model-panel').last()).toHaveAttribute('data-status', 'needed');
  await clean(page, ...ok);

  await seedModels(page, { 'mt-en-es-v1': { 'onnx__encoder_model_quantized.onnx': 'mt-double/encoder.onnx', 'onnx__decoder_model_merged_quantized.onnx': 'mt-double/decoder.onnx', 'tokenizer.json': 'mt-double/tokenizer.json', 'config.json': 'mt-double/config.json' } });
  await openInTestLanguage(page, 'translate');
  await text.fill('The movers are here. Thanks.');
  await expect(page.getByTestId('model-panel')).toHaveAttribute('data-status', 'ready');
  const said = await listen(page);
  const run = page.locator('.btn.primary');
  await run.click();
  await expect(page.getByTestId('tr-info')).toContainText(/2 píéçés íñ [\d.]+ s/);
  expect(await said()).toContain('Stártíñg thé tráñslátíóñ módél');
  await expect(button(page, /Lístéñ/)).toBeVisible();
  await clean(page, ...ok);
  await text.fill('The movers are here. '.repeat(4000));
  await run.click();
  await button(page, /\[Stóp/).click();
  await expect(page.getByTestId('tr-info')).toContainText('Stóppéd');
  await clean(page, ...ok);

  await page.getByRole('radio', { name: /Á fílé/ }).click();
  await clean(page, ...ok);
  await add(page, fake('photo.jpg', 'image/jpeg'));
  await expect(page.locator('.error')).toContainText('Çhóósé á .txt');
  await clean(page, ...ok);
  for (const [name, says] of [['notes.txt', 'líñé bréáks'], ['readme.md', 'fórmáttíñg'], ['movie.srt', 'tímíñgs']] as const) {
    await add(page, { name, mimeType: 'text/plain', buffer: Buffer.from('1\n00:00:01,000 --> 00:00:03,500\nThe movers are here.\n') });
    await expect(page.locator('.tool-root')).toContainText(says);
    await clean(page, ...ok);
  }
  await run.first().click();
  await expect(page.getByTestId('tr-result').getByRole('button')).toBeVisible();
  await page.locator('.tr-preview').evaluate((e) => e.setAttribute('data-no-i18n', '')); // the translation
  await clean(page, 'movie.es.srt', ...ok);
  expect(await saved(page, /Dówñlóád movie/)).toBe('movie.es.srt');
});

// The model is a stand-in that knows a red and a blue square: the real one is 260 MB.
// Not here: a model that can't start.
test('alt-text', async ({ page }) => {
  await openInTestLanguage(page, 'alt-text');
  const ok = [...modelText, /\d+\/125/, '<img>', 'photo.png', 'second.png', 'broken.png', '.png', 'CSV', 'JSON', 'square', 'circle', 'bright', 'plain', 'backdrop'];
  await expect(page.getByTestId('alt-english')).toContainText('íñ Éñglísh óñlý');
  await clean(page, ...ok);
  await add(page, notAnImage);
  await expect(page.locator('.error')).toContainText('wéré ñót ímágés');
  await clean(page, ...ok);
  await seedModels(page, { 'describe-image-v1': {
    'onnx__vision_encoder_quantized.onnx': 'caption-double/vision.onnx', 'onnx__embed_tokens_quantized.onnx': 'caption-double/embed.onnx',
    'onnx__encoder_model_quantized.onnx': 'caption-double/encoder.onnx', 'onnx__decoder_model_merged_quantized.onnx': 'caption-double/decoder.onnx',
    'tokenizer.json': 'caption-double/tokenizer.json', 'config.json': 'caption-double/config.json',
  } });
  await openInTestLanguage(page, 'alt-text');
  await expect(page.getByTestId('model-panel')).toHaveAttribute('data-status', 'ready');
  const image = await png(40, 30);
  await add(page, image);
  await expect(page.getByTestId('alt-item')).toHaveCount(1);
  await clean(page, ...ok);
  await button(page, /Désçríbé ímágé /).click();
  await expect(page.getByTestId('alt-info')).toContainText(/1 ímágé désçríbéd íñ [\d.]+ s/);
  await page.evaluate(() => document.querySelectorAll('[lang="en"]').forEach((e) => e.setAttribute('data-no-i18n', ''))); // the model's words
  await clean(page, /[Aa] \w+ \w+ on white\./, ...ok);
  // One that can't be read. The reason is the browser's own text.
  const said = await listen(page);
  await add(page, [{ ...image, name: 'second.png' }, { ...image, name: 'broken.png', buffer: brokenImage.buffer }]);
  await button(page, /Désçríbé ímágés /).click();
  await expect(page.getByTestId('alt-info')).toContainText('1 ímágé');
  await expect(page.locator('.error')).toContainText('Çóúldñ’t réád thís ímágé');
  await page.locator('.error').evaluate((e) => e.setAttribute('data-no-i18n', ''));
  await page.evaluate(() => document.querySelectorAll('[lang="en"]').forEach((e) => e.setAttribute('data-no-i18n', '')));
  await clean(page, /[Aa] \w+ \w+ on white\./, ...ok);
  expect(await said()).toContain('Désçríbíñg…');
  expect(await saved(page, /\[?CSV/)).toBe('alt-text.csv');
  expect(await saved(page, /\[?JSON/)).toBe('alt-text.json');
  // Stopped after the first of many.
  await button(page, /Çléár/).click();
  await add(page, Array.from({ length: 12 }, () => image));
  await button(page, /Désçríbé ímágés /).click();
  await button(page, /\[Stóp/).click();
  await expect(page.getByTestId('alt-info')).toContainText('Stóppéd');
});

// The model is a stand-in that plays a tone for every sound: the real one is 92 MB. The browser's voices
// are made up too: a test browser has none. Not here: a model that can't start, an MP3 that can't be made.
test('text-to-speech', async ({ page }) => {
  test.setTimeout(120_000);
  await page.addInitScript(() => {
    if (sessionStorage.getItem('voices') === 'none') return;
    const voices = [{ name: 'Lucia', lang: 'es-ES', voiceURI: 'lucia' }, { name: 'Emil', lang: 'de-DE', voiceURI: 'emil' }];
    speechSynthesis.getVoices = () => voices as SpeechSynthesisVoice[];
    Object.defineProperty(SpeechSynthesisUtterance.prototype, 'voice', { set() {} });
    speechSynthesis.speak = (u) => { setTimeout(() => u.onerror?.({ error: 'network' } as SpeechSynthesisErrorEvent), 300); };
  });
  await openInTestLanguage(page, 'text-to-speech');
  // Names of voices, and the browser's own code for what went wrong.
  const ok = [...modelText, ...languageNames, 'Heart', 'Michael', 'Bella', 'Fenrir', 'Emma', 'George', 'Lucia', 'Emil', 'es-ES', 'de-DE', 'network', 'WAV', 'MP3'];
  await expect(page.getByTestId('tts-english')).toContainText('Éñglísh óñlý');
  await expect(page.locator('.tool-root')).toContainText('Ámérícáñ Éñglísh próñúñçíátíóñ díctíóñárý'.replace(/c/g, 'ç'));
  await clean(page, ...ok);
  await page.locator('#tts-voice').selectOption('bf_emma');
  await expect(page.locator('.tool-root')).toContainText('Brítísh Éñglísh próñúñçíátíóñ');
  await clean(page, ...ok);
  const text = page.locator('#tts-text');
  await text.fill('one');
  await expect(page.locator('.tool-root')).toContainText('1 wórd');
  await text.fill('Bonjour à tous, voici une petite mise à jour sur le déménagement.');
  await expect(page.locator('.tool-root')).toContainText('lóóks líké French');
  await clean(page, ...ok);

  await page.getByRole('radio', { name: /Brówsér vóíçés/ }).click();
  await expect(page.locator('#tts-bvoice')).toBeVisible();
  await clean(page, ...ok);
  await text.fill('Hello.');
  await button(page, /Réád álóúd/).click();
  await expect(page.locator('.error')).toContainText('network');
  await expect(button(page, /Páúsé/)).toBeVisible();
  await page.evaluate(() => document.querySelectorAll('.tts-sentence').forEach((e) => e.setAttribute('data-no-i18n', ''))); // the text itself
  await clean(page, ...ok);
  await button(page, /Páúsé/).click();
  await expect(button(page, /Résúmé/)).toBeVisible();
  await clean(page, ...ok, 'Hello.');

  const double = (name: string) => `tts-double/${name}`;
  const styles = Object.fromEntries(['af_heart', 'bf_emma'].map((v) => [`voices__${v}.bin`, 510 * 256 * 4]));
  await seedModels(page, {
    'tts-voice-v1': { 'onnx__model_quantized.onnx': double('model.onnx'), 'tokenizer.json': double('tokenizer.json'), ...styles },
    'tts-lexicon-us-v1': { 'misaki__data__us_gold.json': double('gold.json'), 'misaki__data__us_silver.json': double('silver.json') },
  });
  await openInTestLanguage(page, 'text-to-speech');
  await expect(page.getByTestId('model-panel').first()).toHaveAttribute('data-status', 'ready');
  const said = await listen(page);
  await text.fill('Hello world. This is a test!');
  await button(page, /Réád álóúd/).click();
  await expect(page.getByTestId('tts-info')).toContainText('óf spééçh mádé íñ');
  expect(await said()).toContain('Stártíñg thé spééçh módél');
  await clean(page, ...ok, 'Hello world.', 'This is a test!');
  expect(await saved(page, /Dówñlóád WAV/)).toMatch(/spééçh.*\.wav$/);
  expect(await saved(page, /Dówñlóád MP3/)).toMatch(/spééçh.*\.mp3$/);
  expect(await said()).toContain('Mákíñg MP3');
  await text.fill('Hello world. '.repeat(3000));
  await page.evaluate(() => new MutationObserver((_, watch) => {
    if (!document.querySelector('.tts-sentence:enabled')) return;
    watch.disconnect();
    [...document.querySelectorAll('button')].find((b) => /Stóp/.test(b.textContent!))!.click();
  }).observe(document.body, { childList: true, subtree: true, attributes: true }));
  await button(page, /Réád álóúd/).click();
  await expect(page.getByTestId('tts-info')).toContainText('Stóppéd');

  // A browser without voices of its own.
  await page.addInitScript(() => { delete (window as { speechSynthesis?: unknown }).speechSynthesis; delete (Window.prototype as { speechSynthesis?: unknown }).speechSynthesis; });
  await page.evaluate(() => sessionStorage.setItem('voices', 'none'));
  await openInTestLanguage(page, 'text-to-speech');
  await page.getByRole('radio', { name: /Brówsér vóíçés/ }).click();
  await expect(page.locator('.tool-root')).toContainText('hás ñó búílt-íñ vóíçés');
  await clean(page, ...ok);
});

/** A made-up AI server on this computer, set up as in AI Chat. `answer` gives the reply to what was asked. */
async function aiServer(page: Page, answer: (asked: string) => string | Promise<string>) {
  await page.route('http://localhost:9999/v1/chat/completions', async (route) => {
    const headers = { 'content-type': 'text/event-stream', 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
    const text = await answer(JSON.parse(route.request().postData()!).messages.at(-1).content);
    await route.fulfill({ status: 200, headers, body: `data: ${JSON.stringify({ choices: [{ delta: { content: text } }] })}\n\ndata: [DONE]\n\n` }).catch(() => {}); // it may have been stopped
  });
  await page.addInitScript(() => localStorage.setItem('pa:ai:profiles', JSON.stringify([
    { id: 'p1', name: 'Server A', adapter: 'openai', baseUrl: 'http://localhost:9999/v1', model: 'model-a', keyless: true },
    { id: 'p2', name: 'Server B', adapter: 'openai', baseUrl: 'https://ai.example.com/v1', model: 'model-b' },
  ])));
}
const aiNames = ['Server A', 'Server B', 'model-a', 'model-b', 'localhost:9999', 'ai.example.com', 'AI Chat'];

// The answers come from a made-up server and a stand-in model: the real ones are 250 MB and more. Not
// here: what a provider answers with an error, which stays as the server wrote it.
test('summarize-rewrite', async ({ page, errors }) => {
  test.setTimeout(120_000);
  const tool = page.locator('.tool-root');
  const provider = page.getByRole('radio', { name: /Ýóúr ÁÍ próvídér/ });
  const ok = [...modelText, ...aiNames, 'WebGPU', 'PDF', 'TL;DR', 'Anthropic', 'claude-opus-5-5', 'api.anthropic.com'];
  await openInTestLanguage(page, 'summarize-rewrite');
  await expect(page.getByTestId('sr-english')).toBeVisible();
  await clean(page, ...ok);
  await page.getByRole('radio', { name: /Béttér/ }).click();
  await clean(page, ...ok);
  await provider.click();
  await expect(tool).toContainText('Ádd thís próvídér’s kéý'); // the one that is there to start with
  await expect(tool).toContainText('Çhóósé á próvídér ábóvé');
  await clean(page, ...ok);
  await add(page, { ...broken, name: 'b.bin', mimeType: 'application/octet-stream' });
  await expect(page.locator('.error')).toContainText('Çhóósé á PDF');
  await clean(page, ...ok);
  await add(page, await textPdf(''));
  await expect(page.locator('.error')).toContainText('ñó téxt láýér');
  await clean(page, ...ok);
  await add(page, { name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('Notes.') });
  await expect(tool).toContainText('Réád notes.txt');
  await expect(tool).toContainText('1 wórd');
  await clean(page, ...ok, 'notes.txt');

  let release = () => {};
  let wait = false;
  await aiServer(page, async (asked) => { if (wait) await new Promise<void>((r) => { release = r; }); return asked.includes('longer document') ? 'Tout.' : '- Un.\n- Deux.\n\n```\nx\n```'; });
  await openInTestLanguage(page, 'summarize-rewrite');
  await provider.click();
  await expect(page.getByTestId('provider-warning')).toContainText('rúñs óñ ýóúr ówñ dévíçé');
  await button(page, /Trý á sámplé/).click();
  await clean(page, ...ok);
  await page.locator('#sr-profile').selectOption('p2');
  await expect(page.getByTestId('provider-warning')).toContainText('çáñ réád évérýthíñg');
  await expect(tool).toContainText('kéý');
  await clean(page, ...ok);
  await page.locator('#sr-profile').selectOption('p1');
  const result = page.getByTestId('sr-output');
  for (const action of [/Shórt súmmárý/, /Fíx grámmár/]) {
    await button(page, action).click();
    await expect(page.getByTestId('sr-info')).toContainText('Server A (model-a)');
    if (String(action).includes('Fíx')) {
      await page.locator('input[type=checkbox]').last().uncheck();
      await expect(tool).toContainText(/Shów çháñgés \(\d+/);
    }
    await result.evaluate((e) => e.querySelectorAll('p, ul, pre').forEach((x) => x.setAttribute('data-no-i18n', ''))); // the answer
    await clean(page, ...ok);
  }
  // A long text, in parts; then one that is stopped.
  await page.locator('#sr-text').fill('Un deux trois. '.repeat(5000));
  const said = await listen(page);
  await button(page, /Shórt súmmárý/).click();
  await expect(page.getByTestId('sr-info')).toContainText(/2 párts, [\d.]+ s íñ áll\. .*Server A/);
  expect(await said()).toContain('Réádíñg párt 1 óf 2…');
  await result.evaluate((e) => e.setAttribute('data-no-i18n', ''));
  await clean(page, ...ok);
  wait = true;
  await button(page, /Shórt súmmárý/).click();
  await expect(tool).toContainText('Wáítíñg fór thé próvídér…');
  await result.evaluate((e) => e.removeAttribute('data-no-i18n'));
  await clean(page, ...ok);
  await button(page, /\[Stóp/).click();
  release();
  await expect(button(page, /Shórt súmmárý/)).toBeEnabled();
  // A provider that can't be reached, and one that breaks off.
  for (const [says, answer] of [['dídñ’t gét á réádáblé réplý', null], [/stóppéd wíth áñ érrór\. ~+\] XX/, 'data: {"error":{"message":"XX"}}\n\n']] as const) {
    await page.route(/localhost:9999\/v1\/chat/, (r) => answer ? r.fulfill({ headers: { 'access-control-allow-origin': '*' }, contentType: 'text/event-stream', body: answer }) : r.abort('failed'));
    await page.locator('#sr-text').fill('Un deux trois.');
    await button(page, /Shórt súmmárý/).click();
    await expect(page.locator('.error')).toContainText(says);
    await clean(page, ...ok, 'XX', 'OLLAMA_ORIGINS', /https?:\/\/[\w.:/]+/, 'Ollama');
  }

  // On this device.
  const double = (name: string) => `llm-double/${name}`;
  await seedModels(page, { 'ask-small-v1': { 'onnx__model_q4f16.onnx': double('model.onnx'), 'config.json': double('config.json'), 'generation_config.json': double('generation_config.json'), 'tokenizer.json': double('tokenizer.json') } });
  await openInTestLanguage(page, 'summarize-rewrite');
  await page.getByRole('radio', { name: /ÁÍ óñ thís dévíçé/ }).click();
  await page.getByRole('radio', { name: /Smáll/ }).click();
  await expect(page.getByTestId('model-panel')).toHaveAttribute('data-status', 'ready');
  await page.locator('#sr-text').fill('Un deux trois. '.repeat(600));
  const heard = await listen(page);
  await button(page, /Shórtér/).click();
  await expect(page.getByTestId('sr-info')).toContainText(/2 párts, [\d.]+ s íñ áll, óñ thís dévíçé/, { timeout: 60_000 });
  expect(await heard()).toContain('Stártíñg thé módél…');

  // A model that can't start, and one that was deleted in another tab.
  await page.route(/llm\.worker/, (r) => r.abort());
  for (const says of ['Thé módél çóúld ñót stárt', 'Thís módél ís ñót dówñlóádéd ýét']) {
    await openInTestLanguage(page, 'summarize-rewrite');
    await page.getByRole('radio', { name: /Smáll/ }).click();
    await expect(page.getByTestId('model-panel')).toHaveAttribute('data-status', 'ready');
    if (says.includes('dówñ')) {
      await page.unroute(/llm\.worker/);
      await page.evaluate(async () => (await (await navigator.storage.getDirectory()).getDirectoryHandle('ai-models')).removeEntry('ask-small-v1', { recursive: true }));
    }
    await page.locator('#sr-text').fill('Un deux trois.');
    await button(page, /Shórtér/).click();
    await expect(page.locator('.error')).toContainText(says);
    await clean(page, ...ok);
  }
  allowConsole(errors, /llm\.worker|localhost:9999|ERR_FAILED/);
});

// The search model is the real one, from the test server. The answers come from a made-up server and a stand-in model.
// Not here: reading a scanned page (pdf-to-text has it), and a provider's errors (summarize-rewrite has them).
test('ask-documents', async ({ page }) => {
  test.setTimeout(180_000);
  const tool = page.locator('.tool-root');
  const ok = [...modelText, ...aiNames, ...languageNames, 'PDF', 'WebGPU', 'text.pdf', 'scan.pdf', 'notes.md', 'photo.png'];
  await aiServer(page, () => 'Réponse.');
  await openInTestLanguage(page, 'ask-documents');
  await expect(page.getByTestId('ask-english')).toContainText('wórks bést íñ Éñglísh');
  await clean(page, ...ok);
  await add(page, brokenImage);
  await expect(page.locator('.error')).toContainText('Çhóósé PDF');
  await clean(page, ...ok);
  await add(page, { ...await textPdf('Zara keeps the lighthouse open every Monday morning.'), name: 'text.pdf' });
  await expect(tool).toContainText('text.pdf · 1 págé');
  await expect(tool).toContainText('Dówñlóád thé séárçh módél ábóvé');
  await clean(page, ...ok);
  const said = await listen(page);
  await getModels(page);
  await expect(page.getByTestId('ask-indexed')).toContainText(/Iñdéxéd 1 |Íñdéxéd 1 pásságé íñ [\d.]+ s/);
  await add(page, [{ name: 'notes.md', mimeType: 'text/markdown', buffer: Buffer.from('The garage code is 4417. '.repeat(60)) }, { ...await textPdf('Zed zulu zara.', ''), name: 'scan.pdf' }]);
  await expect(page.getByTestId('ask-indexed')).toContainText(/Íñdéxéd \d+ pásságés íñ/);
  expect(await said()).toMatch(/Réádíñg notes\.md…/);
  expect(await said()).toMatch(/Íñdéxíñg \d+ pásságés…/);
  await expect(tool).toContainText('3 dóçúméñts áddéd');
  await expect(tool).toContainText('scan.pdf · 2 págés');
  await expect(page.getByTestId('ocr-fallback')).toBeVisible();
  // Languages to read with OCR, by the names the browser has for them.
  await page.locator('#ptt-ocr-lang').evaluate((e) => e.setAttribute('data-no-i18n', ''));
  await clean(page, ...ok);

  const passages = () => page.evaluate(() => document.querySelectorAll('.ask-snippet, [data-testid=ask-answer] > div').forEach((e) => e.setAttribute('data-no-i18n', ''))); // from the documents
  await page.locator('#ask-q').fill('Garage code?');
  await button(page, /\[Séárçh/).click();
  const sources = page.getByTestId('ask-sources');
  await expect(sources).toContainText('notes.md, líñé 1');
  await expect(sources).toContainText('text.pdf, págé 1');
  await expect(tool).toContainText('Bést mátçhés');
  await passages();
  await clean(page, ...ok);

  await page.getByRole('radio', { name: /Ýóúr ÁÍ próvídér/ }).click();
  await expect(page.getByTestId('network-note')).toContainText('ýóúr qúéstíóñ, thé féw mátçhíñg pásságés, áñd thé fílé ñámés');
  await button(page, /\[Ásk/).click();
  await expect(page.getByTestId('ask-answer')).toContainText('Áñswéréd bý Server A (model-a)');
  await expect(tool).toContainText('Sóúrçés');
  await passages();
  await clean(page, ...ok, 'Réponse.');
  const heard = await listen(page);
  await button(page, /\[Ásk/).click();
  await expect.poll(heard).toContain('Thíñkíñg…');

  const double = (name: string) => `llm-double/${name}`;
  await seedModels(page, { 'ask-small-v1': { 'onnx__model_q4f16.onnx': double('model.onnx'), 'config.json': double('config.json'), 'generation_config.json': double('generation_config.json'), 'tokenizer.json': double('tokenizer.json') } });
  await openInTestLanguage(page, 'ask-documents');
  await add(page, { name: 'notes.md', mimeType: 'text/markdown', buffer: Buffer.from('The garage code is 4417.') });
  await page.getByRole('radio', { name: /ÁÍ óñ thís dévíçé/ }).click();
  await page.getByRole('radio', { name: /Smáll/ }).click();
  await expect(page.getByTestId('model-panel').last()).toHaveAttribute('data-status', 'ready');
  await page.locator('#ask-q').fill('Garage code?');
  const local = await listen(page);
  await button(page, /\[Ásk/).click();
  await expect(page.getByTestId('ask-answer')).toContainText(/íñ [\d.]+ s, óñ thís dévíçé/);
  expect(await local()).toContain('Stártíñg thé láñgúágé módél…');
  await passages();
  await clean(page, ...ok, 'Found it.');
});

// The provider is made up; both kinds of request go to it. Not here: a copy that fails, and storage the browser blocks.
test('ai-chat', async ({ page, errors }) => {
  test.setTimeout(120_000);
  let reply: { status?: number; body: string } | null = null;
  let release = () => {};
  const chunk = (delta: object, finish_reason?: string) => `data: ${JSON.stringify({ choices: [{ delta, finish_reason }], usage: { prompt_tokens: 1200, completion_tokens: 7 } })}\n\n`;
  const serve = () => page.route(/localhost:9999|ai\.example\.com|api\.anthropic\.com/, async (route) => {
    const headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };
    const r = route.request();
    if (r.method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
    if (!reply) return route.abort('failed');
    if (r.url().includes('/models') && reply.status === undefined) return route.fulfill({ headers, json: { data: [{ id: 'model-a' }, { id: 'model-b' }] } });
    if (reply.body === 'wait') { await new Promise<void>((done) => { release = done; }); return route.abort('failed').catch(() => {}); }
    await route.fulfill({ status: reply.status ?? 200, headers: { ...headers, 'content-type': reply.status ? 'application/json' : 'text/event-stream' }, body: reply.body });
  });
  await serve();
  await openInTestLanguage(page, 'ai-chat');
  const tool = page.locator('.tool-root'), input = page.locator('#ai-input');
  const ok = [...aiNames, 'Anthropic Messages API', 'Anthropic', 'claude-opus-5-5', 'OpenAI-compatible Chat Completions', 'OpenAI-compatible', 'Ollama', 'LM Studio', '/v1', /https?:\/\/[\w.:/]+/, /OLLAMA_ORIGINS(=\S+)?/, 'Bonjour', /Salut\.\s*```\s*x\s*```/, 'XX'];
  const answers = page.locator('.md-body, .ai-user-text, .ai-conv, .ai-thinking p');
  const check = async (...more: (string | RegExp)[]) => {
    await answers.evaluateAll((l) => l.forEach((e) => e.setAttribute('data-no-i18n', ''))); // what people and models wrote
    await clean(page, ...ok, ...more);
  };
  await expect(input).toHaveAttribute('placeholder', /Ádd áñ ÁPÍ kéý ábóvé/);
  await expect(page.getByTestId('network-note')).toContainText('thé whólé çhát úp tó thát póíñt');
  await expect(tool).toContainText('Ýóúr çháts áré képt íñ thís brówsér');
  await check();
  await page.locator('.ai-settings summary').click();
  await button(page, /^\[Çóññéçtíóñs/).click();
  await expect(tool).toContainText('Kéýs stáý íñ thís brówsér');
  await check();
  await page.locator('#ai-p-adapter').selectOption('openai');
  await expect(tool).toContainText('Úp tó áñd íñçlúdíñg /v1');
  await check();
  await button(page, /Ollama/).click();
  await expect(tool).toContainText('Lóçál sérvérs múst állów');
  await check();
  await button(page, /Fórgét áll kéýs/).click();
  await expect(page.getByRole('status')).toContainText('Áll kéýs fórgóttéñ');
  await check();
  const asked: string[] = [];
  page.on('dialog', (d) => { asked.push(d.message()); return d.accept(); });
  await button(page, /Délété thís çóññéçtíóñ/).click();
  await expect.poll(() => asked[0]).toContain('Délété thé çóññéçtíóñ “Ollama”?');

  // A reply with everything a reply can have.
  await aiServer(page, () => ''); // for its connections
  await serve();
  await openInTestLanguage(page, 'ai-chat');
  reply = { body: '' };
  await button(page, /Lóád módéls/).click();
  await expect(page.getByRole('status')).toContainText('2 módéls lóádéd');
  await check();
  const say = async (text = 'Bonjour') => { await input.fill(text); await input.press('Enter'); };
  reply = { body: chunk({ reasoning: 'Hm.' }) + chunk({ content: 'Salut.\n\n```\nx\n```' }, 'length') };
  await say();
  await expect(tool).toContainText('Çút óff át thé tókéñ límít');
  await expect(tool).toContainText('1,200 íñ · 7 óút tókéñs');
  await expect(tool.locator('.md-copy')).toHaveText(/Çópý/);
  await check();
  await button(page, /^\[Rétrý/).click();
  await expect(tool.getByLabel(/Vérsíóñ 2 óf 2/)).toBeVisible();
  await button(page, /^\[Édít/).click();
  await check();
  await button(page, /Çáñçél/).click();
  reply = { body: chunk({ content: '' }, 'refusal') };
  await say();
  await expect(tool).toContainText('Thé módél déçlíñéd tó áñswér thís');
  await check();
  reply = { body: 'wait' };
  await say();
  await expect(page.getByRole('status')).toContainText('Wáítíñg fór thé réplý');
  await check();
  await button(page, /^\[Stóp/).click();
  await expect(tool.locator('.ai-thread')).toContainText('Stóppéd');
  release();
  await check();

  // Everything that can go wrong. The server's own words stay as they are.
  const failed = page.locator('.api-fail');
  for (const [status, says] of [[401, 'réfúséd thé kéý (401)'], [404, 'úsúállý éñds íñ /v1'], [429, 'óút óf çrédít'], [500, 'rétúrñéd 500'], [0, 'stóppéd wíth áñ érrór']] as const) {
    reply = status ? { status, body: '{"error":{"message":"XX"}}' } : { body: 'data: {"error":{"message":"XX"}}\n\n' };
    await say();
    await expect(failed).toContainText(says);
    await expect(failed).toContainText('XX');
    await expect(tool.locator('.ai-thread .error').last()).toContainText(says);
    await check();
  }
  reply = null;
  await say();
  await expect(failed).toContainText('Dévélópér táb');
  await check('Enable CORS');
  await page.locator('#ai-profile').selectOption('p2');
  await button(page, /Lóád módéls/).click();
  await expect(failed.first()).toContainText('Máñý hóstéd próvídérs');
  await page.locator('#ai-key').fill('k');
  await check('Enable CORS');

  // Files, and the list of chats.
  await page.locator('.ai-composer input[type=file]').setInputFiles([{ name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('n') }, await png(20, 20), { name: 'x.zip', mimeType: 'application/zip', buffer: Buffer.from([0, 1, 0]) }]);
  await expect(tool).toContainText('x.zip: óñlý ímágés');
  await check();
  await page.locator('.ai-io input[type=file]').setInputFiles({ name: 'x.json', mimeType: 'application/json', buffer: Buffer.from('no') });
  await expect(failed.last()).toContainText('ísñ’t á çhát éxpórt');
  await check('Enable CORS');
  expect(await saved(page, /Éxpórt áll/)).toBe('[çháts ~~].json');
  await page.locator('.ai-settings summary').click();
  await page.locator('#ai-system').fill('Kurz.');
  await expect(tool).toContainText('sýstém prómpt sét');
  const [md] = await Promise.all([page.waitForEvent('download'), button(page, /Éxpórt Márkdówñ/).click()]);
  expect(readFileSync(await md.path(), 'utf8')).toMatch(/Módél: model-b[^]*## \[Sýstém[^]*## \[Ýóú[^]*## \[Ássístáñt[^]*\*\[Érrór: \[Thé sérvér réfúséd/);
  await page.locator('.ai-side input[type=search]').fill('zzz');
  await expect(tool).toContainText('Ñó mátçhés');
  await page.locator('.ai-side input[type=search]').fill('');
  await button(page, /^\[Réñámé/).click();
  await check('Enable CORS');
  await page.locator('.ai-convs input').press('Escape');
  await button(page, /^\[Délété Bonjour/).click();
  await expect.poll(() => asked[1]).toContain('Délété “Bonjour”?');
  await expect(tool).toContainText('Ýóúr çháts áré képt íñ thís brówsér');
  await openInTestLanguage(page, 'ai-chat');
  await expect(tool).toContainText('Ýóúr çháts áré képt íñ thís brówsér'); // it stays deleted
  // An API with keys of its own: the help for it.
  reply = { body: chunk({ content: 'Salut.' }, 'stop') };
  await say();
  await expect(page.locator('.ai-conv')).toHaveText('Bonjour');
  reply = null;
  await page.evaluate(() => localStorage.removeItem('pa:ai:profiles'));
  await page.addInitScript(() => localStorage.removeItem('pa:ai:profiles'));
  await openInTestLanguage(page, 'ai-chat');
  // The open chat's connection is gone with them: it says so, and the next message needs a choice and a key again.
  await expect(page.getByTestId('ai-moved')).toContainText('Çhóósé óñé ábóvé');
  await check();
  await page.locator('#ai-profile').selectOption({ label: 'Anthropic' });
  await page.locator('#ai-key').fill('k');
  await expect(page.getByTestId('ai-moved')).toContainText('Thís çhát wás stártéd wíth áñóthér çóññéçtíóñ');
  await check();
  await say();
  await expect(failed).toContainText('áççépts brówsér çálls');
  await check();
  reply = { status: 404, body: '{}' };
  await say();
  await expect(failed).toContainText('Çhéçk thé básé ÚRL áñd thé módél ñámé');
  await check(/\(path: \S+\)/); // added by the maker’s library
  allowConsole(errors, /status of (401|404|429|500)|ERR_FAILED|Failed to fetch/);
});

// Titles this tool gave and errors are saved without words of the page's language.
test('ai-chat: a chat saved in one language, or before there were any, opens in every other', async ({ page }) => {
  const node = (id: string, parent: string | null, role: string, extra: object) => ({ id, parent, role, text: '', at: Number(id), ...extra });
  const conv = (id: string, title: string, error: string) => ({ id, title, profileId: 'p1', model: 'model-a', system: '', params: { temperature: 0.7 }, leaf: '2', created: 1, updated: 1, nodes: { 1: node('1', null, 'user', { text: 'Bonjour' }), 2: node('2', '1', 'assistant', { error }) } });
  await aiServer(page, () => '');
  await page.route('http://localhost:9999/**', (r) => r.abort('failed'));
  await page.goto('/tools/ai-chat/?lang=de', { waitUntil: 'networkidle' });
  // What an export from before looks like: English sentences.
  await page.locator('.ai-io input[type=file]').setInputFiles({ name: 'old.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify([
    conv('a', 'New chat', 'The server refused the key (401). Check that it is correct and has access to this model.'),
    conv('b', '', 'The server returned 503.'), conv('c', 'Tides', 'Something of its own.')])) });
  await expect(page.locator('.ai-conv')).toHaveCount(3);
  // A new one, made in German, and one renamed there without a change.
  await page.locator('.ai-side .btn.primary').click();
  await page.locator('#ai-input').fill('Hallo');
  await page.locator('#ai-input').press('Enter');
  await expect(page.locator('.api-fail')).toContainText('OLLAMA_ORIGINS=');
  const stored = () => page.evaluate(() => new Promise<{ title: string; nodes: Record<string, { error?: string }> }[]>((res) => {
    const r = indexedDB.open('pa-ai-chat', 1);
    r.onsuccess = () => { const q = r.result.transaction('conversations').objectStore('conversations').getAll(); q.onsuccess = () => { res(q.result); r.result.close(); }; };
  }));
  await expect.poll(async () => (await stored()).flatMap((c) => Object.values(c.nodes)).map((n) => n.error)).toContain('noReply');
  const german = await page.locator('.ai-conv').allTextContents();
  const row = page.locator('.ai-convs li', { hasText: german.find((x) => x !== 'Tides' && x !== 'Hallo')! }).first();
  await row.locator('.btn').first().click();
  await page.locator('.ai-convs input').press('Enter');
  await expect(page.locator('.ai-conv')).toHaveCount(4);
  expect((await stored()).map((c) => c.title).sort()).toEqual(['Hallo', 'Imported chat', 'New chat', 'Tides']);
  const { default: en } = await import('../src/i18n/en/ai-chat');
  for (const language of ['en', 'es', 'pt-BR', 'fr', 'de', 'hi', 'mr', 'zh-Hans', 'ko']) {
    const t = language === 'en' ? en : JSON.parse(readFileSync(`src/i18n/${language}/ai-chat.json`, 'utf8')) as typeof en;
    await page.goto(`/tools/ai-chat/?lang=${language}`, { waitUntil: 'networkidle' });
    for (const [title, error] of [['Hallo', t.noReply], ['Tides', 'Something of its own.'], [t.newChat, t.key.replace('{status}', '401')], [t.importedChat, t.status.replace('{status}', '503')]]) {
      await page.locator('.ai-conv').getByText(title, { exact: true }).click();
      await expect(page.getByTestId('msg-assistant').locator('.error')).toHaveText(error);
    }
    await page.locator('.ai-settings summary').click();
    await expect(page.locator('#ai-temp')).toHaveValue(COMMA.includes(language) ? '0,7' : '0.7');
  }
});

const tokenizer = { 'tokenizer.json': 'tok-double/tokenizer.json', 'tokenizer_config.json': 'tok-double/tokenizer_config.json' };

// The tokenizers are 3 KB stand-ins: the real ones are 4 to 10 MB. Not here: a tokenizer file that can't be read.
test('token-counter', async ({ page }) => {
  await openInTestLanguage(page, 'token-counter');
  const tool = page.locator('.tool-root'), text = page.locator('#tc-text');
  const ok = [...modelText, /^(8|32|128|200)k$/, '1M'];
  await expect(page.getByTestId('model-panel')).toHaveAttribute('data-status', 'needed');
  await expect(page.locator('#tc-family option').first()).toContainText('(ñót dówñlóádéd');
  await clean(page, ...ok);
  await seedModels(page, { 'tok-200k-v1': { 'tokenizer.json': tokenizer['tokenizer.json'] }, 'tok-152k-v1': tokenizer });
  await openInTestLanguage(page, 'token-counter');
  await expect(page.getByTestId('model-panel')).toHaveAttribute('data-status', 'ready');
  const heard = await listen(page);
  await text.fill('hello the world 😀 '.repeat(400));
  await expect(page.getByTestId('tc-tokens')).toHaveText(/^\d,\d{3}$/);
  await expect(page.getByTestId('tc-compare')).toBeVisible();
  await text.fill('hello the world 😀 '.repeat(1200));
  await expect(tool).toContainText(/óvér bý [\d,]+/);
  expect(await heard()).toContain('Çóúñtíñg…');
  await tool.locator('input[type=checkbox]').first().check();
  await expect(tool).toContainText('Shówíñg thé fírst 5,000 tókéñs');
  await page.getByTestId('tc-pieces').locator('span').first().waitFor();
  await page.getByTestId('tc-pieces').evaluate((e) => e.setAttribute('data-no-i18n', '')); // the text itself
  await tool.locator('input[type=checkbox]').last().check();
  await button(page, /Ádd á príçé/).click();
  await clean(page, ...ok);
  await expect(page.getByTestId('tc-pieces').locator('span').first()).toHaveAttribute('title', /^\[tókéñ \d+/);

  // Chat messages: an example, then what is skipped and what is wrong.
  await page.getByRole('radio', { name: /Çhát mésságés/ }).click();
  await text.fill('');
  await clean(page, ...ok, /"\w+"/);
  await button(page, /Úsé áñ éxámplé/).click();
  expect(await text.inputValue()).toContain('Hów máñý tókéñs');
  await expect(tool).toContainText('Mésságé wráppérs áré éstímátéd');
  await clean(page, ...ok, /"\w+"/);
  await page.locator('#tc-family').selectOption('tok-152k-v1');
  await expect(tool).toContainText('Çóúñtéd éxáçtlý');
  await text.fill('[{"role": "user", "content": [{"type": "image"}, {"type": "text", "text": "hi"}]}]');
  await expect(tool).toContainText('1 ñóñ-téxt párt wás skíppéd');
  await clean(page, ...ok, /"\w+"/);
  for (const [wrong, says] of [['[{]', 'Ñót válíd JSÓÑ: [[Éxpéçtéd á qúótéd ñámé'], ['{}', 'Éxpéçtéd áñ árráý óf mésságés'], ['[{}]', 'Mésságé 1 hás ñó "role"'], ['[{"role": "user", "content": 5}]', 'Mésságé 1 hás çóñtéñt']]) {
    await text.fill(wrong);
    await expect(page.locator('.error')).toContainText(says);
    await clean(page, ...ok, /"\w+"/);
  }
  await add(page, { name: 'big.txt', mimeType: 'text/plain', buffer: Buffer.alloc(20_000_001, 'a') });
  await expect(tool).toContainText('big.txt ís óvér 20 MB');
  await clean(page, ...ok, /"\w+"/);
});

// The server is made up, and everything it says is X's and Z's, so any other plain English is ours. Its names of
// messages, capabilities, log levels and content types belong to the protocol. Not here: the
// progress of a slow tool, because a made-up answer arrives all at once.
test('mcp-tester', async ({ page, errors }) => {
  test.setTimeout(90_000);
  const PNG = (await png(2, 2)).buffer.toString('base64');
  const headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-expose-headers': '*' };
  let caps: object = { tools: {}, resources: {}, prompts: {}, logging: {} }, info: object = {};
  let lists: Record<string, object> = {}, expire = false, answer: { status?: number; type?: string; body: string } | null = null;
  let release = () => {};
  const sse = (...l: object[]) => l.map((m) => `data: ${JSON.stringify({ jsonrpc: '2.0', ...m })}\n\n`).join('');
  await page.route('https://mcp.test/**', async (route) => {
    const r = route.request();
    if (r.method() === 'OPTIONS' || r.method() === 'DELETE') return route.fulfill({ status: 204, headers });
    if (answer) return route.fulfill({ status: answer.status ?? 200, headers: { ...headers, 'content-type': answer.type ?? 'text/event-stream' }, body: answer.body });
    if (r.method() === 'GET') return route.fulfill({ status: 405, headers });
    const { id, method, params } = r.postDataJSON() as { id?: number; method: string; params?: { name: string; uri: string; _meta?: { progressToken: string } } };
    if (id === undefined) return route.fulfill({ status: 202, headers });
    const send = (body: object, extra = {}) => route.fulfill({ headers: { ...headers, ...extra }, json: { jsonrpc: '2.0', id, ...body } });
    if (method === 'initialize') return send({ result: { protocolVersion: '2025-06-18', capabilities: caps, serverInfo: info, instructions: 'XX' } }, { 'mcp-session-id': 'S' });
    if (expire) { expire = false; return route.fulfill({ status: 404, headers }); }
    if (method in lists) return send({ result: lists[method] });
    if (method === 'resources/read') return send({ result: { contents: params!.uri.includes('zz') ? [{ uri: 'x:zz', blob: 'WFhY' }, { uri: 'x:z' }] : [{ uri: 'x:x', mimeType: 'image/png', blob: PNG }] } });
    if (method === 'prompts/get') return send({ result: { messages: [{ role: 'user', content: { type: 'text', text: 'XX' } }] } });
    if (method !== 'tools/call') return send({ result: {} });
    const token = params!._meta!.progressToken;
    if (params!.name === 'xx') return send({ result: { content: [{ type: 'text', text: 'XX' }, { type: 'image', data: PNG, mimeType: 'image/png' }], structuredContent: { x: 1 } } });
    if (params!.name === 'zz') return send({ result: { isError: true, content: [{ type: 'text', text: 'XX' }] } });
    if (params!.name === 'xz') return send({ error: { code: -32602, message: 'XX' } });
    // The last one keeps the caller waiting: a real server's stream stays open, this one's answer comes late.
    await new Promise<void>((done) => { release = done; });
    return route.fulfill({ headers: { ...headers, 'content-type': 'text/event-stream' }, body: sse({ method: 'notifications/message', params: { level: 'info', data: 'XX' } }, { method: 'notifications/progress', params: { progressToken: token, progress: 1, total: 2 } }, { id: 999, result: {} }, { id, result: { content: [] } }) }).catch(() => {});
  });
  const tool = page.locator('.tool-root'), failed = page.locator('.api-fail');
  const ok = [/(notifications|tools|resources|prompts|logging)\/[\w/]+/, 'Streamable HTTP', 'HTTP + SSE', 'JSON-RPC', 'JSON', /https?:\/\/[\w.:/]+/, 'image/png', /\b(text|image|user|tools|resources|prompts|logging|info)\b/, /\b(initialize|(result|error) #\d+)/];
  const headersOfHttp = [/Access-Control-[\w-]+/, /Content-Type, Accept, Authorization, Mcp-Session-Id/, 'MCP-Protocol-Version', 'Mcp-Session-Id', '/mcp', '/sse', 'stdio'];
  const check = async (...more: (string | RegExp)[]) => {
    // The messages themselves, in the log and in raw results.
    await page.locator('.jk, .js, .jnum, .jb').evaluateAll((l) => l.forEach((e) => e.setAttribute('data-no-i18n', '')));
    await clean(page, ...ok, ...more);
  };
  const connect = async () => { await button(page, /^\[Çóññéçt ~*\]$/).click(); };
  await openInTestLanguage(page, 'mcp-tester');
  await expect(page.getByTestId('network-note')).toContainText('mésságés');
  await check();
  await tool.getByText(/Çústóm héádérs/).click();
  await expect(tool.getByLabel(/Héádér/).first()).toBeVisible();
  await tool.getByText(/Téstíñg Sáñdý/).click();
  await expect(tool).toContainText('Íñstáll Sáñdý');
  await check();

  // What can go wrong while connecting.
  await page.locator('#mcp-url').fill('https://mcp.test/mcp');
  const wrong = async (says: string, ...more: (string | RegExp)[]) => {
    await connect();
    await expect(failed).toContainText(says);
    await check(...more);
  };
  answer = { body: 'XX', type: 'text/html' };
  await wrong('sóméthíñg thát ísñ’t JSÓÑ: XX');
  answer = { status: 500, body: 'XX', type: 'text/html' };
  await wrong('HTTP 500', /HTTP 500 [\w ]+: XX/);
  await page.getByRole('radio', { name: /HTTP \+ SSE \(légáçý\)|HTTP/ }).nth(1).click();
  await wrong('áñswéréd 500', 'Internal Server Error');
  answer = { body: 'event: endpoint\ndata: /mcp\n\n' };
  await wrong('Thé sérvér çlóséd thé évéñt stréám');
  answer = { body: ': \n\n' };
  await connect();
  await expect(failed).toContainText('dídñ’t séñd íts “éñdpóíñt” évéñt');
  await check();
  await page.getByRole('radio').first().click();
  await page.route('https://down.test/**', (r) => r.abort('failed'));
  await page.route('http://127.0.0.1:7899/**', (r) => r.abort('failed'));
  for (const [url, says] of [['https://down.test/mcp', 'Çhéçk thé ÚRL'], ['http://127.0.0.1:7899/mcp', 'lóçál ñétwórk']]) {
    await page.locator('#mcp-url').fill(url);
    await wrong(says, ...headersOfHttp);
  }
  answer = null;

  // A server with nothing in it, and no name.
  await page.locator('#mcp-url').fill('https://mcp.test/mcp');
  lists = { 'tools/list': { tools: [] }, 'resources/list': { resources: [] }, 'resources/templates/list': {}, 'prompts/list': { prompts: [] } };
  await connect();
  await expect(page.getByRole('status').first()).toContainText('Çóññéçtéd tó thé sérvér');
  for (const [tab, says] of [[/^\[Tóóls/, 'lísts ñó tóóls'], [/^\[Résóúrçés/, 'lísts ñó résóúrçés'], [/^\[Prómpts/, 'lísts ñó prómpts'], [/^\[Áçtívítý/, 'shów úp héré']] as const) {
    await page.getByRole('radio', { name: tab }).click();
    await expect(tool).toContainText(says);
    await check(...(says.includes('héré') ? [/^(debug|notice|warning|error|critical|alert|emergency)$/] : []));
  }
  await button(page, /Dísçóññéçt/).click();
  await expect(page.getByRole('status').first()).toContainText('Dísçóññéçtéd');

  // One with everything.
  info = { name: 'XZ', version: '1' };
  const schema = { type: 'object', properties: { x: { type: 'string' } } };
  lists = {
    'tools/list': { tools: [{ name: 'xx', description: 'XX', inputSchema: { ...schema, required: ['x'] } }, { name: 'zz' }, { name: 'xz' }, { name: 'zx' }] },
    'resources/list': { resources: [{ uri: 'x:x' }, { uri: 'x:zz' }] }, 'resources/templates/list': { resourceTemplates: [{ uriTemplate: 'x:{z}' }] },
    'prompts/list': { prompts: [{ name: 'xx', arguments: [{ name: 'z', required: true }] }] },
  };
  await connect();
  await expect(page.getByRole('status').first()).toContainText('Çóññéçtéd tó XZ');
  await expect(tool).toContainText('Réqúíréd: x');
  await check();
  await page.locator('#arg-xx-x').fill('XX');
  await button(page, /^\[Çáll xx/).click();
  await expect(page.locator('.mcp-result')).toContainText(/2 çóñtéñt blóçks/);
  await check();
  await page.getByRole('radio', { name: /Ráw JSÓÑ/ }).click();
  await page.locator('#mcp-raw').fill('{x');
  await button(page, /^\[Çáll xx/).click();
  await expect(tool.locator('.error')).toContainText('Éxpéçtéd');
  await check();
  for (const [name, says] of [['zz', 'Thé tóól répórtéd áñ érrór'], ['xz', 'XX (çódé -32602)']]) {
    await page.locator('.mcp-list button', { hasText: name }).click();
    await button(page, new RegExp(`^\\[Çáll ${name}`)).click();
    await expect(page.locator('.mcp-result')).toContainText(says);
    await check();
  }
  await page.locator('.mcp-list button', { hasText: 'zx' }).click();
  await button(page, /^\[Çáll zx/).click();
  await expect(tool).toContainText('Wáítíñg fór thé sérvér…');
  await check();
  await button(page, /^\[Çáñçél/).click();
  await expect(page.locator('.mcp-result')).toContainText('Çáñçélléd.');
  release();
  await button(page, /^\[Çáll zx/).click();
  await expect(tool).toContainText('Wáítíñg fór thé sérvér…');
  release();
  await expect(page.locator('.mcp-result')).toContainText('0 çóñtéñt blóçks');

  await page.getByRole('radio', { name: /^\[Résóúrçés/ }).click();
  await check('x:zz');
  await button(page, /^\[Réád x:x/).click();
  await expect(page.getByAltText(/^\[Résóúrçé x:x/)).toBeVisible();
  await page.getByLabel('z', { exact: true }).fill('zz');
  await page.locator('fieldset .btn').click();
  await expect(tool).toContainText('Dówñlóád (3 býtés');
  await expect(tool).toContainText('Émptý.');
  await check();
  await page.getByRole('radio', { name: /^\[Prómpts/ }).click();
  await page.getByLabel('z').fill('X');
  await button(page, /Gét prómpt/).click();
  await expect(page.locator('.mcp-msgs')).toContainText('XX');
  await check();
  await page.getByRole('radio', { name: /^\[Áçtívítý \(\d/ }).click();
  await expect(page.locator('.mcp-activity')).toContainText('XX');

  // The log: the messages are the protocol's, the notes are ours.
  expire = true;
  await page.locator('#mcp-level').selectOption('debug');
  await page.getByRole('radio', { name: /^\[Prótóçól lóg/ }).click();
  await expect(page.locator('.mcp-log')).toContainText('Séssíóñ éxpíréd (404)');
  await expect(page.locator('.mcp-log')).toContainText('Réspóñsé tó áñ úñkñówñ');
  await check();
  const [d] = await Promise.all([page.waitForEvent('download'), button(page, /Éxpórt JSÓÑ/).click()]);
  const notes = (JSON.parse(readFileSync(await d.path(), 'utf8')) as { note?: string }[]).flatMap((e) => e.note ?? []);
  expect(notes[0]).toContain('úñkñówñ');
  allowConsole(errors, /status of (404|405|500)|ERR_FAILED/);
});

test('curl-converter', async ({ page }) => {
  await openInTestLanguage(page, 'curl-converter');
  const cmd = page.locator('#curl-in'), code = page.locator('textarea').nth(1), own = ['JavaScript fetch', 'axios', 'Python requests'];
  await clean(page, ...own);
  await cmd.fill(`curl https://a.test -x zz -d @zz.json`);
  await expect(page.locator('.tool-root')).toContainText('Ígñóréd óptíóñ -x');
  await clean(page, ...own, 'zz.json');
  await cmd.fill(`curl https://a.test -F x=@zz.png`);
  await clean(page, ...own, '-F name=@file');
  await expect(code).toHaveValue(/files\[0\]\); \/\/ \[wás @zz\.png ~+\]/);
  for (const bad of ['zz', 'curl']) {
    await cmd.fill(bad);
    await expect(page.locator('.error')).toBeVisible();
    await clean(page, ...own, 'curl');
  }
});

test('api-tester', async ({ page, errors }) => {
  const headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
  const PNG = (await png(2, 2)).buffer;
  await page.route('https://api.test/**', async (r) => {
    const path = new URL(r.request().url()).pathname;
    if (r.request().method() === 'OPTIONS') return r.fulfill({ status: 204, headers });
    if (path === '/slow') return new Promise(() => {});
    if (path === '/png') return r.fulfill({ headers: { ...headers, 'content-type': 'image/png' }, body: PNG });
    if (path === '/bin') return r.fulfill({ headers: { ...headers, 'content-type': 'application/zip' }, body: Buffer.from([0, 1, 2, 3]) });
    if (path === '/none') return r.fulfill({ headers: { ...headers, 'content-type': 'text/plain' }, body: '' });
    return r.fulfill({ headers: { ...headers, 'content-type': 'application/json' }, body: '{"x":[1,2],"z":{"x":"xx"}}' });
  });
  await page.route('https://down.test/**', (r) => r.abort('failed'));
  await page.route('http://127.0.0.1:7899/**', (r) => r.abort('failed'));
  const tool = page.locator('.tool-root'), url = page.locator('#api-url'), tab = (n: number) => page.locator('.api-tabs').getByRole('radio').nth(n).click();
  // Methods, formats, addresses and the names of headers.
  const own = [/^curl [\s\S]*/, /https?:\/\/[^\s]*/, /\{\{[\w.]+\}\}(\/items)?/, /\b(GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS|JSON|XML)\b/, 'X-API-Key', 'URL', 'Ctrl+Enter', /curl -X POST .*/, 'curl', 'fetch', 'baseUrl', 'httpbin.org', /\bOK\b/];
  const check = async (...more: (string | RegExp)[]) => {
    await page.locator('.jk, .js, .jnum, .api-headers dt, .api-headers dd').evaluateAll((l) => l.forEach((e) => e.setAttribute('data-no-i18n', '')));
    await clean(page, ...own, ...more);
  };
  const send = async () => { await button(page, /^\[Séñd /).click(); };
  await openInTestLanguage(page, 'api-tester');
  await expect(page.getByTestId('network-note')).toContainText('réqúésts');
  await expect(tool).toContainText('Réqúésts ýóú séñd shów úp héré');
  await check('hello', 'world');

  // Headers
  await tab(1);
  const row = (n: number, i: number) => page.locator('.api .kvt-row').nth(n).locator('input:not([type=checkbox])').nth(i);
  await row(0, 0).fill('Cookie');
  await expect(tool).toContainText('ít wóñ’t bé séñt');
  await row(1, 0).fill('X-Token');
  await row(2, 0).fill('x x');
  await expect(tool.locator('.error')).toContainText('ísñ’t á válíd héádér ñámé');
  await check('Cookie', 'X-Token');
  await row(2, 0).fill('x');
  // Auth
  await tab(2);
  for (const n of [1, 2, 3, 0]) {
    await page.locator('.api .panel').first().getByRole('radio').nth(5 + n).click();
    await check('Cookie', 'X-Token');
  }
  // Body
  await tab(3);
  const kind = (n: number) => page.locator('.api .panel').first().getByRole('radio').nth(5 + n).click();
  await kind(1);
  await expect(tool).toContainText('réqúésts çáñ’t çárrý á bódý');
  await check('Cookie', 'X-Token');
  await page.locator('#api-method').selectOption('POST');
  await page.locator('#api-body').fill('{x');
  await expect(tool.locator('.error')).toContainText('Éxpéçtéd á qúótéd ñámé');
  await check('Cookie', 'X-Token');
  await page.locator('#api-body').fill('{"x":"{{zz}}"}');
  await expect(tool).toContainText('✓ [Válíd JSÓÑ');
  await expect(tool).toContainText('Ñót défíñéd: {{zz}}');
  await check('Cookie', 'X-Token');
  for (const n of [2, 3, 4, 5]) { await kind(n); await check('Cookie', 'X-Token'); }
  await page.locator('input[type=file]').setInputFiles({ name: 'zz.txt', mimeType: 'text/plain', buffer: Buffer.from('zz') });
  await expect(tool).toContainText('zz.txt · [2 B');
  await check('Cookie', 'X-Token');
  await tab(1);
  await row(3, 0).fill('Content-Type');
  await expect(tool).toContainText('sét bý thé brówsér fór múltípárt');
  await check('Cookie', 'X-Token', 'Content-Type');
  await tab(4);
  await check('Cookie', 'X-Token', 'Content-Type');
  // Addresses that can't be used
  for (const bad of ['', 'https://', 'ftp://x']) {
    await url.fill(bad);
    await expect(tool.locator('.error')).toBeVisible();
    await check('Cookie', 'X-Token', 'Content-Type', 'ftp://');
  }

  // A curl command
  await button(page, /Ñéw réqúést/).click();
  await button(page, /Ímpórt çúrl/).click();
  const paste = async (cmd: string) => { await page.locator('#api-curl').fill(cmd); await button(page, /^\[Ímpórt ~/).click(); };
  await paste('zz');
  await expect(tool.locator('.error').first()).toContainText('Stárt wíth “curl”');
  await check();
  await paste('curl -X PROPFIND https://api.test/x -F x=@z');
  await expect(tool).toContainText('PROPFIND réqúésts çáñ’t bé séñt');
  await check('PROPFIND', '-F name=@file');
  await paste("curl https://api.test/x -H 'X-Token: zz'");
  await expect(page.locator('#api-curl')).toHaveCount(0);

  // Responses
  const answers: [string, string, ...(string | RegExp)[]][] = [['x', '200 OK'], ['png', 'image/png'], ['bin', 'Bíñárý réspóñsé'], ['none', 'Émptý bódý']];
  await button(page, /Ñéw réqúést/).click();
  for (const [path, says] of answers) {
    await url.fill(`https://api.test/${path}`);
    await send();
    // A response that isn't text opens on its headers.
    if (path === 'bin') await tool.getByRole('radio', { name: /Préttý/ }).click();
    await expect(tool).toContainText(says);
    await expect(page.getByRole('status')).toContainText('míllíséçóñds');
    await check(/\b(application\/(json|zip)|image\/png|text\/plain)\b/);
    if (path === 'bin') {
      const [d] = await Promise.all([page.waitForEvent('download'), button(page, /Dówñlóád/).click()]);
      expect(d.suggestedFilename()).toMatch(/réspóñsé.*\.bin$/);
    }
  }
  await url.fill('https://api.test/x');
  await send();
  await page.locator('#api-search').fill('x');
  await expect(tool).toContainText('3 mátçhés');
  await check(/\b(application\/(json|zip)|image\/png|text\/plain)\b/);
  await tool.getByRole('radio', { name: /Réspóñsé héádérs/ }).click();
  await expect(tool).toContainText('Brówsérs óñlý shów');
  await check(/\b(application\/(json|zip)|image\/png|text\/plain)\b/, 'Access-Control-Expose-Headers');
  await tool.locator('summary', { hasText: 'Çópý ás' }).click();
  await check(/\b(application\/(json|zip)|image\/png|text\/plain)\b/, 'Access-Control-Expose-Headers');
  // History never shows a secret, and says it isn't kept.
  await tab(1);
  await row(0, 0).fill('X-Token');
  await row(0, 1).fill('zz');
  await send();
  await expect(page.locator('.api-history li').first()).toContainText('•••• [(ñót sávéd)');
  await page.getByLabel(/Sávé çrédéñtíáls/).check();
  await tab(2);
  await page.locator('.api .panel').first().getByRole('radio').nth(6).click();
  await expect(tool).toContainText('béçáúsé ýóú túrñéd óñ');
  await check('X-Token', /\b(application\/(json|zip)|image\/png|text\/plain)\b/);

  // No response
  await url.fill('https://api.test/slow');
  await send();
  await expect(page.getByRole('status')).toContainText('Séñdíñg…');
  await check('X-Token');
  await button(page, /Çáñçél/).click();
  await expect(page.locator('.api-fail')).toContainText('Réqúést çáñçélléd');
  await check('X-Token');
  for (const [address, says] of [['https://down.test/x', 'Thé sérvér máý álsó bé dówñ'], ['http://127.0.0.1:7899/x', 'Thé sérvér óñ lóçálhóst']]) {
    await url.fill(address);
    await send();
    await expect(page.locator('.api-fail')).toContainText(says);
    await check('X-Token', 'Access-Control-Allow-Origin');
  }
  await expect(page.locator('.api-history li').first()).toContainText('fáíléd');
  allowConsole(errors, /ERR_FAILED/);
});

test('api-tester: a request that timed out, and plain HTTP from a page with HTTPS', async () => {
  // The browser decides when these happen, so they are asked for here: the text is a message, in English and in German.
  const { configureTools } = await import('../src/config');
  const { addMessages } = await import('../src/i18n');
  const { explainFailure } = await import('../src/lib/api-request');
  (globalThis as { location?: unknown }).location = { protocol: 'https:' };
  try {
    expect(explainFailure(new DOMException('', 'TimeoutError'), 'https://a.test').title).toBe('The request timed out.');
    expect(explainFailure(new TypeError(), 'http://a.test').title).toBe('Blocked: this page is HTTPS and the URL is plain HTTP.');
    expect(explainFailure(new TypeError(), 'http://localhost').title).toBe('The browser couldn’t get a response.');
    const de = JSON.parse(readFileSync(new URL('../src/i18n/de/api-tester.json', import.meta.url), 'utf8'));
    addMessages('de', 'api-tester', de);
    configureTools({ language: 'de' });
    expect(explainFailure(new DOMException('', 'TimeoutError'), 'https://a.test')).toEqual({ title: de.timedOut, points: [de.timedOutWhy] });
    expect(explainFailure(new TypeError(), 'http://a.test').points).toEqual([de.mixedWhy, de.mixedFix.replace('{https}', 'https://')]);
  } finally { configureTools({ language: 'en' }); delete (globalThis as { location?: unknown }).location; }
});

test('fake-data-generator', async ({ page }) => {
  await openInTestLanguage(page, 'fake-data-generator');
  const tool = page.locator('.tool-root'), generate = button(page, /^\[Géñéráté ~/);
  // Names of tables and fields, languages, and the rows themselves.
  const own = [/\b(customers|orders|customer_id|users|rows|table_\d|field_\d)(\.\w+)?/, / (id|name|email|city|signed_up|plan|total|paid|x)(?= ~)/, /interface User \{[^}]*\}/, /English \(\w+\)/, 'Deutsch', 'Français', 'Español', /\b(JSON|CSV|NDJSON|SQL|CREATE TABLE)\b/];
  const field = async (kind: string) => { await page.locator('#fd-t0-f0-kind').selectOption(kind); };
  const check = async (...more: (string | RegExp)[]) => {
    await page.locator('.fd-preview table').evaluateAll((l) => l.forEach((e) => e.setAttribute('data-no-i18n', '')));
    await clean(page, ...own, ...more);
  };
  await check('product');
  for (const kind of await page.locator('#fd-t0-f0-kind option').evaluateAll((l) => (l as HTMLOptionElement[]).map((o) => o.value))) {
    await field(kind);
    await check('product');
  }
  await generate.click(); // the last kind is a reference, and nothing is chosen
  await expect(tool.locator('.error')).toContainText('Çhóósé thé fíéld thát id íñ customers');
  await check('product', 'id');
  await field('id');
  await generate.click();
  await expect(page.getByTestId('fd-summary')).toContainText('100 customers');
  await check('product');
  let [d] = await Promise.all([page.waitForEvent('download'), button(page, /Dówñlóád áll/).click()]);
  expect(d.suggestedFilename()).toMatch(/fáké-dátá.*\.zip/);
  await page.locator('#fd-t0-f1-name').fill('');
  await generate.click();
  await expect(tool.locator('.error')).toContainText('Évérý fíéld íñ customers');
  await check('product');
  await page.locator('#fd-t1-name').fill('');
  await generate.click();
  await expect(tool.locator('.error')).toContainText('Évérý táblé');
  await check('product');

  // Two tables that need each other
  await page.locator('#fd-t1-name').fill('orders');
  await page.locator('#fd-t0-f1-name').fill('x');
  await page.locator('#fd-t0-f1-kind').selectOption('ref');
  await page.locator('#fd-t0-f1-ref').selectOption('orders.id');
  await generate.click();
  await expect(tool.locator('.error')).toContainText('íñ á lóóp');
  await check('product');
  await button(page, /Rémóvé táblé/).click();
  await button(page, /Ádd táblé/).click();
  await button(page, /Ádd fíéld/).click();
  await check('product');

  // From a schema or a type
  await tool.locator('summary').click();
  for (const [text, n, says] of [['{x', 0, 'Éxpéçtéd á qúótéd ñámé'], ['{}', 0, 'thé sçhémá hás ñó'], ['zz', 1, 'Pásté óñé'], ['type X = { ( }', 1, 'Ñó fíélds']] as const) {
    await page.locator('#fd-import').fill(text);
    await page.locator('.fd-import .btn').nth(n).click();
    await expect(tool.locator('.fd-import .error')).toContainText(new RegExp(says, 'i'));
    await check('product', 'interface User { id: number; name: string }');
  }
  await page.locator('#fd-import').fill('interface User { id: number }');
  await page.locator('.fd-import .btn').nth(1).click();
  await expect(page.locator('#fd-t2-name')).toHaveValue('users');
  while (await page.locator('.fd-table').count() > 1) await button(page, /Rémóvé táblé/).click();
  await tool.getByRole('radio', { name: 'SQL' }).click();
  await generate.click();
  await expect(page.getByTestId('fd-summary')).toContainText('100 users');
  [d] = await Promise.all([page.waitForEvent('download'), button(page, /Dówñlóád/).click()]);
  expect(d.suggestedFilename()).toBe('users.sql');
  await check('product', 'users.sql');
});

test('jwt-decoder', async ({ page }) => {
  await openInTestLanguage(page, 'jwt-decoder');
  const status = page.getByTestId('jwt-status'), token = page.locator('#jwt-token'), secret = page.locator('#jwt-secret');
  const made = (header: object, payload: object, signature = 'eA') => [header, payload].map((x) => Buffer.from(JSON.stringify(x)).toString('base64url')).concat(signature).join('.');
  const own = ['HS256/384/512', /\bRS256\b/, /\d+\/\d+\/\d+, [\d:]+ [AP]M/, /\(?(in )?[\d,]+ (days?|hours?|minutes?|seconds?)( ago)?\)?/];
  // The decoded token is data.
  const check = async () => { await page.locator('.tool-root pre').evaluateAll((l) => l.forEach((e) => e.setAttribute('data-no-i18n', ''))); await clean(page, ...own); };
  await expect(status).toContainText('Déçódéd, ñót vérífíéd.');
  await check();
  await secret.fill('sample-secret');
  await expect(status).toContainText('✓ Thé sígñátúré mátçhés thís séçrét.');
  await check();
  await secret.fill('zz');
  await expect(status).toContainText('Dóñ’t trúst thís tókéñ.');
  await check();
  await token.fill(made({ alg: 'HS256' }, { iat: 1, nbf: 1, exp: 1 }));
  await expect(page.locator('.kv')).toContainText('éxpíréd');
  await check();
  await token.fill(made({ alg: 'none' }, {}, ''));
  await expect(status).toContainText('Ít hás ñó sígñátúré');
  await check();
  await token.fill(made({ alg: 'RS256' }, {}));
  await expect(status).toContainText('çáñ’t çhéçk RS256');
  await check();
  for (const bad of ['zz', 'z.z.z']) {
    await token.fill(bad);
    await expect(page.locator('.tool-root .error')).toBeVisible();
    await check();
  }
});

test('uuid-generator', async ({ page }) => {
  await openInTestLanguage(page, 'uuid-generator');
  await clean(page);
  await page.getByRole('radio').nth(1).click();
  for (const box of await page.locator('input[type=checkbox]').all()) await box.check();
  await button(page, /Géñéráté/).click();
  await expect(page.locator('textarea')).toHaveValue(/^[0-9A-F]{32}\n/);
  await clean(page);
});

test('timestamp-converter', async ({ page }) => {
  await openInTestLanguage(page, 'timestamp-converter');
  const input = page.locator('#ts-in'), tool = page.locator('.tool-root');
  // Zones, times as standards write them, and how long ago it is from the browser.
  const own = [/\b[A-Z]\w+(\/[\w+-]+)+/, 'UTC', 'ISO 8601', 'RFC 2822', /[A-Z][a-z]{2}, \d\d [A-Z][a-z]{2} \d{4}/, /(in )?[\d,]+ (years?|months?|weeks?|days?|hours?|minutes?|seconds?)( ago)?/, 'now', /(last|next) year|yesterday|tomorrow/, /^[A-Z][\w+-]+$/];
  for (const [typed, says] of [['1700000000', 'séçóñds'], ['1700000000000', 'míllíséçóñds'], ['1700000000000000', 'míçróséçóñds'], ['1700000000000000000', 'ñáñóséçóñds']]) {
    await input.fill(typed);
    await expect(tool).toContainText(`réád ás ${says}`);
    await expect(tool).toContainText('2023-11-14');
    await clean(page, ...own);
  }
  for (const bad of ['zz', '9999999999999999999999999']) {
    await input.fill(bad);
    await expect(page.locator('.error')).toBeVisible();
    await clean(page, ...own);
  }
  await button(page, /Ñów \(ms\)/).click();
  await expect(input).toHaveValue(/^\d{13}$/);
  await button(page, /Ñów \(s\)/).click();
  await expect(input).toHaveValue(/^\d{10}$/);
});

test('timestamp-converter: a date is read the way each language writes it', async ({ page }) => {
  for (const [language, typed] of [['es', '3/12/2026 14:30'], ['pt-BR', '03/12/2026 14:30'], ['fr', '03/12/2026 14:30'], ['de', '3.12.2026, 14:30'], ['hi', '3/12/2026 14:30'], ['mr', '3/12/2026 14:30'], ['zh-Hans', '2026/12/3 14:30'], ['ko', '2026-12-03 14:30']]) {
    await page.goto(`/tools/timestamp-converter/?lang=${language}`, { waitUntil: 'networkidle' });
    await page.locator('#ts-in').fill(typed);
    await expect(page.locator('.tool-root')).toContainText('2026-12-03 14:30:00');
  }
});

test('cron-explainer', async ({ page }) => {
  await openInTestLanguage(page, 'cron-explainer');
  const input = page.locator('#cron-in'), says = page.locator('.result-card div').first();
  // Days and months come from the browser.
  const own = [/[A-Z][a-z]{2}, [A-Z][a-z]{2} \d+, \d{4}(, | at )\d\d:\d\d/, /\b(Sun|Mon|Tues|Wednes|Thurs|Fri|Satur)day\b/, /\b(January|February|March|April|May|June|December)\b/, 'UTC'];
  await expect(says).toHaveText(/^\[át 09:00 ~+\], \[Monday thróúgh Friday/);
  await clean(page, ...own);
  for (const chip of await page.locator('.chip').all()) {
    await chip.click();
    await clean(page, ...own);
  }
  for (const e of ['* * * * *', '5-10 9 * * *', '0 9,12,17 1,15 1-3 1', '5 */3 1-7 2 1-5', '1 */5 */2 */2 */2', '5,10 9-17 3/2 1,6 1,3', '5-10 8/2 5 3/2 2/2', '@daily']) {
    await input.fill(e);
    await expect(says).toHaveText(/\[/);
    await clean(page, ...own);
  }
  await page.getByRole('radio').nth(1).click();
  await input.fill('0 0 30 2 *');
  await expect(page.locator('.tool-root')).toContainText('ñévér rúñs');
  await clean(page, ...own);
  for (const bad of ['* *', '61 * * * *', '*/0 * * * *', '* * * * 5-1']) {
    await input.fill(bad);
    await expect(page.locator('.error')).toBeVisible();
    await clean(page, ...own);
  }
});

test('subnet-calculator', async ({ page }) => {
  await openInTestLanguage(page, 'subnet-calculator');
  const input = page.locator('#sn-in'), tool = page.locator('.tool-root');
  await clean(page);
  for (const [address, kind] of [['10.0.0.0/8', 'Príváté'], ['127.0.0.1/30', 'Lóópbáçk'], ['169.254.0.1/31', 'Líñk-lóçál'], ['100.64.0.0/10', 'Çárríér-grádé'], ['203.0.113.9/29', 'Dóçúméñtátíóñ'], ['198.18.0.0/15', 'Béñçhmárkíñg'], ['224.0.0.1/32', 'Múltíçást'], ['250.0.0.1/4', 'Résérvéd'], ['0.0.0.0/0', 'Thís ñétwórk'], ['8.8.0.8/20', 'Públíç']]) {
    await input.fill(address);
    await expect(tool).toContainText(kind);
    await clean(page);
  }
  await page.locator('.tool-root select').selectOption('32');
  await expect(tool).toContainText('(fírst 256 shówñ)');
  await expect(tool).toContainText('çóñtáíñs ýóúr áddréss');
  await clean(page);
  for (const bad of ['zz', '1.2.3.400', '1.2.3.4/33', '1.2.3.4 255.0.255.0']) {
    await input.fill(bad);
    await expect(page.locator('.error')).toBeVisible();
    await clean(page);
  }
});

test('chmod-calculator', async ({ page }) => {
  await openInTestLanguage(page, 'chmod-calculator');
  const own = [/[r-][w-][xsS-][r-][w-][xsS-][r-][w-][xtT-]/, 'setuid', 'setgid', 'sticky', '/tmp', 'ls -l'];
  await clean(page, ...own);
  await page.locator('#ch-in').fill('zz');
  await expect(page.locator('.error')).toBeVisible();
  await page.locator('#ch-path').fill('');
  await expect(page.locator('code.output')).toContainText('fílé');
  await clean(page, ...own);
});

test('number-base-converter', async ({ page }) => {
  await openInTestLanguage(page, 'number-base-converter');
  const type = async (key: string, text: string) => { await page.locator(`#nb-${key}`).fill(text); };
  await clean(page);
  for (const [key, text, says] of [['dec', '-1', 'Píçk á wídth'], ['dec', '0', 'Zéró']]) {
    await type(key, text);
    await expect(page.locator('.tool-root')).toContainText(says);
    await clean(page);
  }
  for (const [key, text] of [['dec', '12,5'], ['dec', '-'], ['dec', '0x'], ['hex', '0x'], ['dec', '9z']]) {
    await type(key, text);
    await expect(page.locator('.error')).toBeVisible();
    await clean(page);
  }
  await page.locator('#nb-width').selectOption('8');
  for (const [key, text] of [['hex', 'fff'], ['dec', '200']]) {
    await type(key, text);
    await expect(page.locator('.error')).toBeVisible();
    await clean(page);
  }
  await page.locator('input[type=checkbox]').first().uncheck();
  await type('dec', '300');
  await expect(page.locator('.error')).toContainText('úñsígñéd');
  await clean(page);
});

/** One of the test files, to add next to files that are made here. */
const fixture = (name: string, mimeType: string) => ({ name, mimeType, buffer: readFileSync(file(name)) });

test('image-flows', async ({ page, context }) => {
  await openInTestLanguage(page, 'image-flows');
  const say = page.getByRole('status'), own = ['JSON', 'ZIP', '{name}', '{n}'];
  const photos = page.locator('input[accept="image/*"]'), json = page.locator('input[accept*=json]');
  const steps = page.locator('.flow-step');
  await clean(page, ...own);
  await expect(page.locator('#flow-name')).toHaveValue(/Wéb-réádý phótós/);
  await expect(page.locator('#flow-pattern')).toHaveValue(/^\[\{name\}-wéb/);
  await page.locator('#flow-load').selectOption('starter:1');
  await expect(say).toContainText('Lóádéd “[Sháré wíthóút lóçátíóñ');
  await expect(steps.nth(1).locator('input').first()).toHaveValue(/© Ýóúr ñámé/); // goes on the photo in the page's language
  await expect(page.locator('.tool-root')).toContainText('Óthér çámérá détáíls áré képt.');
  await clean(page, ...own);
  await steps.nth(1).locator('input').first().fill('');
  await expect(steps.nth(1)).toContainText('thís stép dóés ñóthíñg');
  for (let i = 0; i < 2; i++) await page.locator('.flow-steps li').first().getByRole('button').last().click();
  await expect(page.locator('.tool-root')).toContainText('Ñó stéps ýét');
  await expect(page.locator('.tool-root')).toContainText('íñçlúdíñg thé lóçátíóñ, áré képt');
  await clean(page, ...own);
  for (const kind of ['resize', 'convert', 'compress', 'watermark', 'strip']) {
    await page.locator('#flow-add').selectOption(kind);
    await button(page, /Ádd stép/).click();
    await expect(say).toContainText('áddéd ás stép');
    await clean(page, ...own);
  }
  await page.locator('.flow-steps li').nth(1).getByRole('button', { name: /Móvé .* úp/ }).click();
  await expect(say).toContainText('móvéd tó stép 1 óf 5');
  await clean(page, ...own);
  // Keep, delete, export, share
  await button(page, /^\[Sávé/).click();
  await expect(say).toContainText('Sávéd “');
  await clean(page, ...own);
  await button(page, /Délété sávéd/).click();
  await expect(say).toContainText('Délétéd “');
  await clean(page, ...own);
  const [d] = await Promise.all([page.waitForEvent('download'), button(page, /Éxpórt/).click()]);
  expect(d.suggestedFilename()).toBe('share-without-location.flow.json');
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await button(page, /Çópý sháré líñk/).click();
  await expect(say).toContainText('ñévér séñt tó á sérvér');
  await clean(page, ...own);
  const link = await page.evaluate(() => navigator.clipboard.readText());
  await page.evaluate(() => { navigator.clipboard.writeText = () => Promise.reject(new Error('no')); });
  await button(page, /Çópý sháré líñk/).click();
  await expect(say).toContainText('Sháré líñk: http');
  await clean(page, ...own, /http\S+/);
  // Files and links that aren't a flow
  await json.setInputFiles({ name: 'a.json', mimeType: 'application/json', buffer: readFileSync(await d.path()) });
  await expect(say).toContainText('Ímpórtéd “[Sháré wíthóút lóçátíóñ');
  await clean(page, ...own);
  for (const [text, says] of [['nope', 'ñót válíd JSÓÑ'], ['{}', 'ñót áñ Ímágé Flóws réçípé'], ['{"v":2,"steps":[]}', 'ñéwér vérsíóñ']]) {
    await json.setInputFiles({ name: 'a.json', mimeType: 'application/json', buffer: Buffer.from(text) });
    await expect(page.locator('.error')).toContainText(says);
    await clean(page, ...own);
  }
  await page.evaluate(() => { location.hash = 'r=bm90IGpzb24'; });
  await expect(page.locator('.error')).toContainText('sháré líñk ís dámágéd');
  await clean(page, ...own);
  await page.evaluate((hash) => { location.hash = hash; }, new URL(link).hash);
  await expect(say).toContainText('Lóádéd thé sháréd flów');
  await clean(page, ...own);
  await page.evaluate(() => { Storage.prototype.setItem = () => { throw new DOMException('full', 'QuotaExceededError'); }; });
  await button(page, /^\[Sávé/).click();
  await expect(page.locator('.error')).toContainText('réçípés çáñ’t bé sávéd héré');
  await clean(page, ...own);
  // Photos
  await photos.setInputFiles([fixture('gps.jpg', 'image/jpeg'), { name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('x') }]);
  await expect(page.locator('.error')).toContainText('1 fílé ís ñót áñ ímágé');
  await clean(page, ...own);
  await photos.setInputFiles({ name: 'broken.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('x') });
  const heard = await listen(page);
  await button(page, /Rúñ óñ 2 phótós/).click();
  await expect(say).toContainText('Dóñé: 1 óf 2 phótós, 1 fáíléd.');
  expect(await heard()).toMatch(/Rúññíñg .* óñ 2 phótós/);
  await expect(page.locator('td .error')).toContainText('çáñ’t ópéñ thís fílé');
  await clean(page, ...own);
  const [one] = await Promise.all([page.waitForEvent('download'), page.locator('td').getByRole('button', { name: /Dówñlóád/ }).click()]);
  expect(one.suggestedFilename()).toBe('gps.webp');
  await button(page, /Rémóvé broken\.jpg/).click();
  await photos.setInputFiles(Array.from({ length: 12 }, (_, i) => ({ name: `p${i}.jpg`, mimeType: 'image/jpeg', buffer: readFileSync(file('landscape.jpg')) })));
  await button(page, /Rúñ óñ 13 phótós/).click();
  await button(page, /Çáñçél/).click();
  await expect(say).toContainText(/Çáñçélléd\. \d+ óf 13 fíñíshéd/);
  await clean(page, ...own);
  await button(page, /Çléár phótós/).click();
  await expect(page.locator('table')).toHaveCount(0);
});

test('pdf-flows', async ({ page, context }) => {
  await openInTestLanguage(page, 'pdf-flows');
  const say = page.getByRole('status'), own = ['JSON', 'ZIP', '{name}', '{n}', 'JPG', '100 MB', 'alpha', 'Images', /this\.program: .*startxref/]; // the last is the PDF engine's own text
  const pdfs = page.locator('input[accept*=pdf]'), json = page.locator('input[accept*=json]');
  const open = async (steps: { kind: string; options?: object }[], name = '') => {
    await page.evaluate((hash) => { location.hash = hash; }, `r=${Buffer.from(JSON.stringify({ v: 1, name, steps })).toString('base64url')}`);
    await expect(page.locator('.flow-step')).toHaveCount(steps.length);
    await expect(say).toContainText('Lóádéd thé sháréd flów');
  };
  const run = async (n: number) => {
    await button(page, new RegExp(`Rúñ óñ ${n} PDF`)).click();
    await expect(say).toContainText('Dóñé: ', { timeout: 30_000 });
    await clean(page, ...own);
  };
  await clean(page, ...own);
  // What goes on the pages is in the page's language.
  await expect(page.locator('.flow-step input').first()).toHaveValue(/ÇÓÑFÍDÉÑTÍÁL/);
  await expect(page.getByLabel(/Fórmát/).locator('option').nth(2)).toHaveText(/Págé 3 óf 12/);
  await pdfs.setInputFiles([fixture('alpha.pdf', 'application/pdf'), { name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('x') }]);
  await expect(page.locator('.error')).toContainText('ñót á PDF');
  await clean(page, ...own);
  await run(1);
  await expect(page.locator('td')).toContainText(['alpha.pdf', '', 'Dóñé', '']);
  for (const i of [1, 2]) {
    await page.locator('#flow-load').selectOption(`starter:${i}`);
    await expect(say).toContainText('Lóádéd “');
    await clean(page, ...own);
  }
  await expect(page.locator('#flow-pattern')).toHaveValue(/^\[\{name\}-mérgéd/);
  // Every kind of step. The last one is the last.
  await page.locator('.flow-steps li').first().getByRole('button').last().click();
  await expect(page.locator('.tool-root')).toContainText('Ñó stéps ýét');
  for (const kind of ['rotate', 'watermark', 'page-numbers', 'compress', 'merge', 'to-images']) {
    await page.locator('#flow-add').selectOption(kind);
    await button(page, /Ádd stép/).click();
    await expect(say).toContainText('áddéd ás stép');
    await clean(page, ...own);
  }
  await expect(page.locator('.tool-root')).toContainText('ís thé lást stép');
  await expect(page.locator('.tool-root')).toContainText('ímágés, óñé pér págé');
  await page.locator('.flow-step').nth(3).locator('select').selectOption('lossless');
  await page.locator('.flow-step').nth(1).locator('input').first().fill('');
  await clean(page, ...own);
  await page.locator('.flow-steps li').nth(1).getByRole('button', { name: /Móvé .* úp/ }).click();
  await expect(say).toContainText('móvéd tó stép 1 óf 6');
  await clean(page, ...own);
  // A page as an image
  await open([{ kind: 'to-images', options: { dpi: 72 } }], 'Images');
  await run(1);
  await expect(page.locator('ul.list li').first()).toContainText('alpha-págé-001');
  const [zip] = await Promise.all([page.waitForEvent('download'), button(page, /Dówñlóád áll/).click()]);
  expect(zip.suggestedFilename()).toBe('images.zip');
  // Protect
  await open([{ kind: 'protect' }]);
  await expect(page.locator('#flow-name')).toHaveValue(/Úñtítléd flów/);
  await expect(page.locator('.tool-root')).toContainText('ñót á lóçk');
  await clean(page, ...own);
  await page.locator('#flow-password').fill('open');
  await run(1);
  // Files that can't be read
  await pdfs.setInputFiles([fixture('locked.pdf', 'application/pdf'), broken]);
  await page.locator('#flow-password').fill('open');
  const heard = await listen(page);
  await run(3);
  expect(await heard()).toMatch(/Rúññíñg .* óñ 3 PDFs/);
  await expect(say).toContainText('1 óf 3 PDFs, 2 fáíléd.');
  await expect(page.locator('td .error')).toHaveCount(2);
  await pdfs.setInputFiles(Array.from({ length: 18 }, () => file('beta.pdf')));
  await expect(page.locator('.error').first()).toContainText('Át móst 20 PDFs');
  await clean(page, ...own);
  await page.evaluate(() => {
    const data = new DataTransfer();
    const big = new File(['x'], 'big.pdf', { type: 'application/pdf' });
    Object.defineProperty(big, 'size', { value: 101 * 1024 * 1024 }); // without making 100 MB
    data.items.add(big);
    const drop = new DragEvent('drop', { bubbles: true, cancelable: true });
    Object.defineProperty(drop, 'dataTransfer', { value: { files: [big] } });
    document.querySelector('.dropzone')!.dispatchEvent(drop);
  });
  await expect(page.locator('.error').first()).toContainText('óvér 100 MB');
  await clean(page, ...own);
  await button(page, /Çléár PDFs/).click();
  // Cancelling
  await open([{ kind: 'to-images', options: { dpi: 300 } }], 'Images');
  await pdfs.setInputFiles([file('alpha.pdf'), file('beta.pdf')]);
  await button(page, /Rúñ óñ 2 PDFs/).click();
  await button(page, /Çáñçél/).click();
  await expect(say).toContainText('Çáñçélléd. 0 óf 2');
  await clean(page, ...own);
  // Keep, delete, export, share
  await button(page, /^\[Sávé/).click();
  await expect(say).toContainText('Sávéd “Images”');
  await clean(page, ...own);
  await button(page, /Délété sávéd/).click();
  await expect(say).toContainText('Délétéd “');
  await clean(page, ...own);
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await button(page, /Çópý sháré líñk/).click();
  await expect(say).toContainText('ñévér séñt tó á sérvér');
  await json.setInputFiles({ name: 'a.json', mimeType: 'application/json', buffer: Buffer.from('{"steps":[{"kind":"rotate"}]}') });
  await expect(say).toContainText('wíth 1 stép.');
  await clean(page, ...own);
  for (const [text, says] of [['nope', 'ñót válíd JSÓÑ'], ['{}', 'ñót á PDF Flóws réçípé'], ['{"v":2,"steps":[]}', 'ñéwér vérsíóñ']]) {
    await json.setInputFiles({ name: 'a.json', mimeType: 'application/json', buffer: Buffer.from(text) });
    await expect(page.locator('.error')).toContainText(says);
    await clean(page, ...own);
  }
});

test('make-your-own', async ({ page, context }) => {
  await openInTestLanguage(page, 'make-your-own');
  const say = page.getByRole('status'), own = ['JSON', 'ZIP', '{name}', '{n}', 'PDF', 'A4', 'alpha', 'beta', 'Mix', 'notes', '$<name>', /this\.program: .*startxref/]; // the last is the PDF engine's own text
  const files = page.locator('.dropzone input[type=file]'), json = page.locator('input[accept^=".json"]');
  const open = async (steps: { kind: string; options?: object }[], name = 'Mix') => {
    await page.evaluate((hash) => { location.hash = hash; }, `r=${Buffer.from(JSON.stringify({ v: 1, name, steps })).toString('base64url')}`);
    // Over a flow with changes, it asks first.
    const asks = page.getByTestId('flow-unsaved');
    await expect(asks.or(say.filter({ hasText: 'Lóádéd thé sháréd flów' })).first()).toBeVisible();
    if (await asks.isVisible()) await button(page, /Ópéñ ít/).click();
    await expect(page.locator('.flow-step')).toHaveCount(steps.length);
    await expect(say).toContainText('Lóádéd thé sháréd flów');
  };
  const run = async (n: number) => {
    await button(page, new RegExp(`Rúñ óñ ${n} fílé`)).click();
    await expect(say).toContainText('Dóñé: ', { timeout: 30_000 });
    await clean(page, ...own);
  };
  // Nothing yet, then every step there is, group by group
  await expect(page.locator('#flow-name')).toHaveValue(/Úñtítléd flów/);
  await expect(page.locator('.tool-root')).toContainText('Ádd á fírst stép');
  await clean(page, ...own);
  for (const kind of ['image.resize', 'image.convert', 'image.compress', 'image.watermark', 'image.strip', 'image.to-pdf', 'pdf.rotate', 'pdf.watermark', 'pdf.page-numbers', 'pdf.compress', 'pdf.merge', 'pdf.to-text', 'text.replace', 'text.case', 'text.clean']) {
    await page.locator('#flow-add').selectOption(kind);
    await button(page, /Ádd stép/).click();
  }
  await expect(page.locator('.flow-step')).toHaveCount(15);
  await expect(page.locator('.flow-io').nth(5)).toHaveText(/Ímágés.* → .*PDF/);
  await expect(page.getByTestId('flow-next')).toContainText('thé ñéxt stép géts');
  await clean(page, ...own);
  await page.locator('.flow-step').nth(12).locator('input').first().fill('(');
  await page.locator('.flow-step').nth(12).getByRole('checkbox').first().check();
  await expect(page.locator('.flow-step').nth(12)).toContainText('hás á místáké');
  await clean(page, ...own, /Invalid regular expression.*/); // the browser's own words
  // A step in the wrong place
  await page.locator('.flow-steps li').nth(6).getByRole('button', { name: /Móvé .* úp/ }).click();
  await expect(page.locator('.error')).toContainText('çáñ’t çómé áftér');
  await clean(page, ...own, /Invalid regular expression.*/);
  // The starters
  // The flow above has changes that aren't saved: asked before another one replaces it
  await page.locator('#flow-load').selectOption('starter:0');
  await expect(page.getByTestId('flow-unsaved')).toContainText('áré ñót sávéd');
  await clean(page, ...own, /Invalid regular expression.*/);
  await button(page, /Kéép wórkíñg óñ míñé/).click();
  await page.locator('#flow-load').selectOption('starter:0');
  await button(page, /Ópéñ ít/).click();
  for (const i of [0, 1, 2]) {
    await page.locator('#flow-load').selectOption(`starter:${i}`);
    await expect(say).toContainText('Lóádéd “');
    await clean(page, ...own);
  }
  // PDFs to pages to one PDF, with a password
  await open([{ kind: 'pdf.to-images', options: { dpi: 72 } }, { kind: 'image.resize', options: { w: 200, h: 200 } }, { kind: 'image.to-pdf' }, { kind: 'pdf.protect' }]);
  await expect(page.getByTestId('flow-next')).toContainText('ís thé lást stép');
  await clean(page, ...own);
  await files.setInputFiles([fixture('alpha.pdf', 'application/pdf'), fixture('beta.pdf', 'application/pdf'), { name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('x') }]);
  await expect(page.locator('.error').first()).toContainText('wás léft óút');
  await clean(page, ...own);
  await page.locator('#flow-password').fill('open');
  const heard = await listen(page);
  await run(2);
  expect(await heard()).toMatch(/Rúññíñg .* óñ 2 fílés/);
  await expect(page.getByTestId('flow-results')).toContainText('1 résúlt');
  // A file that can't be read, and text
  await open([{ kind: 'pdf.to-text', options: { markers: true } }, { kind: 'text.case', options: { to: 'upper' } }]);
  await expect(button(page, /Rúñ óñ 2 fílés/)).toBeVisible(); // the PDFs are still there: this flow takes them too
  await button(page, /Çléár fílés/).click();
  await files.setInputFiles([fixture('alpha.pdf', 'application/pdf'), broken]);
  await run(2);
  await expect(say).toContainText('1 résúlt, 1 fáíléd.');
  await expect(page.getByTestId('flow-failures')).toContainText('Çóúld ñót bé próçésséd');
  await files.setInputFiles(Array.from({ length: 20 }, () => file('beta.pdf')));
  await expect(page.locator('.error').first()).toContainText('Át móst 20 fílés');
  await clean(page, ...own);
  await button(page, /Çléár fílés/).click();
  // Cancelling
  await open([{ kind: 'pdf.to-images', options: { dpi: 300 } }]);
  await files.setInputFiles([file('alpha.pdf'), file('beta.pdf')]);
  await button(page, /Rúñ óñ 2 fílés/).click();
  await button(page, /Çáñçél/).click();
  await expect(say).toContainText('Ñóthíñg wás képt');
  await clean(page, ...own);
  // Keep, delete, export, share
  await button(page, /^\[Sávé/).click();
  await expect(say).toContainText('Sávéd “Mix”');
  await clean(page, ...own);
  await button(page, /Délété sávéd/).click();
  await expect(page.getByTestId('flow-ask')).toContainText('ágáíñ tó rémóvé');
  await clean(page, ...own);
  await button(page, /Délété sávéd/).click();
  await expect(say).toContainText('Délétéd “');
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await button(page, /Çópý sháré líñk/).click();
  await expect(say).toContainText('ñévér séñt tó á sérvér');
  await json.setInputFiles({ name: 'a.json', mimeType: 'application/json', buffer: Buffer.from('{"steps":[{"kind":"text.clean"}]}') });
  await expect(say).toContainText('wíth 1 stép.');
  await clean(page, ...own);
  for (const [text, says] of [['nope', 'ñót válíd JSÓÑ'], ['{}', 'ñót á flów mádé wíth'], ['{"v":2,"steps":[]}', 'ñéwér vérsíóñ'], ['{"steps":[{"kind":"pdf.protect"},{"kind":"text.case"}]}', 'çáñ’t çómé áftér']]) {
    await json.setInputFiles({ name: 'a.json', mimeType: 'application/json', buffer: Buffer.from(text) });
    await expect(page.locator('.error')).toContainText(says);
    await clean(page, ...own);
  }
  await page.evaluate(() => { location.hash = 'open=Gone'; });
  await expect(page.locator('.error')).toContainText('ís ñót sávéd íñ thís brówsér');
  await clean(page, ...own, 'Gone');
});

test('a flow saved in one language opens in another, and keeps what the person wrote', async ({ page }) => {
  const words = {
    en: { ready: 'Web-ready photos', mark: '© Your name', merged: '{name}-merged', stamp: 'CONFIDENTIAL' },
    es: { ready: 'Fotos listas para la web', mark: '© Tu nombre', merged: '{name}-unido', stamp: 'CONFIDENCIAL' },
    'pt-BR': { ready: 'Fotos prontas para a web', mark: '© Seu nome', merged: '{name}-juntado', stamp: 'CONFIDENCIAL' },
    fr: { ready: 'Photos prêtes pour le web', mark: '© Votre nom', merged: '{name}-fusionne', stamp: 'CONFIDENTIEL' },
    de: { ready: 'Fotos fürs Web', mark: '© Dein Name', merged: '{name}-zusammengefuegt', stamp: 'VERTRAULICH' },
    hi: { ready: 'वेब के लिए तैयार फ़ोटो', mark: '© आपका नाम', merged: '{name}-merged', stamp: 'गोपनीय' },
    mr: { ready: 'वेबसाठी तयार फोटो', mark: '© तुमचे नाव', merged: '{name}-merged', stamp: 'गोपनीय' },
    'zh-Hans': { ready: '适合网页的照片', mark: '© 你的名字', merged: '{name}-merged', stamp: '机密' },
    ko: { ready: '웹용 사진', mark: '© 내 이름', merged: '{name}-merged', stamp: '대외비' },
  };
  const codes = Object.keys(words) as (keyof typeof words)[];
  const open = async (slug: string, code: string) => {
    await page.goto(`/flows/${slug}/?lang=${code}`, { waitUntil: 'networkidle' });
    await page.waitForFunction(() => !document.querySelector('.tool-loading'));
  };
  const save = page.locator('.tool-root .panel').first().locator('button').first();
  const load = (name: string) => page.locator('#flow-load').selectOption({ label: name });
  for (const [i, code] of codes.entries()) {
    const own = words[code], other = words[codes[(i + 1) % codes.length]], next = codes[(i + 1) % codes.length];
    await open('image-flows', code);
    await page.evaluate(() => localStorage.clear());
    await expect(page.locator('#flow-name')).toHaveValue(own.ready);
    await save.click(); // a ready-made flow, as it is
    await page.locator('#flow-load').selectOption('starter:1');
    await page.locator('#flow-name').fill('Ma vitrine 2');
    await save.click();
    await page.locator('.flow-step input').first().fill('© Ada');
    await page.locator('#flow-name').fill('Ada');
    await save.click();
    const saved = await page.evaluate(() => localStorage.getItem('tb-flows-recipes')!);
    if (code !== 'en') for (const w of [own.ready, own.mark]) expect(saved).not.toContain(w); // no translated text
    await open('image-flows', next);
    await expect(page.locator('#flow-load optgroup').last().locator('option')).toHaveText(['Ada', 'Ma vitrine 2', other.ready]);
    await load('Ma vitrine 2');
    await expect(page.locator('.flow-step input').first()).toHaveValue(other.mark);
    await load('Ada');
    await expect(page.locator('.flow-step input').first()).toHaveValue('© Ada');

    // The same for a share link, and the words on the pages of a PDF.
    await open('pdf-flows', code);
    await expect(page.locator('.flow-step input').first()).toHaveValue(own.stamp);
    await page.locator('#flow-load').selectOption('starter:2');
    await expect(page.locator('#flow-pattern')).toHaveValue(own.merged);
    await page.evaluate(() => { navigator.clipboard.writeText = (x) => { document.body.dataset.link = x; return Promise.resolve(); }; });
    await page.locator('.tool-root .panel').first().locator('button').last().click();
    const hash = new URL((await page.evaluate(() => document.body.dataset.link))!).hash;
    await page.goto(`/flows/pdf-flows/?lang=${next}${hash}`, { waitUntil: 'networkidle' });
    await expect(page.locator('#flow-pattern')).toHaveValue(other.merged);
    await expect(page.locator('.flow-step')).toHaveCount(1);
  }
  // A flow from before the ids is as it was saved, and one that was typed isn't taken for a ready-made one.
  await page.evaluate(() => localStorage.setItem('tb-pdf-flows-recipes', JSON.stringify([
    { v: 1, name: 'Smaller copies', steps: [{ kind: 'watermark', options: { text: 'CONFIDENTIAL' } }], output: { pattern: '{name}-small' } },
    { v: 1, name: 'Merge into one PDF', nameId: 'mergeAll', steps: [], output: { pattern: '{name}' } },
    { v: 1, name: 'Zu einem PDF zusammenfügen', steps: [{ kind: 'rotate' }], output: { pattern: '{name}' } },
  ])));
  await open('pdf-flows', 'de');
  // Two flows would have one name: both are there, and each can be opened and deleted by its own.
  await expect(page.locator('#flow-load optgroup').last().locator('option')).toHaveText(['Smaller copies', 'Merge into one PDF', 'Zu einem PDF zusammenfügen']);
  await load('Smaller copies');
  await expect(page.locator('.flow-step input').first()).toHaveValue('CONFIDENTIAL');
  await expect(page.locator('#flow-pattern')).toHaveValue('{name}-small');
});

test('flows: results with the same name are all kept, in every language', async ({ page }) => {
  const { unzip, download } = await import('./helpers');
  for (const code of ['es', 'pt-BR', 'fr', 'de', 'hi', 'mr', 'zh-Hans', 'ko']) {
    await page.goto(`/flows/pdf-flows/?lang=${code}`, { waitUntil: 'networkidle' });
    await page.locator('#flow-load').selectOption('starter:1');
    await page.locator('.flow-step select').first().selectOption('lossless');
    await page.locator('input[accept*=pdf]').setInputFiles(['a.pdf', 'a.pdf', 'a (2).pdf'].map((name) => ({ name, mimeType: 'application/pdf', buffer: readFileSync(file('beta.pdf')) })));
    await page.locator('.tool-root .btn.primary').click();
    await expect(page.locator('ul.list li')).toHaveCount(3);
    const pattern = await page.locator('#flow-pattern').inputValue();
    const zip = await download(page, () => page.locator('.tool-root .btn.primary + button').click());
    const name = (n: string) => `${pattern.replace('{name}', n)}`;
    expect(Object.keys(unzip(zip.path)).sort()).toEqual([`${name('a')}.pdf`, `${name('a')} (2).pdf`, `${name('a (2)')}.pdf`].sort());
  }
});

test('model names match the catalog', async () => {
  const { models } = await import('../src/lib/ai-catalog.js');
  const names = (await import('../src/i18n/en/model-names')).default;
  const { ocr: _, ...own } = names;
  expect(own).toEqual(Object.fromEntries(models.filter((m) => !m.id.startsWith('ocr-')).map((m) => [m.id, m.name])));
});

test('in German, sizes use a comma and OCR starts with German', async () => {
  const { configureTools } = await import('../src/config');
  const { formatBytes, fmtMB } = await import('../src/lib/bytes');
  const { defaultOcrLanguage, ocrLanguages } = await import('../src/lib/ocr');
  expect([512, 1536, 5 * 2 ** 20].map(formatBytes)).toEqual(['512 B', '1.5 KB', '5.00 MB']);
  configureTools({ language: 'de' });
  try {
    expect(formatBytes(1536)).toBe('1,5 KB');
    expect(fmtMB(2.5 * 2 ** 20)).toBe('2,5 MB');
    expect(defaultOcrLanguage()).toBe('deu');
    expect(ocrLanguages().slice(0, 2).map((l) => l.name)).toEqual(['Deutsch', 'Arabisch']);
    expect(ocrLanguages().find((l) => l.code === 'chi_sim')!.name).toMatch(/Chinesisch/);
  } finally { configureTools({ language: 'en' }); }
});
