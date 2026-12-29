import { readFileSync } from 'fs';
import { expect, Page, test } from '@playwright/test';

async function open(page: Page) {
  await page.addInitScript(() => {
    if (!localStorage.getItem('MD_DRAFT_BUFFER')) localStorage.setItem('MD_DRAFT_BUFFER', JSON.stringify('# Title\n\n> quote\n\nEND'));
  });
  await page.goto('/');
  await expect(page.locator('.prose-preview').first()).toContainText('END', { timeout: 20_000 });
}

const preview = (page: Page) => page.getByRole('region', { name: 'Preview' }).locator('.prose-preview');
const quoteBackground = (page: Page) => preview(page).locator('blockquote').evaluate((el) => getComputedStyle(el).backgroundColor);
const font = (page: Page) => preview(page).evaluate((el) => getComputedStyle(el).fontFamily);

async function openPresets(page: Page) {
  await page.getByRole('button', { name: 'Style Settings' }).click();
  await page.getByRole('tab', { name: 'Presets' }).click();
}

test('an included preset shows an example, applies and can be undone', async ({ page }) => {
  await open(page);
  await openPresets(page);
  await page.getByRole('button', { name: /^Academic/ }).click();
  await expect(page.getByRole('img', { name: 'Example of the preset' })).toBeVisible();
  // Nothing changes before "Apply".
  expect(await font(page)).not.toContain('Georgia');
  await page.getByRole('button', { name: 'Apply "Academic"' }).click();
  await expect.poll(() => font(page)).toContain('Georgia');
  await page.locator('[data-sonner-toast]').getByRole('button', { name: 'Undo' }).click();
  await expect.poll(() => font(page)).not.toContain('Georgia');
});

test('the print friendly preset removes colored backgrounds, also from the pages', async ({ page }) => {
  await open(page);
  expect(await quoteBackground(page)).not.toBe('rgba(0, 0, 0, 0)');
  await openPresets(page);
  await page.getByRole('button', { name: /^Print friendly/ }).click();
  await page.getByRole('button', { name: 'Apply "Print friendly"' }).click();
  await expect.poll(() => quoteBackground(page)).toBe('rgba(0, 0, 0, 0)');
  await page.getByRole('button', { name: 'Done' }).click();
  await page.getByRole('button', { name: 'Page Preview' }).click();
  const quote = page.frameLocator('iframe[title="Print preview pages"]').locator('blockquote');
  await expect(quote).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)', { timeout: 40_000 });
});

test('own presets can be saved, renamed, downloaded, deleted and loaded', async ({ page }) => {
  await open(page);
  await page.getByRole('button', { name: 'Style Settings' }).click();
  await page.getByRole('slider', { name: 'Font Size' }).fill('20');
  await page.getByRole('tab', { name: 'Presets' }).click();
  await page.getByLabel('Preset name').fill('Big');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await page.getByRole('button', { name: 'Rename Big' }).click();
  await page.getByLabel('New name').fill('Bigger');
  await page.getByLabel('New name').press('Enter');
  await page.reload();
  await openPresets(page);

  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download Bigger' }).click();
  const file = await (await download).path();
  expect(JSON.parse(readFileSync(file, 'utf8')).settings.fontSize).toBe(20);

  await page.getByRole('button', { name: 'Delete Bigger' }).click();
  await expect(page.getByRole('button', { name: 'Bigger', exact: true })).toHaveCount(0);
  await page.getByLabel('Preset file').setInputFiles({ name: 'p.json', mimeType: 'application/json', buffer: readFileSync(file) });
  await expect(page.getByRole('button', { name: 'Bigger', exact: true })).toBeVisible();
  await page.getByLabel('Preset file').setInputFiles({ name: 'bad.json', mimeType: 'application/json', buffer: Buffer.from('{}') });
  await expect(page.getByText('The file is not a style preset.')).toBeVisible();
});

test('a missing font is named', async ({ page }) => {
  await open(page);
  await openPresets(page);
  const preset = { type: 'mktopdf-style-preset', version: 1, name: 'Fancy', settings: { fontFamily: 'Comic Deluxe' } };
  await page.getByLabel('Preset file').setInputFiles({ name: 'p.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(preset)) });
  await page.getByRole('button', { name: 'Apply "Fancy"' }).click();
  await expect(page.getByText(/not uploaded here: Comic Deluxe/)).toBeVisible();
});

test('the last style change can be undone', async ({ page }) => {
  await open(page);
  await page.getByRole('button', { name: 'Style Settings' }).click();
  const size = page.getByRole('slider', { name: 'Font Size' });
  const undo = page.getByRole('button', { name: 'Undo style change' });
  await expect(undo).toHaveAttribute('aria-disabled', 'true');
  for (let i = 0; i < 4; i++) await size.press('ArrowRight');
  await expect(size).toHaveValue('20');
  await undo.click();
  await expect(size).toHaveValue('16');
  await expect(undo).toHaveAttribute('aria-disabled', 'true');
});
