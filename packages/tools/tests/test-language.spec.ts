// The tools whose text is all in message files (#64), in the test language: every screen a person
// can get to has no plain English left, nothing is cut off on a phone, and the tool still works.
import { readFileSync } from 'node:fs';
import type { Page } from '@playwright/test';
import { PDFDocument, PDFName } from 'pdf-lib';
import { allowConsole, expect, FIXTURES, openInTestLanguage, plainEnglish, test } from './helpers';

const file = (name: string) => FIXTURES + name;
const broken = { name: 'broken.pdf', mimeType: 'application/pdf', buffer: Buffer.from('not a PDF') };
const add = (page: Page, files: string | string[] | typeof broken) => page.locator('input[type=file]').first().setInputFiles(files);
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

test('json-formatter', async ({ page }) => {
  await openInTestLanguage(page, 'json-formatter');
  await clean(page);
  for (const bad of ['{"a":1,}', "{'a':1}", '["a', '[1 2]', '{"a" 1}', '[1]x', '[01]', '["\\x"]', '["\\u12"]', '[tru]', '["a\nb"]']) {
    await page.locator('textarea').first().fill(bad);
    await expect(page.locator('.error')).toBeVisible();
    await clean(page);
  }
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
