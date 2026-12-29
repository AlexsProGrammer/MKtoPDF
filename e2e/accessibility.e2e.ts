import AxeBuilder from '@axe-core/playwright';
import { expect, Page, test } from '@playwright/test';

const DOCUMENT = '# Title\n\nSome text with a [link](https://example.com).\n\nEND';

async function open(page: Page) {
  // Without this, windows are checked while they fade in.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.addInitScript((md) => localStorage.setItem('MD_DRAFT_BUFFER', md), JSON.stringify(DOCUMENT));
  await page.goto('/');
  await expect(page.locator('.prose-preview').first()).toContainText('END', { timeout: 20_000 });
}

async function expectNoSeriousProblems(page: Page) {
  const { violations } = await new AxeBuilder({ page }).exclude('iframe').analyze();
  const serious = violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
  expect(serious.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(' | ')}`)).toEqual([]);
}

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });

interface Window {
  name: string;
  /** Opens the window and returns the button that focus has to return to. */
  open: (page: Page) => Promise<string>;
}

const WINDOWS: Window[] = [
  { name: 'Style Settings', open: async (page) => { await button(page, 'Style Settings').click(); return 'Style Settings'; } },
  { name: 'Page Preview', open: async (page) => { await button(page, 'Page Preview').click(); return 'Page Preview'; } },
  { name: 'Keyboard shortcuts', open: async (page) => { await button(page, 'Keyboard shortcuts').click(); return 'Keyboard shortcuts'; } },
  { name: 'Print settings', open: async (page) => { await button(page, 'Print help').click(); return 'Print help'; } },
  {
    name: 'Images',
    open: async (page) => {
      await button(page, 'Image').click();
      await page.getByRole('menuitem', { name: 'Manage images' }).click();
      return 'Image';
    },
  },
];

const focusIn = (page: Page, name: string) => page.getByRole('dialog', { name }).evaluate((el) => el.contains(document.activeElement));

test('the main page has no serious problems', async ({ page }) => {
  await open(page);
  await expectNoSeriousProblems(page);
  await button(page, 'Documents').click();
  await expectNoSeriousProblems(page);
});

test('the main page on a phone has no serious problems', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await open(page);
  await expectNoSeriousProblems(page);
  await button(page, 'More').click();
  await expectNoSeriousProblems(page);
});

for (const window of WINDOWS) {
  test(`${window.name}: takes, keeps and returns focus, closes with Esc, no serious problems`, async ({ page }) => {
    await open(page);
    const opener = await window.open(page);
    const dialog = page.getByRole('dialog', { name: window.name });
    await expect(dialog).toBeVisible();
    await expect.poll(() => focusIn(page, window.name)).toBe(true);
    if (window.name === 'Page Preview') await expect(page.getByText('Ready to Print')).toBeVisible({ timeout: 40_000 });
    await expectNoSeriousProblems(page);
    for (let i = 0; i < 20; i++) {
      await page.keyboard.press(i % 7 === 6 ? 'Shift+Tab' : 'Tab');
      expect(await focusIn(page, window.name)).toBe(true);
    }
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await expect(button(page, opener)).toBeFocused();
  });
}

test('every settings tab has no serious problems, and arrows move between tabs', async ({ page }) => {
  await open(page);
  await button(page, 'Style Settings').click();
  const tabs = page.getByRole('dialog').getByRole('tab');
  await expect(tabs).toHaveCount(9);
  await tabs.first().focus();
  for (let i = 0; i < 9; i++) {
    await expect(tabs.nth(i)).toBeFocused();
    await expect(tabs.nth(i)).toHaveAttribute('aria-selected', 'true');
    await expectNoSeriousProblems(page);
    await page.keyboard.press('ArrowRight');
  }
  await expect(tabs.first()).toBeFocused();
});

test('Esc closes only the reset window above Style Settings', async ({ page }) => {
  await open(page);
  await button(page, 'Style Settings').click();
  await button(page, 'Reset').click();
  const reset = page.getByRole('dialog', { name: 'Reset Settings' });
  await expect(reset).toBeVisible();
  await expectNoSeriousProblems(page);
  await page.keyboard.press('Escape');
  await expect(reset).toBeHidden();
  await expect(page.getByRole('dialog', { name: 'Style Settings' })).toBeVisible();
  await expect(button(page, 'Reset')).toBeFocused();
});

test('Ctrl+P exports from Page Preview, and from no other window', async ({ page }) => {
  await open(page);
  await button(page, 'Keyboard shortcuts').click();
  await page.keyboard.press('Control+p');
  await expect(page.locator('iframe[data-print-frame]')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await button(page, 'Page Preview').click();
  await expect(page.getByText('Ready to Print')).toBeVisible({ timeout: 40_000 });
  await page.keyboard.press('Control+p');
  await expect(page.getByText('Print dialog opened')).toBeVisible({ timeout: 40_000 });
});

test('uploading in the image window keeps the focus there', async ({ page }) => {
  await open(page);
  await button(page, 'Image').click();
  await page.getByRole('menuitem', { name: 'Manage images' }).click();
  const dialog = page.getByRole('dialog', { name: 'Images' });
  const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhWmjgQAAAABJRU5ErkJggg==';
  await page.locator('.fixed input[type=file][multiple]').setInputFiles({ name: 'dot.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') });
  await expect(dialog.getByRole('button', { name: 'Delete image' })).toBeVisible();
  await expectNoSeriousProblems(page);
  await expect(page.getByRole('textbox', { name: 'Markdown editor' })).not.toBeFocused();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
});

test('a window stays open when a press starts inside and ends on the background', async ({ page }) => {
  await open(page);
  await button(page, 'Keyboard shortcuts').click();
  const dialog = page.getByRole('dialog', { name: 'Keyboard shortcuts' });
  const title = (await dialog.getByRole('heading').boundingBox())!;
  await page.mouse.move(title.x + 5, title.y + 5);
  await page.mouse.down();
  await page.mouse.move(5, 5);
  await page.mouse.up();
  await expect(dialog).toBeVisible();
  await page.mouse.click(5, 5);
  await expect(dialog).toBeHidden();
});

test('a document can be written, styled and exported with the keyboard alone', async ({ page }) => {
  await open(page);
  const editor = page.getByRole('textbox', { name: 'Markdown editor' });
  const tabTo = async (target: ReturnType<typeof button>, key = 'Tab') => {
    for (let i = 0; i < 80; i++) {
      if (await target.evaluate((el) => el === document.activeElement)) return;
      await page.keyboard.press(key);
    }
    await expect(target).toBeFocused();
  };
  await tabTo(editor);
  await page.keyboard.press('Control+End');
  await page.keyboard.type(' typed');
  // Esc, then Tab, leaves the editor.
  await page.keyboard.press('Escape');
  await page.keyboard.press('Tab');
  await expect(editor).not.toBeFocused();
  await tabTo(button(page, 'Style Settings'), 'Shift+Tab');
  await page.keyboard.press('Enter');
  await tabTo(page.getByRole('tab', { name: 'Typography' }), 'Shift+Tab');
  await tabTo(page.getByRole('slider', { name: 'Font Size' }));
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Escape');
  await tabTo(button(page, 'Export'));
  await page.keyboard.press('Enter');
  await expect(page.getByText('Print dialog opened')).toBeVisible({ timeout: 40_000 });
});
