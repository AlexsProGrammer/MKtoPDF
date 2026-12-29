import { expect, Page, test } from '@playwright/test';

const PAGES = 'iframe[title="Print preview pages"]';
const DOCUMENT = Array.from({ length: 6 }, (_, i) => `# Part ${i + 1}\n\ntext`).join('\n\n<div class="page-break"></div>\n\n') + '\n\nEND';

async function open(page: Page, markdown = DOCUMENT) {
  await page.addInitScript((md) => localStorage.setItem('MD_DRAFT_BUFFER', md), JSON.stringify(markdown));
  await page.goto('/');
  await expect(page.locator('.prose-preview').first()).toContainText('END', { timeout: 20_000 });
}

async function openPreview(page: Page) {
  await page.getByRole('button', { name: 'Page Preview' }).click();
  await expect(page.getByRole('textbox', { name: 'Page number' })).toBeVisible({ timeout: 40_000 });
  await expect(page.getByText('Ready to Print')).toBeVisible();
}

const scrollTop = (page: Page) => page.getByRole('group', { name: 'Pages', exact: true }).evaluate((el) => el.scrollTop);

test('pages can be reached by number, keys, buttons and thumbnails', async ({ page }) => {
  await open(page);
  await openPreview(page);
  const number = page.getByRole('textbox', { name: 'Page number' });
  await expect(page.getByText('of 6')).toBeVisible();
  await number.fill('4');
  await number.press('Enter');
  await expect(number).toHaveValue('4');
  const fourth = await scrollTop(page);
  expect(fourth).toBeGreaterThan(1000);
  await page.keyboard.press('PageDown');
  await expect(number).toHaveValue('5');
  await page.keyboard.press('PageUp');
  await expect(number).toHaveValue('4');
  await page.getByRole('button', { name: 'Next page' }).click();
  await expect(number).toHaveValue('5');
  // The last page cannot be scrolled to the top, and is still named.
  await number.fill('99');
  await number.press('Enter');
  await expect(number).toHaveValue('6');
  await page.getByRole('button', { name: 'Go to page 2' }).click();
  await expect(number).toHaveValue('2');
  await expect(page.getByRole('button', { name: 'Go to page 2' })).toHaveAttribute('aria-current', 'page');
  await page.getByRole('group', { name: 'Pages', exact: true }).hover();
  await page.mouse.wheel(0, 20_000);
  await expect(number).toHaveValue('6');
});

test('zooming does not make the pages again', async ({ page }) => {
  await open(page);
  await openPreview(page);
  const marker = () => page.evaluate((selector) => (document.querySelector<HTMLIFrameElement>(selector)!.contentWindow as any).marker, PAGES);
  await page.evaluate((selector) => ((document.querySelector<HTMLIFrameElement>(selector)!.contentWindow as any).marker = 1), PAGES);
  const zoom = page.getByRole('combobox', { name: 'Zoom' });
  const level = page.getByTestId('zoom-level');
  const width = async () => (await page.locator(PAGES).boundingBox())!.width;

  await zoom.selectOption('100');
  const full = await width();
  await zoom.selectOption('200');
  expect(await width()).toBeCloseTo(full * 2, 0);
  await page.getByRole('button', { name: 'Zoom out' }).click();
  await expect(level).toHaveText('150 %');
  await zoom.selectOption('page');
  const box = (await page.getByRole('group', { name: 'Pages', exact: true }).boundingBox())!;
  const pageHeight = await page.frameLocator(PAGES).locator('.pagedjs_page').first().boundingBox();
  expect(pageHeight!.height).toBeLessThanOrEqual(box.height);
  await zoom.selectOption('width');
  expect(await width()).toBeGreaterThan(box.width - 30);

  await zoom.selectOption('100');
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.keyboard.down('Control');
  await page.mouse.wheel(0, -200);
  await page.keyboard.up('Control');
  await expect(level).toHaveText('128 %');
  expect(await marker()).toBe(1);
});

test('the status bar counts the document or the selection', async ({ page }) => {
  await open(page, 'one two three\n\n```js\nnot counted\n```\n\n[four](https://example.com/not/counted) END');
  const status = page.getByRole('group', { name: 'Editor status' });
  await expect(status).toContainText('5 words');
  await expect(status).toContainText('1 min read');
  await expect(status).toContainText('Ln 1, Col 1');
  await page.getByRole('textbox', { name: 'Markdown editor' }).click();
  await page.keyboard.press('Control+Home');
  for (let i = 0; i < 7; i++) await page.keyboard.press('Shift+ArrowRight');
  await expect(status).toContainText('Selected: 2 words · 7 characters');
  await expect(status).toContainText('Ln 1, Col 8');
});
