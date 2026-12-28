import { expect, Page, test } from '@playwright/test';

const PREVIEW = '.prose-preview';

async function open(page: Page, markdown: string) {
  await page.addInitScript((md) => {
    if (!localStorage.getItem('MD_DRAFT_BUFFER')) localStorage.setItem('MD_DRAFT_BUFFER', md);
  }, JSON.stringify(markdown));
  await page.goto('/');
  await expect(page.locator(PREVIEW).first()).toContainText('word', { timeout: 20_000 });
  await page.locator('.cm-content').click();
}

const lines = (page: Page) => page.locator('.cm-line').allTextContents();
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });

test('Ctrl+B makes the selection bold, and the button shows it', async ({ page }) => {
  await open(page, 'word');
  await page.keyboard.press('Control+a');
  await page.keyboard.press('Control+b');
  await expect.poll(() => lines(page)).toEqual(['**word**']);
  await expect(button(page, 'Bold')).toHaveAttribute('aria-pressed', 'true');
  await expect(button(page, 'Bold')).toHaveAttribute('title', 'Bold (Ctrl+B)');
  await page.keyboard.press('Control+b');
  await expect.poll(() => lines(page)).toEqual(['word']);
  await expect(button(page, 'Bold')).toHaveAttribute('aria-pressed', 'false');
});

const SHORTCUTS: [string, string][] = [
  ['Control+i', '*word*'],
  ['Control+u', '<u>word</u>'],
  ['Control+e', '`word`'],
  ['Control+k', '[word](url)'],
  ['Control+Shift+X', '~~word~~'],
  ['Control+Alt+1', '# word'],
  ['Control+Alt+4', '#### word'],
  ['Control+Shift+Digit7', '1. word'],
  ['Control+Shift+Digit8', '- word'],
  ['Control+Shift+Digit9', '- [ ] word'],
];
for (const [keys, expected] of SHORTCUTS) {
  test(`${keys} gives ${expected}`, async ({ page }) => {
    await open(page, 'word');
    await page.keyboard.press('Control+a');
    await page.keyboard.press(keys);
    await expect.poll(() => lines(page)).toEqual([expected]);
  });
}

test('one undo takes back one toolbar action', async ({ page }) => {
  await open(page, 'word');
  await page.keyboard.press('Control+a');
  await button(page, 'Bulleted list').click();
  await button(page, 'Bold').click();
  await expect.poll(() => lines(page)).toEqual(['- **word**']);
  await page.keyboard.press('Control+z');
  await expect.poll(() => lines(page)).toEqual(['- word']);
  await page.keyboard.press('Control+z');
  await expect.poll(() => lines(page)).toEqual(['word']);
});

test('focus stays on a toolbar button while the preview updates', async ({ page }) => {
  await open(page, 'word');
  const bold = button(page, 'Bold');
  await bold.focus();
  const handle = (await bold.elementHandle())!;
  // A change from another tab redraws the app without moving the focus.
  await page.evaluate(() => {
    const newValue = JSON.stringify('word changed');
    localStorage.setItem('MD_DRAFT_BUFFER', newValue);
    window.dispatchEvent(new StorageEvent('storage', { key: 'MD_DRAFT_BUFFER', newValue, storageArea: localStorage }));
  });
  await expect(page.locator(PREVIEW).first()).toContainText('word changed');
  expect(await handle.evaluate((el) => el === document.activeElement)).toBe(true);
});

test('menus work with the keyboard alone', async ({ page }) => {
  await open(page, 'word');
  const paragraph = page.getByTitle('Paragraph Style');
  await paragraph.focus();
  await page.keyboard.press('Enter');
  await expect(paragraph).toHaveAttribute('aria-expanded', 'true');
  await expect(page.getByRole('menuitem', { name: 'Paragraph' })).toBeFocused();
  await page.keyboard.press('End');
  await expect(page.getByRole('menuitem', { name: 'Heading 4' })).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(page.getByRole('menuitem', { name: 'Paragraph' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('menu')).toHaveCount(0);
  await expect(paragraph).toBeFocused();
  await expect(paragraph).toHaveAttribute('aria-expanded', 'false');

  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await expect.poll(() => lines(page)).toEqual(['# word']);
  await expect(paragraph).toHaveText('H1');
});

test('menus stay inside a narrow window', async ({ page }) => {
  await page.setViewportSize({ width: 700, height: 500 });
  await open(page, 'word');
  for (const title of ['Paragraph Style', 'Font Family', 'Font Size', 'Text Color', 'Background Color', 'Image', 'Insert Worksheet Element']) {
    await page.getByTitle(title, { exact: true }).click();
    const box = (await page.locator('body > [role="menu"], body > [role="dialog"]').boundingBox())!;
    expect(box.x, title).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width, title).toBeLessThanOrEqual(700);
    expect(box.y + box.height, title).toBeLessThanOrEqual(500);
    await page.keyboard.press('Escape');
  }
});

test('aligned text keeps its Markdown, and the button removes the alignment', async ({ page }) => {
  await open(page, '**word**');
  await button(page, 'Align center').click();
  await expect(page.locator(`${PREVIEW} div[style*="center"] strong`)).toHaveText('word');
  await expect(button(page, 'Align center')).toHaveAttribute('aria-pressed', 'true');
  await button(page, 'Align center').click();
  await expect.poll(() => lines(page)).toEqual(['**word**']);
});

test('a horizontal line does not turn the text above into a heading', async ({ page }) => {
  await open(page, 'word');
  await page.keyboard.press('End');
  await button(page, 'Horizontal line').click();
  await expect(page.locator(`${PREVIEW} hr`)).toHaveCount(1);
  await expect(page.locator(`${PREVIEW} h2`)).toHaveCount(0);
});

test('the image menu inserts an address and uploads a file', async ({ page }) => {
  await open(page, 'word');
  await page.keyboard.press('End');
  await page.getByTitle('Image', { exact: true }).click();
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('menuitem', { name: 'Upload image' }).click();
  await (await chooser).setFiles({
    name: 'dot.png',
    mimeType: 'image/png',
    buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64'),
  });
  await expect(page.locator('.cm-content')).toContainText('![dot](mkimg:');

  await page.getByTitle('Image', { exact: true }).click();
  await page.getByRole('menuitem', { name: 'Manage images' }).click();
  await expect(page.getByRole('heading', { name: 'Images', exact: true })).toBeVisible();
});

test('the shortcuts window lists the keys', async ({ page }) => {
  await open(page, 'word');
  await page.getByTitle('Keyboard shortcuts').click();
  const dialog = page.getByRole('dialog', { name: 'Keyboard shortcuts' });
  await expect(dialog).toContainText('Heading 1Ctrl+Alt+1');
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
});
