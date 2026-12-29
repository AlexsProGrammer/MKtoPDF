import { expect, Page, test } from '@playwright/test';

const PREVIEW = 'iframe[title="Print preview pages"]';
const PRINT = 'iframe[data-print-frame]';

const sections = Array.from({ length: 30 }, (_, i) => `## Section ${i + 1}\n\n${'Lorem ipsum dolor sit amet. '.repeat(12)}S${i + 1}END`).join('\n\n');

const EVERYTHING = [
  '# Title', '## Sub **bold** *italic* [link](#title) ==marked==', '> a quote', '> [!note] Note\n> callout text',
  '- one\n- two\n  1. three', '- [x] done\n- [ ] open', '```js\nconst a = 1;\n```', '| a | b |\n|---|---|\n| 1 | 2<br>3 |',
  '---', '$$\nx^2\n$$', 'Inline $y$ math', '```mermaid\ngraph TD\nA-->B\n```', ':::lines[4]:::', ':::grid[4]:::', ':::space[2]:::',
  '<div class="page-break"></div>', 'THE END',
].join('\n\n');

const DOT = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';

async function open(page: Page, markdown: string, settings: Record<string, unknown> = {}) {
  await page.addInitScript(
    ([draft, styles]) => {
      if (sessionStorage.getItem('seeded')) return;
      sessionStorage.setItem('seeded', '1');
      localStorage.setItem('MD_DRAFT_BUFFER', draft);
      localStorage.setItem('MD_STYLE_SETTINGS', styles);
    },
    [JSON.stringify(markdown), JSON.stringify(settings)],
  );
  await page.goto('/');
  const last = markdown.trim().split(/\s+/).pop()!;
  await expect(page.locator('.prose-preview').first()).toContainText(last, { timeout: 20_000 });
}

const ready = (page: Page) => expect(page.getByText('Ready to Print')).toBeVisible({ timeout: 40_000 });

async function openPreview(page: Page) {
  await page.getByTitle('Page Preview').click();
  await ready(page);
  // The frame loads its pages a moment after the status changes.
  await expect(page.frameLocator(PREVIEW).locator('.pagedjs_page').first()).toBeAttached();
}

async function exportPdf(page: Page) {
  await page.getByRole('button', { name: 'Export', exact: true }).click();
  await expect(page.getByText(/Print dialog opened|Please check the PDF/)).toBeVisible({ timeout: 40_000 });
}

/** Page count, size and visible text of the pages in one of the two frames. */
const pages = (page: Page, frame: string) =>
  page.evaluate((selector) => {
    const doc = document.querySelector<HTMLIFrameElement>(selector)!.contentDocument!;
    const all = Array.from(doc.querySelectorAll<HTMLElement>('.pagedjs_page'));
    const box = all[0].getBoundingClientRect();
    return {
      count: all.length,
      containers: doc.querySelectorAll('.pagedjs_pages').length,
      landscape: box.width > box.height,
      // Without the styles inside diagrams, which carry an ID that differs on every render.
      text: Array.from(doc.querySelectorAll('.pagedjs_page_content'), (area) => {
        const copy = area.cloneNode(true) as HTMLElement;
        copy.querySelectorAll('style').forEach((style) => style.remove());
        return copy.textContent!.replace(/\s+/g, ' ').trim();
      }),
    };
  }, frame);

/** Nothing of a render may stay behind in the app's own page. */
const leftovers = (page: Page) =>
  page.evaluate(() => ({
    pages: document.querySelectorAll('.pagedjs_page, .pagedjs_pages').length,
    styles: document.querySelectorAll('style[data-pagedjs-inserted-styles]').length,
    targets: document.querySelectorAll('[data-render-target]').length,
  }));

const NOTHING = { pages: 0, styles: 0, targets: 0 };

async function expectLandscape(page: Page) {
  await ready(page);
  const result = await pages(page, PREVIEW);
  expect(result.landscape).toBe(true);
  expect(result.containers).toBe(1);
  const text = result.text.join(' ');
  for (let i = 1; i <= 30; i++) expect(text.split(`S${i}END`)).toHaveLength(2);
  await expect(page.getByText('The preview could not be rendered.')).toBeHidden();
  await expect(page.getByText(`${result.count} pages`)).toBeVisible();
  expect(await leftovers(page)).toEqual(NOTHING);
}

for (const delay of [300, 800]) {
  test(`one orientation change ${delay} ms after opening the preview`, async ({ page }) => {
    await open(page, sections);
    await page.getByTitle('Page Preview').click();
    await page.waitForTimeout(delay);
    await page.getByRole('button', { name: 'Landscape' }).click();
    await expectLandscape(page);
  });
}

test('four quick orientation changes', async ({ page }) => {
  await open(page, sections);
  await page.getByTitle('Page Preview').click();
  for (const name of ['Landscape', 'Portrait', 'Landscape', 'Portrait', 'Landscape']) {
    await page.getByRole('button', { name }).click();
    await page.waitForTimeout(100);
  }
  await expectLandscape(page);
});

test('close while rendering, then open again', async ({ page }) => {
  await open(page, sections);
  await page.getByTitle('Page Preview').click();
  await page.waitForTimeout(400);
  await page.getByRole('button', { name: 'Close', exact: true }).click();
  await expect.poll(() => leftovers(page), { timeout: 20_000 }).toEqual(NOTHING);
  await openPreview(page);
  expect((await pages(page, PREVIEW)).containers).toBe(1);
  expect(await leftovers(page)).toEqual(NOTHING);
});

test('special characters in the header are shown as typed', async ({ page }) => {
  const header = 'a}b;"{c';
  await open(page, '# Heading', { headerCenter: header });
  await openPreview(page);
  const frame = page.frameLocator(PREVIEW);
  const content = await frame
    .locator('.pagedjs_margin-top-center > .pagedjs_margin-content')
    .first()
    .evaluate((el) => getComputedStyle(el, '::after').content);
  expect(content).toBe(JSON.stringify(header));
  await expect(frame.locator('h1')).toHaveCSS('color', 'rgb(30, 41, 59)');
});

test('Page Preview and export have the same pages', async ({ page }) => {
  await open(page, EVERYTHING);
  await openPreview(page);
  const preview = await pages(page, PREVIEW);
  await page.getByRole('button', { name: 'Close', exact: true }).click();
  await exportPdf(page);
  const printed = await pages(page, PRINT);
  expect(printed.text).toEqual(preview.text);
  expect(printed.count).toBeGreaterThan(1);
});

test('task lists look the same everywhere', async ({ page }) => {
  await open(page, '- [x] done with **bold** text\n- [ ] open');
  const look = () => {
    const [done, todo] = Array.from(document.querySelectorAll('li.task-list-item'));
    const style = (el: Element, keys: string[]) => keys.map((key) => getComputedStyle(el).getPropertyValue(key));
    const box = (el: Element) => style(el.querySelector('input')!, ['appearance', 'width', 'height', 'background-color', 'background-image', 'border-color']);
    return [done, todo].map((li) => [style(li, ['list-style-type', 'display', 'color', 'text-decoration-line']), box(li)]);
  };
  const live = await page.locator('.prose-preview').first().evaluate(look);
  expect(live[0][0]).toEqual(['none', 'list-item', 'rgb(148, 163, 184)', 'line-through']);
  await openPreview(page);
  expect(await page.frameLocator(PREVIEW).locator('body').evaluate(look)).toEqual(live);
  await page.getByRole('button', { name: 'Close', exact: true }).click();
  await exportPdf(page);
  expect(await page.frameLocator(PRINT).locator('body').evaluate(look)).toEqual(live);
});

test('the print frame stays when print() returns at once', async ({ page }) => {
  await page.addInitScript(() => {
    window.print = () => {
      (window.top as any).__prints = ((window.top as any).__prints ?? 0) + 1;
    };
  });
  await open(page, 'text');
  await exportPdf(page);
  await page.waitForTimeout(10_000);
  expect(await page.evaluate(() => (window as any).__prints)).toBe(1);
  await expect(page.locator(PRINT)).toHaveCount(1);
  // The next export replaces it.
  await exportPdf(page);
  await expect(page.locator(PRINT)).toHaveCount(1);
});

test('a failing print() offers a new tab', async ({ page, context }) => {
  await page.addInitScript(() => {
    if (window !== window.top) window.print = () => { throw new Error('blocked'); };
  });
  await open(page, 'PRINTME');
  await page.getByRole('button', { name: 'Export', exact: true }).click();
  const [tab] = await Promise.all([
    context.waitForEvent('page'),
    page.getByRole('button', { name: 'Open in a new tab' }).click({ timeout: 40_000 }),
  ]);
  await expect(tab.locator('.pagedjs_page')).toContainText('PRINTME');
});

test('missing images are reported before printing', async ({ page }) => {
  await open(page, `![Chart](mkimg://gone)\n\n![Photo](mkimg://lost)\n\n![ok](${DOT})\n\nEND`);
  await openPreview(page);
  await expect(page.getByRole('alert')).toContainText('2 images are missing');
  await page.getByRole('button', { name: 'Close', exact: true }).click();

  const dialog = page.getByRole('dialog', { name: '2 images are missing' });
  const start = () => page.getByRole('button', { name: 'Export', exact: true }).click();
  await start();
  await expect(dialog).toContainText('Chart', { timeout: 40_000 });
  await expect(dialog).toContainText('Photo');
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await expect(page.locator(PRINT)).toHaveCount(0);

  await start();
  await dialog.getByRole('button', { name: 'Open images' }).click();
  await expect(page.getByRole('heading', { name: 'Images', exact: true })).toBeVisible();
  await page.reload();
  await expect(page.locator('.prose-preview').first()).toContainText('END', { timeout: 20_000 });

  await start();
  await dialog.getByRole('button', { name: 'Export anyway' }).click();
  await expect(page.getByText(/Print dialog opened|Please check the PDF/)).toBeVisible({ timeout: 40_000 });
});

test('Landscape in Page Preview gives a landscape export', async ({ page }) => {
  await open(page, 'text');
  await openPreview(page);
  await page.getByRole('button', { name: 'Landscape' }).click();
  await ready(page);
  await page.getByRole('button', { name: 'Export PDF' }).click();
  await expect(page.getByText('Print dialog opened')).toBeVisible({ timeout: 40_000 });
  expect((await pages(page, PRINT)).landscape).toBe(true);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('MD_STYLE_SETTINGS')!).orientation)).toBe('landscape');
});

test('Ctrl+P starts the export', async ({ page }) => {
  await open(page, 'text');
  await page.locator('.cm-content').click();
  await page.keyboard.press('Control+p');
  await expect(page.getByText('Print dialog opened')).toBeVisible({ timeout: 40_000 });
  await expect(page.locator(PRINT)).toHaveCount(1);
});

test('printing from the browser menu shows a hint instead of the app', async ({ page }) => {
  await open(page, 'text');
  await page.emulateMedia({ media: 'print' });
  await expect(page.locator('#root')).toBeHidden();
  expect(await page.evaluate(() => getComputedStyle(document.body, '::after').content)).toContain('use the Export button');
});

test('a color that is not valid is marked and not applied', async ({ page }) => {
  await open(page, '# Heading');
  await page.getByTitle('Style Settings').click();
  await page.getByRole('tab', { name: 'Colors' }).click();
  const field = page.getByRole('textbox', { name: 'Accent Color, code' });
  await field.fill('red; }');
  await expect(field).toHaveAttribute('aria-invalid', 'true');
  await expect(page.locator('.prose-preview h1')).toHaveCSS('border-bottom-color', 'rgb(79, 70, 229)');
  await field.fill('#ff0000');
  await expect(field).toHaveAttribute('aria-invalid', 'false');
  await expect(page.locator('.prose-preview h1')).toHaveCSS('border-bottom-color', 'rgb(255, 0, 0)');
});

test.describe('print settings help', () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test('is shown until turned off, and can be opened again', async ({ page }) => {
    await open(page, 'text');
    const dialog = page.getByRole('dialog', { name: 'Print settings' });
    const start = () => page.getByRole('button', { name: 'Export', exact: true }).click();

    await start();
    await expect(dialog).toContainText('Save as PDF', { timeout: 40_000 });
    await dialog.getByRole('button', { name: 'Cancel' }).click();
    await expect(page.locator(PRINT)).toHaveCount(0);

    await start();
    await dialog.getByRole('checkbox', { name: 'Do not show again' }).check();
    await dialog.getByRole('button', { name: 'Continue' }).click();
    await expect(page.getByText('Print dialog opened')).toBeVisible({ timeout: 40_000 });

    await page.reload();
    await exportPdf(page);
    await expect(dialog).toBeHidden();

    await page.getByTitle('Print help').click();
    await expect(dialog).toContainText('Margins');
    await dialog.getByRole('button', { name: 'Close' }).click();
    await expect(dialog).toBeHidden();
  });
});
