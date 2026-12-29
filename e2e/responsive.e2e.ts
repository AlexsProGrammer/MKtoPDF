import { expect, Page, test } from '@playwright/test';

const WIDTHS = [375, 768, 1024, 1400];
const ACTIONS = ['Documents', 'Page break lines', 'Page Preview', 'Style Settings', 'Open file', 'Save file', 'Appearance', 'Keyboard shortcuts', 'Print help'];
const PREVIEW = 'iframe[title="Print preview pages"]';
const DOCUMENT = `# Title\n\n${'A paragraph with enough words to fill a line or two of the page. '.repeat(8)}\n\n`.repeat(12) + 'END';

async function open(page: Page, width: number, markdown = DOCUMENT) {
  await page.setViewportSize({ width, height: 800 });
  await page.addInitScript((md) => {
    if (!localStorage.getItem('MD_DRAFT_BUFFER')) localStorage.setItem('MD_DRAFT_BUFFER', md);
  }, JSON.stringify(markdown));
  await page.goto('/');
  await expect(page.locator('.prose-preview').first()).toContainText('END', { timeout: 20_000 });
}

/** Elements that reach past the window and cannot be scrolled to. */
const tooWide = (page: Page) => page.evaluate(() => {
  const width = document.documentElement.clientWidth;
  const scrolls = (el: Element | null): boolean => !!el && el !== document.body
    && (['auto', 'scroll', 'hidden'].includes(getComputedStyle(el).overflowX) && el.getBoundingClientRect().right <= width + 1 || scrolls(el.parentElement));
  return Array.from(document.querySelectorAll('header *, main *'))
    .filter((el) => el.getClientRects().length && el.getBoundingClientRect().right > width + 1 && !scrolls(el.parentElement))
    .map((el) => el.outerHTML.slice(0, 80));
});

for (const width of WIDTHS) {
  test(`every action can be reached at ${width}px`, async ({ page }) => {
    await open(page, width);
    const more = page.getByRole('button', { name: 'More', exact: true });
    for (const name of ACTIONS) {
      const button = page.getByRole('banner').getByRole('button', { name, exact: true });
      if (await button.count()) {
        await expect(button).toBeInViewport({ ratio: 1 });
      } else {
        await more.click();
        await expect(page.getByRole('menu').getByRole('menuitem', { name }).or(page.getByRole('menu').getByRole('menuitemcheckbox', { name }))).toBeVisible();
        await page.keyboard.press('Escape');
      }
    }
    await expect(page.getByRole('button', { name: 'Export', exact: true })).toBeInViewport({ ratio: 1 });
    await expect(page.getByRole('tablist', { name: 'View' })).toBeInViewport({ ratio: 1 });
    expect(await tooWide(page)).toEqual([]);
    // The title is not squeezed to a few letters.
    expect((await page.getByTitle('Click to rename').boundingBox())!.width).toBeGreaterThan(90);
  });

  test(`Export works at ${width}px`, async ({ page }) => {
    await open(page, width);
    await page.getByRole('button', { name: 'Export', exact: true }).click();
    await expect(page.getByText('Print dialog opened')).toBeVisible({ timeout: 40_000 });
  });
}

test('a narrow window shows one pane and keeps the saved split view', async ({ page }) => {
  await open(page, 375);
  const editor = page.getByRole('textbox', { name: 'Markdown editor' });
  const preview = page.getByRole('region', { name: 'Preview' });
  await expect(editor).toBeVisible();
  await expect(preview).toBeHidden();
  await page.getByRole('tab', { name: 'Preview' }).click();
  await expect(preview).toBeVisible();
  await expect(editor).toBeHidden();
  await page.getByRole('tab', { name: 'Edit' }).click();
  await page.setViewportSize({ width: 800, height: 800 });
  await expect(editor).toBeVisible();
  await expect(preview).toBeVisible();
  await expect(page.getByRole('tab', { name: 'split' })).toHaveAttribute('aria-selected', 'true');
});

test('word wrap is on by default on a phone, and a choice is kept', async ({ page }) => {
  await open(page, 375);
  const wrap = page.getByRole('button', { name: 'Word wrap' });
  await expect(wrap).toHaveAttribute('aria-pressed', 'true');
  await wrap.click();
  await page.reload();
  await expect(wrap).toHaveAttribute('aria-pressed', 'false');
});

test('the toolbar is one row that scrolls on a phone', async ({ page }) => {
  await open(page, 375);
  const toolbar = page.getByRole('group', { name: 'Formatting' });
  expect((await toolbar.boundingBox())!.height).toBeLessThan(60);
  expect(await toolbar.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(true);
});

test('the document list covers the page on a phone and closes after choosing', async ({ page }) => {
  await open(page, 375);
  await page.getByRole('button', { name: 'More', exact: true }).click();
  await page.getByRole('menuitemcheckbox', { name: 'Documents' }).click();
  const list = page.getByRole('dialog', { name: 'Documents' });
  await list.getByRole('button', { name: 'New document' }).click();
  await expect(list).toBeHidden();
});

async function pageCount(page: Page) {
  await expect(page.getByText('Ready to Print')).toBeVisible({ timeout: 40_000 });
  return page.frameLocator(PREVIEW).locator('.pagedjs_page').count();
}

test('Page Preview shows the whole page width on a phone, with the same pages', async ({ page }) => {
  await open(page, 1400);
  await page.getByRole('button', { name: 'Page Preview' }).click();
  const wide = await pageCount(page);

  await page.setViewportSize({ width: 375, height: 700 });
  const frame = page.locator(PREVIEW);
  await expect.poll(async () => (await frame.boundingBox())!.width).toBeLessThanOrEqual(375);
  expect((await frame.boundingBox())!.x).toBeGreaterThanOrEqual(0);
  const dialog = (await page.getByRole('dialog', { name: 'Page Preview' }).boundingBox())!;
  expect(dialog.width).toBe(375);

  await page.getByRole('button', { name: 'Close', exact: true }).click();
  await page.getByRole('button', { name: 'More', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Page Preview' }).click();
  expect(await pageCount(page)).toBe(wide);
});

for (const width of [375, 1400]) {
  test(`the settings tabs do not overlap at ${width}px`, async ({ page }) => {
    await open(page, width);
    const direct = page.getByRole('banner').getByRole('button', { name: 'Style Settings' });
    if (await direct.count()) await direct.click();
    else {
      await page.getByRole('button', { name: 'More' }).click();
      await page.getByRole('menuitem', { name: 'Style Settings' }).click();
    }
    const squeezed = await page.getByRole('tab').evaluateAll((tabs) => tabs.filter((tab) => tab.scrollWidth > tab.clientWidth + 1).map((tab) => tab.textContent));
    expect(squeezed).toEqual([]);
  });
}

test.describe('touch', () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 375, height: 800 } });

  test('buttons and fields are large enough', async ({ page }) => {
    await open(page, 375);
    const small = () => page.locator('button:visible, select:visible').evaluateAll((all) => all
      .map((el) => ({ name: el.getAttribute('aria-label') || el.textContent, box: el.getBoundingClientRect() }))
      .filter(({ box }) => box.width < 43.5 || box.height < 43.5)
      .map(({ name, box }) => `${name} ${box.width}x${box.height}`));
    expect(await small()).toEqual([]);
  });
});

test('buttons are at least 32px high with a mouse', async ({ page }) => {
  await open(page, 1400);
  const small = await page.locator('header button:visible, [aria-label="Formatting"] button:visible').evaluateAll((all) => all
    .filter((el) => el.getBoundingClientRect().height < 31.5)
    .map((el) => el.getAttribute('aria-label') || el.textContent));
  expect(small).toEqual([]);
});

for (const width of [768, 1024]) {
  test.describe(`touch at ${width}px`, () => {
    test.use({ hasTouch: true, isMobile: true });

    test('the title stays readable and nothing is too wide', async ({ page }) => {
      await open(page, width);
      expect((await page.getByTitle('Click to rename').boundingBox())!.width).toBeGreaterThan(90);
      expect(await tooWide(page)).toEqual([]);
    });
  });
}
