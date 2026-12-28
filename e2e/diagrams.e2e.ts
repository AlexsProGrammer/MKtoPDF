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
