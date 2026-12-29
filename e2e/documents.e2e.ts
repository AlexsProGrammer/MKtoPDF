import { readFileSync } from 'fs';
import { expect, Page, test } from '@playwright/test';

const PNG_BASE64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhWpVHQAAAABJRU5ErkJggg==';

const preview = (page: Page) => page.locator('.prose-preview').first();
const editor = (page: Page) => page.locator('.cm-content');
const lines = (page: Page) => page.locator('.cm-line').allTextContents();
const panel = (page: Page) => page.getByRole('complementary', { name: 'Documents' });
const title = (page: Page) => page.getByTitle('Click to rename');
const entry = (page: Page, name: string) => panel(page).locator('li').filter({ hasText: name });
const markdownFile = (name: string, content: string | Buffer) => ({ name, mimeType: 'text/markdown', buffer: Buffer.from(content) });

async function start(page: Page, draft?: string) {
  if (draft !== undefined) {
    await page.addInitScript((value) => {
      if (!localStorage.getItem('MD_DRAFT_BUFFER')) localStorage.setItem('MD_DRAFT_BUFFER', value);
    }, JSON.stringify(draft));
  }
  await page.goto('/');
  await expect(editor(page)).toBeVisible({ timeout: 20_000 });
}
async function write(page: Page, text: string) {
  await editor(page).click();
  await page.keyboard.press('Control+End');
  await page.keyboard.type(text);
}
async function rename(page: Page, name: string) {
  await title(page).click();
  await page.getByLabel('Document title').fill(name);
  await page.keyboard.press('Enter');
  await expect(title(page)).toHaveText(name);
}
const openPanel = (page: Page) => page.getByTitle('Documents', { exact: true }).click();
const openFiles = (page: Page, files: ReturnType<typeof markdownFile>[]) => page.getByLabel('Markdown files').setInputFiles(files);
async function menu(page: Page, document: string, item: string) {
  await panel(page).getByRole('button', { name: `Actions for ${document}` }).click();
  await page.getByRole('menuitem', { name: item, exact: true }).click();
}
async function savedFile(page: Page, action: () => Promise<unknown>) {
  const [download] = await Promise.all([page.waitForEvent('download'), action()]);
  return { name: download.suggestedFilename(), text: readFileSync((await download.path())!, 'utf8') };
}
const save = (page: Page) => savedFile(page, () => page.keyboard.press('Control+s'));

/** A paste or drop as the browser sends it. */
async function transfer(page: Page, type: 'paste' | 'drop', files: { name: string; type: string; base64: string }[], text?: string, target = '.cm-content') {
  await page.locator(target).first().evaluate((element, { type, files, text }) => {
    const data = new DataTransfer();
    for (const file of files) {
      const bytes = Uint8Array.from(atob(file.base64), (c) => c.charCodeAt(0));
      data.items.add(new File([bytes], file.name, { type: file.type }));
    }
    if (text !== undefined) data.setData('text/plain', text);
    const box = element.getBoundingClientRect();
    const event = type === 'paste'
      ? new ClipboardEvent('paste', { bubbles: true, cancelable: true })
      : new DragEvent('drop', { dataTransfer: data, bubbles: true, cancelable: true, clientX: box.left + 5, clientY: box.top + 5 });
    // Firefox leaves the files out of a clipboard event that a script creates.
    if (type === 'paste') Object.defineProperty(event, 'clipboardData', { value: data });
    element.dispatchEvent(event);
  }, { type, files, text });
}
const picture = (name: string) => ({ name, type: 'image/png', base64: PNG_BASE64 });
const shownImages = (page: Page) => preview(page).locator('img');

test('the existing draft becomes the first document', async ({ page }) => {
  await start(page, '# Old notes');
  await openPanel(page);
  await expect(panel(page).locator('li')).toHaveCount(1);
  await expect(editor(page)).toContainText('# Old notes');
});

test('two documents stay apart, also for undo and after a reload', async ({ page }) => {
  await start(page, 'first');
  await rename(page, 'One');
  await openPanel(page);
  await panel(page).getByRole('button', { name: 'New document' }).click();
  await expect(title(page)).toHaveText('Untitled Document');
  await rename(page, 'Two');
  await write(page, 'second');

  await entry(page, 'One').locator('button').first().click();
  await expect.poll(() => lines(page)).toEqual(['first']);
  await editor(page).click();
  await page.keyboard.press('Control+z');
  await expect.poll(() => lines(page)).toEqual(['first']);
  await expect(preview(page)).toContainText('first');

  await page.reload();
  await expect(title(page)).toHaveText('One');
  await expect.poll(() => lines(page)).toEqual(['first']);
  await entry(page, 'Two').locator('button').first().click();
  await expect.poll(() => lines(page)).toEqual(['second']);
});

test('text typed just before a reload is kept', async ({ page }) => {
  await start(page, 'a');
  await write(page, 'bc');
  await page.reload();
  await expect.poll(() => lines(page)).toEqual(['abc']);
});

test('the title field accepts, cancels and never stays empty', async ({ page }) => {
  await start(page);
  await rename(page, 'Kept');
  await title(page).click();
  await page.getByLabel('Document title').fill('Discarded');
  await page.keyboard.press('Escape');
  await expect(title(page)).toHaveText('Kept');
  await title(page).click();
  await page.getByLabel('Document title').fill('');
  await page.keyboard.press('Enter');
  await expect(title(page)).toHaveText('Untitled Document');
});

test('the list is searched, and documents are renamed and duplicated there', async ({ page }) => {
  await start(page, 'apple');
  await openPanel(page);
  await menu(page, 'Untitled Document', 'Rename');
  await page.getByLabel('New title').fill('Fruit');
  await page.keyboard.press('Enter');
  await expect(title(page)).toHaveText('Fruit');
  await menu(page, 'Fruit', 'Duplicate');
  await expect(title(page)).toHaveText('Fruit (copy)');
  await panel(page).getByRole('button', { name: 'Open example' }).click();
  await expect(preview(page)).toContainText('Welcome');
  await page.getByLabel('Search documents').fill('apple');
  await expect(panel(page).locator('li')).toHaveCount(2);
});

test('an opened file is changed and saved again', async ({ page }) => {
  await start(page);
  await openFiles(page, [markdownFile('Week: 3.md', '\uFEFF# Plan\r\nline\r\n')]);
  await expect(title(page)).toHaveText('Week: 3');
  await write(page, 'added');
  const file = await save(page);
  expect(file).toEqual({ name: 'Week_ 3.md', text: '# Plan\nline\nadded' });
});

test('several files at once, with the title from the front matter', async ({ page }) => {
  await start(page);
  await openPanel(page);
  await openFiles(page, [markdownFile('a.md', '---\ntitle: Report\n---\nA'), markdownFile('b.txt', 'B'), markdownFile('c.pdf', 'C'), markdownFile('d.md', Buffer.from([0, 1, 2]))]);
  await expect(page.getByText('2 files opened')).toBeVisible();
  await expect(page.getByText('"c.pdf" is not a Markdown or text file.')).toBeVisible();
  await expect(page.getByText('"d.md" is not a text file in UTF-8.')).toBeVisible();
  await expect(panel(page).locator('li')).toHaveCount(3);
  await expect(entry(page, 'Report')).toHaveCount(1);
});

test('a file dropped anywhere is opened', async ({ page }) => {
  await start(page, 'x');
  for (const target of ['header', '.cm-content']) {
    await transfer(page, 'drop', [{ name: `${target.replace('.', '')}.md`, type: 'text/markdown', base64: btoa('dropped') }], undefined, target);
    await expect(title(page)).toHaveText(target.replace('.', ''));
    await expect.poll(() => lines(page)).toEqual(['dropped']);
  }
});

for (const type of ['paste', 'drop'] as const) {
  test(`an image can be added by ${type}, and is still there after a reload`, async ({ page }) => {
    await start(page, 'text');
    await editor(page).click();
    await transfer(page, type, [picture(type === 'paste' ? 'image.png' : 'my [photo].png')]);
    await expect(shownImages(page)).toHaveAttribute('src', /^blob:/);
    await expect(editor(page)).toContainText(type === 'paste' ? '![Screenshot ' : '![my photo](mkimg://');
    await page.reload();
    await expect(shownImages(page)).toHaveAttribute('src', /^blob:/);
  });
}

test('pasting from a word processor inserts the text, not its picture', async ({ page }) => {
  await start(page, '');
  await editor(page).click();
  await transfer(page, 'paste', [picture('image.png')], 'plain words');
  await expect.poll(() => lines(page)).toEqual(['plain words']);
});

test('images are saved inside the file and come back from it', async ({ page }) => {
  await start(page, 'text');
  await editor(page).click();
  await transfer(page, 'paste', [picture('dot.png')]);
  await expect(shownImages(page)).toHaveAttribute('src', /^blob:/);
  const file = await save(page);
  expect(file.text).toContain(`![dot](data:image/png;base64,${PNG_BASE64})`);
  const without = await savedFile(page, () => page.getByRole('button', { name: 'Without images' }).click());
  expect(without.text).toContain('![dot](mkimg://');

  await openFiles(page, [markdownFile('back.md', file.text)]);
  await expect(title(page)).toHaveText('back');
  await expect(editor(page)).toContainText('![dot](mkimg://');
  await expect(shownImages(page)).toHaveAttribute('src', /^blob:/);
});

test('a deleted document can be brought back', async ({ page }) => {
  await start(page, 'precious');
  await openPanel(page);
  await menu(page, 'Untitled Document', 'Delete');
  await expect(page.getByText('Document deleted')).toBeVisible();
  await expect.poll(() => lines(page)).toEqual(['']);
  await page.locator('[data-sonner-toast]').getByRole('button', { name: 'Undo' }).click();
  await expect.poll(() => lines(page)).toEqual(['precious']);
});

test('a deleted document is gone after ten seconds', async ({ page }) => {
  await start(page, 'old');
  await openPanel(page);
  await menu(page, 'Untitled Document', 'Delete');
  // Seen first: a check for "hidden" alone passes before the message has appeared.
  await expect(page.getByText('Document deleted')).toBeVisible();
  await expect(page.getByText('Document deleted')).toBeHidden({ timeout: 15_000 });
  await page.reload();
  await expect(panel(page).locator('li')).toHaveCount(1);
  await expect.poll(() => lines(page)).toEqual(['']);
});

test('images show where they are used, and unused ones can be removed', async ({ page }) => {
  await start(page, 'text');
  await editor(page).click();
  await transfer(page, 'paste', [picture('used.png')]);
  await expect(shownImages(page)).toHaveAttribute('src', /^blob:/);
  const images = async () => {
    await page.getByTitle('Image', { exact: true }).click();
    await page.getByRole('menuitem', { name: 'Manage images' }).click();
    return page.getByRole('dialog', { name: 'Images' });
  };
  let window = await images();
  await expect(window.getByText('Used in 1 document')).toBeVisible();
  await window.getByTitle('Delete image').click();
  await expect(page.getByRole('dialog', { name: 'Delete a used image?' })).toBeVisible();
  await page.getByRole('button', { name: 'Cancel' }).click();
  await window.getByTitle('Close').click();

  await editor(page).click();
  await page.keyboard.press('Control+a');
  await page.keyboard.type('gone');
  window = await images();
  await window.getByRole('button', { name: 'Remove unused images (1)' }).click();
  await page.getByRole('button', { name: 'Remove', exact: true }).click();
  await expect(window.getByText('No images yet.')).toBeVisible();
});

test('a backup moves documents and images to another browser', async ({ page, browser, baseURL }) => {
  await start(page, 'with picture ');
  await rename(page, 'Travel');
  await editor(page).click();
  await page.keyboard.press('Control+End');
  await transfer(page, 'paste', [picture('dot.png')]);
  await expect(shownImages(page)).toHaveAttribute('src', /^blob:/);
  await openPanel(page);
  const backup = await savedFile(page, () => panel(page).getByRole('button', { name: 'Download all' }).click());

  const context = await browser.newContext({ baseURL });
  const other = await context.newPage();
  await start(other);
  await openPanel(other);
  const restore = () => other.getByLabel('Backup file').setInputFiles({ name: backup.name, mimeType: 'application/json', buffer: Buffer.from(backup.text) });
  await restore();
  await expect(other.getByText('Restored 1 document')).toBeVisible();
  await entry(other, 'Travel').locator('button').first().click();
  await expect(shownImages(other)).toHaveAttribute('src', /^blob:/);
  await restore();
  await expect(other.getByText('Restored 0 documents')).toBeVisible();
  await expect(panel(other).locator('li')).toHaveCount(2);
  await context.close();
});

test('two tabs with changes to the same document ask which to keep', async ({ page, context }) => {
  await start(page, 'start');
  const other = await context.newPage();
  await start(other);
  await editor(page).click();
  await editor(other).click();
  // Both type before either has saved.
  await Promise.all([page.keyboard.insertText(' here'), other.keyboard.insertText(' there')]);
  const dialogs = [page, other].map((tab) => tab.getByRole('dialog', { name: 'Changed in another tab' }));
  await expect.poll(async () => (await dialogs[0].count()) + (await dialogs[1].count())).toBeGreaterThan(0);
  const asking = (await dialogs[0].count()) ? page : other;
  await asking.getByRole('button', { name: 'Keep both' }).click();
  await openPanel(asking);
  await expect(panel(asking).locator('li')).toHaveCount(2);
});

test('shortcuts do nothing while a dialog is open', async ({ page }) => {
  await start(page);
  let downloads = 0;
  page.on('download', () => { downloads += 1; });
  await page.getByTitle('Keyboard shortcuts').click();
  await page.keyboard.press('Control+s');
  await page.waitForTimeout(500);
  expect(downloads).toBe(0);
});

test('an opened file cannot run scripts', async ({ page }) => {
  await start(page);
  const bad = 'onerror="window.__xss=1"';
  await openFiles(page, [markdownFile('bad.md', [
    '---', `title: </title><img src=x ${bad}>`, '---',
    `<pre><code class="language-mermaid"><img src=x ${bad}></code></pre>`,
    `<pre><code class="language-math"><img src=x ${bad}></code></pre>`,
    `> [!note] \`<img src=x ${bad}>\``,
    '```mermaid', 'sequenceDiagram', ` participant A as Alice<img src=x ${bad}>$$$$\\\\text{a}$$$$`, ' A->>B: hi', '```',
    'END',
  ].join('\n'))]);
  await expect(preview(page)).toContainText('END');
  await page.getByTitle('Page Preview').click();
  await expect(page.getByText('Ready to Print')).toBeVisible({ timeout: 40_000 });
  await page.waitForTimeout(5000);
  expect(await page.evaluate(() => (window as any).__xss)).toBeUndefined();
});
