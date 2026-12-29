import { expect, Page, test } from '@playwright/test';

const PREVIEW = 'iframe[title="Print preview pages"]';

const chain = (nodes: number, direction = 'TD') =>
  ['```mermaid', `graph ${direction}`, ...Array.from({ length: nodes - 1 }, (_, i) => `  N${i}[Step ${i}] --> N${i + 1}[Step ${i + 1}]`), '```'].join('\n');

async function open(page: Page, markdown: string) {
  await page.addInitScript((draft) => {
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    localStorage.setItem('MD_DRAFT_BUFFER', draft);
  }, JSON.stringify(markdown));
  await page.goto('/');
  const last = markdown.trim().split(/\s+/).pop()!;
  await expect(page.locator('.prose-preview').first()).toContainText(last, { timeout: 20_000 });
}

async function openPreview(page: Page) {
  await page.getByTitle('Page Preview').click();
  await expect(page.getByText(/Ready to Print|Check layout/)).toBeVisible({ timeout: 40_000 });
}

test('a tall diagram fits on one page and keeps the following text', async ({ page }) => {
  await open(page, `Before\n\n${chain(25)}\n\nAFTERWARDS`);
  await openPreview(page);
  await expect(page.getByText('Ready to Print')).toBeVisible();
  const frame = page.frameLocator(PREVIEW);
  await expect(frame.locator('.mermaid-diagram')).toHaveCount(1);
  await expect(frame.locator('.pagedjs_pages')).toContainText('AFTERWARDS');
  const fits = await frame.locator('.mermaid-diagram > svg').evaluate((svg) => {
    const box = svg.getBoundingClientRect();
    const area = svg.closest('.pagedjs_page_content')!.getBoundingClientRect();
    return box.top >= area.top - 1 && box.bottom <= area.bottom + 1;
  });
  expect(fits).toBe(true);
});

test('a diagram that becomes tiny is reported', async ({ page }) => {
  await open(page, `${chain(25, 'LR')}\n\nEND`);
  await openPreview(page);
  await expect(page.getByRole('alert')).toContainText('A diagram was made much smaller');
});

const BROKEN = '```mermaid\ngraph TD\n  A -->\n```';
const bodyChildren = (page: Page) => page.evaluate(() => document.body.childElementCount);

test('typing next to a broken diagram leaves nothing behind', async ({ page }) => {
  await open(page, `${BROKEN}\n\nEND`);
  const note = page.locator('.prose-preview .diagram-error');
  await expect(note).toContainText('Diagram error');
  const before = await bodyChildren(page);
  await page.locator('.cm-content').click();
  await page.keyboard.press('Control+End');
  for (const key of ' xyz') {
    await page.keyboard.type(key);
    await page.waitForTimeout(700);
  }
  await expect(page.locator('.prose-preview')).toContainText('END xyz');
  await expect(note).toHaveCount(1);
  expect(await bodyChildren(page)).toBe(before);
});

test('a broken diagram is reported before printing', async ({ page }) => {
  await open(page, `${BROKEN}\n\nEND`);
  await openPreview(page);
  await expect(page.getByRole('alert')).toContainText('1 diagram is broken');
  await expect(page.frameLocator(PREVIEW).locator('.diagram-error')).toHaveCount(0);
  await page.getByRole('button', { name: 'Close', exact: true }).click();

  const dialog = page.getByRole('dialog', { name: '1 diagram is broken' });
  await page.getByRole('button', { name: 'Export', exact: true }).click();
  await dialog.getByRole('button', { name: 'Cancel' }).click({ timeout: 40_000 });
  await expect(page.locator('iframe[data-print-frame]')).toHaveCount(0);
  await page.getByRole('button', { name: 'Export', exact: true }).click();
  await dialog.getByRole('button', { name: 'Export anyway' }).click({ timeout: 40_000 });
  await expect(page.getByText(/Print dialog opened/)).toBeVisible({ timeout: 40_000 });
});

/** Marks the elements in the preview, to see afterwards which are still the same ones. */
const mark = (page: Page) =>
  page.evaluate(() => document.querySelectorAll('.prose-preview > div > *').forEach((el) => el.setAttribute('data-old', '')));

test('a style change does not draw the diagrams again', async ({ page }) => {
  await open(page, `${chain(3)}\n\nEND`);
  await expect(page.locator('.prose-preview .mermaid-diagram')).toHaveCount(1);
  await mark(page);
  await page.getByTitle('Style Settings').click();
  await page.getByRole('slider').first().fill('20');
  await expect(page.locator('.prose-preview').first()).toHaveCSS('font-size', '20px');
  await expect(page.locator('.prose-preview .mermaid-diagram[data-old]')).toHaveCount(1);
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('MD_STYLE_SETTINGS') ?? '{}').fontSize)).toBe(20);
});

test('typing rebuilds only the block that changed', async ({ page }) => {
  await open(page, `# Title\n\n${chain(3)}\n\nfirst\n\nsecond`);
  await expect(page.locator('.prose-preview .mermaid-diagram')).toHaveCount(1);
  await mark(page);
  await page.locator('.cm-content').click();
  await page.keyboard.press('Control+End');
  await page.keyboard.type('!');
  const preview = page.locator('.prose-preview > div');
  await expect(preview.locator('p').last()).toHaveText('second!');
  await expect(preview.locator('> :not([data-old])')).toHaveText(['second!']);
});

// The name of the library's file, on the development server.
const MERMAID = /\/deps\/mermaid\.js|\/mermaid\/dist\//;

test('large libraries are not loaded for plain text', async ({ page }) => {
  const loaded: string[] = [];
  page.on('request', (request) => loaded.push(request.url()));
  await open(page, 'plain text END');
  // Long enough for anything that is loaded without being asked for.
  await page.waitForTimeout(2000);
  expect(loaded.filter((url) => /mermaid|katex(\.min)?\.(js|css)|paged\.js|StylesModal|PagePreviewModal/.test(url))).toEqual([]);
});

test('diagrams that cannot be loaded can be tried again', async ({ page }) => {
  let offline = true;
  await page.route(MERMAID, (route) => (offline ? route.abort() : route.continue()));
  await open(page, `${chain(3)}\n\nEND`);
  await expect(page.getByText('Parts of the preview could not be loaded.')).toBeVisible();
  await expect(page.locator('.prose-preview .diagram-error')).toHaveCount(0);
  offline = false;
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.locator('.prose-preview .mermaid-diagram')).toHaveCount(1);
});

test('a window that cannot be loaded can be tried again', async ({ page }) => {
  let offline = true;
  await page.route(/components\/StylesModal/, (route) => (offline ? route.abort() : route.continue()));
  await open(page, 'END');
  await page.getByTitle('Style Settings').click();
  await expect(page.getByText('Style settings could not be loaded.')).toBeVisible();
  offline = false;
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByRole('tab', { name: 'Colors' })).toBeVisible();
});

test('page break lines suggest about the real number of pages', async ({ page }) => {
  await page.setViewportSize({ width: 900, height: 900 });
  const section = (i: number) =>
    `## Section ${i}\n\n${'Lorem ipsum dolor sit amet, consectetur adipiscing elit. '.repeat(8)}\n\n- one\n- two\n\n| a | b |\n|---|---|\n| 1 | 2 |\n| 3 | 4 |`;
  await open(page, `${Array.from({ length: 25 }, (_, i) => section(i + 1)).join('\n\n')}\n\nEND`);
  // At this width the switch is in the menu.
  await page.getByRole('button', { name: 'More' }).click();
  await page.getByRole('menuitemcheckbox', { name: 'Page break lines' }).click();
  const lines = page.locator('.page-break-indicator');
  await expect(lines.first()).toBeAttached();
  const suggested = (await lines.count()) + 1;
  await expect(lines.first()).toHaveText('about page 2');

  await openPreview(page);
  const real = await page.frameLocator(PREVIEW).locator('.pagedjs_page').count();
  expect(Math.abs(suggested - real)).toBeLessThanOrEqual(1);
  await page.getByRole('button', { name: 'Close', exact: true }).click();
  await expect(lines.first()).toHaveText(`about page 2 of ${real}`);
});

const SVG_IMAGE = `data:image/svg+xml;base64,${Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="300" height="400"><rect width="300" height="400"/></svg>').toString('base64')}`;

// The diagram or image starts at a different height on the first page each time.
for (const [name, block, selector] of [
  ['diagram', chain(6), '.mermaid-diagram > svg'],
  ['image', `![tall](${SVG_IMAGE})`, 'img'],
] as const) {
  for (const before of [8, 12, 16]) {
    test(`a ${name} after ${before} paragraphs is moved whole, not cut`, async ({ page }) => {
      const filler = Array.from({ length: before }, (_, i) => `Paragraph ${i} lorem ipsum.`).join('\n\n');
  await open(page, `${filler}\n\n## Heading\n\n${block}\n\nAFTERWARDS`);
      await openPreview(page);
      const frame = page.frameLocator(PREVIEW);
      await expect(frame.locator('.pagedjs_page').first()).toBeAttached();
      const found = await frame.locator('.pagedjs_pages').evaluate((root, selector) => {
        const all = Array.from(root.querySelectorAll(selector));
        const box = all[0].getBoundingClientRect();
        const page = all[0].closest('.pagedjs_page_content')!;
        const area = page.getBoundingClientRect();
        return {
          count: all.length,
          inside: box.top >= area.top - 1 && box.bottom <= area.bottom + 1,
          withHeading: page.textContent!.includes('Heading'),
        };
      }, selector);
      expect(found).toEqual({ count: 1, inside: true, withHeading: true });
      await expect(frame.locator('.pagedjs_pages')).toContainText('AFTERWARDS');
    });
  }
}
