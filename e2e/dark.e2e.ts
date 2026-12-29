import AxeBuilder from '@axe-core/playwright';
import { expect, Page, test } from '@playwright/test';

const DOCUMENT = '# Title\n\nSome text with a [link](https://example.com), `code` and ==mark==.\n\n> [!note] Note\n> text\n\n| a | b |\n|---|---|\n| 1 | 2 |\n\n- [x] done\n\nEND';

async function open(page: Page, theme?: string) {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.addInitScript(([md, choice]) => {
    if (localStorage.getItem('MD_DRAFT_BUFFER')) return;
    localStorage.setItem('MD_DRAFT_BUFFER', md!);
    if (choice) localStorage.setItem('MD_THEME', JSON.stringify(choice));
  }, [JSON.stringify(DOCUMENT), theme ?? null]);
  await page.goto('/');
  await expect(page.locator('.prose-preview').first()).toContainText('END', { timeout: 20_000 });
}

const html = (page: Page) => page.locator('html');
const paper = (page: Page) => page.getByRole('region', { name: 'Preview' }).locator('.prose-preview');
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });

async function expectNoSeriousProblems(page: Page) {
  // The paper is the document itself, and the same in both themes.
  const { violations } = await new AxeBuilder({ page }).exclude('iframe').exclude('.prose-preview').analyze();
  const serious = violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
  expect(serious.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(' | ')}`)).toEqual([]);
}

test('follows the system unless a theme is chosen, and remembers the choice', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await open(page);
  await expect(html(page)).toHaveClass(/\bdark\b/);
  await page.emulateMedia({ colorScheme: 'light' });
  await expect(html(page)).not.toHaveClass(/\bdark\b/);
  await button(page, 'Appearance').click();
  await page.getByRole('radio', { name: 'Dark' }).check();
  await expect(html(page)).toHaveClass(/\bdark\b/);
  await page.reload();
  await expect(html(page)).toHaveClass(/\bdark\b/);
});

test('the theme is set before the app starts', async ({ page }) => {
  await open(page, 'dark');
  // Without the app: only what the page loads by itself.
  await page.route('**/index.tsx*', (route) => route.abort());
  await page.reload();
  await expect(html(page)).toHaveClass(/\bdark\b/);
});

test('the paper stays light, and can be dimmed', async ({ page }) => {
  await open(page, 'dark');
  await expect(paper(page)).toHaveCSS('background-color', 'rgb(255, 255, 255)');
  await expect(paper(page)).toHaveCSS('color-scheme', 'light');
  await expect(paper(page)).toHaveCSS('filter', 'none');
  await button(page, 'Appearance').click();
  await page.getByRole('checkbox', { name: 'Dim the page' }).check();
  await expect(paper(page)).toHaveCSS('filter', /brightness/);
});

for (const theme of ['light', 'dark']) {
  test(`no serious accessibility problems in ${theme} mode`, async ({ page }) => {
    await open(page, theme);
    await expectNoSeriousProblems(page);
    await button(page, 'Documents').click();
    await expectNoSeriousProblems(page);
    for (const name of ['Appearance', 'Keyboard shortcuts', 'Print help', 'Remote images', 'Page Preview']) {
      await button(page, name).click();
      await expect(page.getByRole('dialog')).toBeVisible();
      if (name === 'Page Preview') await expect(page.getByText('Ready to Print')).toBeVisible({ timeout: 40_000 });
      await expectNoSeriousProblems(page);
      await page.keyboard.press('Escape');
    }
    await button(page, 'Image').click();
    await expectNoSeriousProblems(page);
    await page.getByRole('menuitem', { name: 'Manage images' }).click();
    await expectNoSeriousProblems(page);
    await page.keyboard.press('Escape');
    await button(page, 'Style Settings').click();
    const tabs = page.getByRole('dialog').getByRole('tab');
    for (let i = 0; i < (await tabs.count()); i++) {
      await tabs.nth(i).click();
      if (i === 7) await page.getByRole('button', { name: /^Academic/ }).click();
      await expectNoSeriousProblems(page);
    }
    await button(page, 'Reset').click();
    await expectNoSeriousProblems(page);
  });
}

async function exported(page: Page) {
  // An earlier export leaves its frame and message behind.
  await page.evaluate(() => document.querySelector('iframe[data-print-frame]')?.remove());
  await expect(page.getByText('Print dialog opened')).toHaveCount(0, { timeout: 15_000 });
  await button(page, 'Export').click();
  await expect(page.getByText('Print dialog opened')).toBeVisible({ timeout: 40_000 });
  return page.evaluate(() => {
    const doc = document.querySelector<HTMLIFrameElement>('iframe[data-print-frame]')!.contentDocument!;
    const style = (selector: string) => {
      const computed = doc.defaultView!.getComputedStyle(doc.querySelector(selector)!);
      return [computed.color, computed.backgroundColor, computed.colorScheme].join();
    };
    return {
      // Paged.js gives elements new IDs on every run.
      html: doc.documentElement.outerHTML.replace(/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/g, 'ID'),
      styles: ['html', 'body', '.pagedjs_page_content', '.pagedjs_page_content th', '.pagedjs_page_content input'].map(style),
    };
  });
}

test('the export from dark mode is the same as from light mode', async ({ page }) => {
  await open(page, 'light');
  const light = await exported(page);
  await button(page, 'Appearance').click();
  await page.getByRole('radio', { name: 'Dark' }).check();
  await page.getByRole('checkbox', { name: 'Dim the page' }).check();
  await page.keyboard.press('Escape');
  const dark = await exported(page);
  expect(dark.styles).toEqual(light.styles);
  expect(dark.html).toBe(light.html);
});
