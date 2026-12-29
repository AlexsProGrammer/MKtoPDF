import { readFileSync } from 'fs';
import { expect, Page, test } from '@playwright/test';

// 1x1 PNG. Browsers ignore bytes after the end marker, so it can be padded to any size.
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhWpVHQAAAABJRU5ErkJggg==', 'base64');
const png = (name: string, size = PNG.length) =>
  ({ name, mimeType: 'image/png', buffer: Buffer.concat([PNG, Buffer.alloc(size - PNG.length)]) });
const FONT = readFileSync('node_modules/katex/dist/fonts/KaTeX_Main-Regular.ttf');

const preview = (page: Page) => page.locator('.prose-preview').first();
const editor = (page: Page) => page.locator('.cm-content');
const saved = (page: Page) => page.getByText('Saved', { exact: true });

async function start(page: Page) {
  await page.goto('/');
  await expect(preview(page)).toContainText('Welcome', { timeout: 20_000 });
}
async function seed(page: Page, entries: Record<string, string>) {
  // Only once per tab, so that a reload sees what the app stored.
  await page.addInitScript((entries) => {
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    for (const [key, value] of Object.entries(entries)) localStorage.setItem(key, value);
  }, entries);
}
const openImages = async (page: Page) => {
  await page.getByTitle('Image', { exact: true }).click();
  await page.getByRole('menuitem', { name: 'Manage images' }).click();
};
const upload = (page: Page, files: ReturnType<typeof png>[]) =>
  page.locator('.fixed input[type=file][multiple]').setInputFiles(files);
const thumbnail = (page: Page, name: string) => page.locator(`img[alt="${name}"]`);
const loaded = (page: Page, name: string) =>
  expect.poll(() => thumbnail(page, name).evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
const fontStatus = (page: Page, family: string) =>
  page.evaluate(async (family) => {
    const faces = [...document.fonts].filter((f) => f.family.replace(/"/g, '') === family);
    await Promise.all(faces.map((f) => f.load()));
    return faces.map((f) => f.status);
  }, family);

const fillLocalStorage = (page: Page) => page.evaluate(() => {
  for (let size = 1 << 20, i = 0; size >= 1; ) {
    try { localStorage.setItem(`filler${i++}`, 'x'.repeat(size)); } catch { size >>= 1; }
  }
});
const typeAtEnd = async (page: Page, text: string) => {
  await editor(page).click();
  await page.keyboard.press('Control+End');
  await page.keyboard.insertText(text);
};

test('with a full browser storage the database still keeps the document', async ({ page }) => {
  await start(page);
  await fillLocalStorage(page);
  await typeAtEnd(page, '\n\nKEPT ' + 'y'.repeat(500));
  await expect(saved(page)).toBeVisible();
  await page.waitForTimeout(1000);
  await page.reload();
  await expect(preview(page)).toContainText('KEPT', { timeout: 20_000 });
});

test('a document that cannot be stored is reported and can be downloaded', async ({ page }) => {
  await start(page);
  await fillLocalStorage(page);
  await page.evaluate(() => {
    IDBObjectStore.prototype.put = () => { throw new DOMException('full', 'QuotaExceededError'); };
  });
  await typeAtEnd(page, '\n\nUNSAVED ' + 'y'.repeat(500));

  await expect(page.getByRole('alert').filter({ hasText: 'Not saved' })).toBeVisible();
  await expect(saved(page)).toBeHidden();
  await expect(page.getByText('Your browser storage is full.')).toBeVisible();
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Download .md' }).click(),
  ]);
  expect(download.suggestedFilename()).toBe('Untitled Document.md');
  expect(readFileSync((await download.path())!, 'utf8')).toContain('UNSAVED');
});

test('two large images survive a reload', async ({ page }) => {
  await start(page);
  await openImages(page);
  await upload(page, [png('one.png', 2_200_000), png('two.png', 2_200_000)]);
  await expect(page.getByText('Uploaded 2 images')).toBeVisible();
  await page.reload();
  await openImages(page);
  await loaded(page, 'one.png');
  await loaded(page, 'two.png');
});

test('a large font survives a reload and reaches preview and export', async ({ page }) => {
  await start(page);
  await page.getByTitle('Style Settings').click();
  const font = Buffer.concat([FONT, Buffer.alloc(5 * 1024 * 1024 - FONT.length)]);
  await page.locator('input[accept=".ttf,.otf,.woff,.woff2"]').last().setInputFiles({ name: 'Big Font.ttf', mimeType: 'font/ttf', buffer: font });
  await expect(page.getByTitle('Remove Big Font')).toBeVisible();
  await page.locator('select').filter({ hasText: 'Georgia' }).first().selectOption('Big Font');
  await page.reload();
  await expect(preview(page)).toContainText('Welcome', { timeout: 20_000 });
  await expect.poll(() => fontStatus(page, 'Big Font')).toContain('loaded');
  expect(await page.evaluate(() => localStorage.getItem('MD_STYLE_SETTINGS')!.length)).toBeLessThan(10_000);

  const failed: string[] = [];
  page.on('console', (m) => { if (/decode|OTS|Failed to load resource/i.test(m.text())) failed.push(m.text()); });
  await page.getByTitle('Page Preview').click();
  await expect(page.frameLocator('iframe[title="Print preview pages"]').locator('.pagedjs_page').first()).toBeAttached({ timeout: 40_000 });
  await expect(page.getByText('Ready to Print')).toBeVisible({ timeout: 40_000 });
  await page.reload();
  await expect.poll(() => fontStatus(page, 'Big Font')).toContain('loaded');
  await page.getByRole('button', { name: 'Export', exact: true }).click();
  await expect(page.getByText(/Print dialog opened|Please check the PDF/)).toBeVisible({ timeout: 40_000 });
  const frameFont = await page.evaluate(async () => {
    const faces = [...document.querySelector<HTMLIFrameElement>('iframe[data-print-frame]')!.contentDocument!.fonts].filter((f) => f.family.replace(/"/g, '') === 'Big Font');
    await Promise.all(faces.map((f) => f.load().catch(() => {})));
    return faces.map((f) => f.status);
  });
  expect(frameFont).toContain('loaded');
  expect(failed).toEqual([]);
});

test('data from version 0.7 is moved and still works', async ({ page }) => {
  await seed(page, {
    MD_DRAFT_BUFFER: JSON.stringify('# Welcome\n\n![old](mkimg://old-1)'),
    MD_SESSION_IMAGES: JSON.stringify([{ id: 'old-1', name: 'old.png', mimeType: 'image/png', size: PNG.length, createdAt: 1, dataUrl: `data:image/png;base64,${PNG.toString('base64')}` }]),
    MD_STYLE_SETTINGS: JSON.stringify({ fontFamily: 'Old Font', customFonts: [{ name: 'Old Font', dataUrl: `data:font/ttf;base64,${FONT.toString('base64')}` }] }),
  });
  await start(page);
  for (const round of [1, 2]) {
    await expect(preview(page).locator('img')).toHaveAttribute('src', /^blob:/);
    await expect.poll(() => fontStatus(page, 'Old Font'), { message: `round ${round}` }).toContain('loaded');
    expect(await page.evaluate(() => localStorage.getItem('MD_SESSION_IMAGES'))).toBeNull();
    expect(await page.evaluate(() => localStorage.getItem('MD_STYLE_SETTINGS'))).not.toContain('data:');
    await page.reload();
  }
});

test('two tabs see each other\'s images', async ({ page, context }) => {
  const other = await context.newPage();
  await start(page);
  await start(other);
  await openImages(page);
  await openImages(other);
  await upload(page, [png('first.png')]);
  await upload(other, [png('second.png')]);
  for (const tab of [page, other]) {
    await loaded(tab, 'first.png');
    await loaded(tab, 'second.png');
  }
  await page.locator('div').filter({ has: thumbnail(page, 'first.png') }).last().getByTitle('Delete image').click();
  // The upload also put the image into the document.
  await page.getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(thumbnail(other, 'first.png')).toHaveCount(0);
});

for (const [name, value] of [
  ['unreadable', '{"fontSize":'],
  ['null', 'null'],
  ['wrong types', JSON.stringify({ fontSize: 'huge', customFonts: 5, calloutColors: null, headerLeft: {} })],
]) {
  test(`the app starts with ${name} style settings`, async ({ page }) => {
    await seed(page, { MD_STYLE_SETTINGS: value, MD_DOC_TITLE: '{"not":"text"}', MD_DRAFT_BUFFER: '12' });
    await start(page);
    await expect(page.getByTitle('Click to rename')).toHaveText('Untitled Document');
    await expect(saved(page)).toBeVisible();
  });
}

test('the app works without IndexedDB and says that images are not kept', async ({ page }) => {
  await page.addInitScript(() => { indexedDB.open = () => { throw new Error('blocked'); }; });
  await start(page);
  await openImages(page);
  await upload(page, [png('memory.png')]);
  await loaded(page, 'memory.png');
  await expect(page.getByText('will be lost when you close this tab').first()).toBeVisible();
});
