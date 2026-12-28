import { expect, Page, test } from '@playwright/test';

async function open(page: Page, markdown: string, last: string, settings: Record<string, unknown> = {}) {
  await page.addInitScript(
    ([draft, styles]) => {
      localStorage.setItem('MD_DRAFT_BUFFER', draft);
      localStorage.setItem('MD_STYLE_SETTINGS', styles);
    },
    [JSON.stringify(markdown), JSON.stringify(settings)],
  );
  await page.goto('/');
  await expect(page.locator('.prose-preview').first()).toContainText(last, { timeout: 20_000 });
}

async function openPagePreview(page: Page) {
  await page.getByTitle('Page Preview').click();
  await expect(page.frameLocator('iframe[title="Print preview pages"]').locator('.pagedjs_page').first()).toBeAttached({ timeout: 40_000 });
  await expect(page.getByText(/^(Ready to Print|Check layout|Preview failed)$/)).toBeVisible({ timeout: 40_000 });
  await expect(page.getByText('Ready to Print')).toBeVisible();
}

async function exportPdf(page: Page) {
  await page.getByRole('button', { name: 'Export', exact: true }).click();
  await expect(page.getByText('Print dialog opened')).toBeVisible({ timeout: 40_000 });
}

/** Rows and text that lie inside the printable area of their page. */
async function measure(page: Page, mode: 'preview' | 'export') {
  return page.evaluate((mode) => {
    const frame = mode === 'export' ? 'iframe[data-print-frame]' : 'iframe[title="Print preview pages"]';
    const doc = document.querySelector<HTMLIFrameElement>(frame)!.contentDocument!;
    let rows = 0;
    let badRows = 0;
    let text = '';
    const areas = Array.from(doc.querySelectorAll<HTMLElement>('.pagedjs_page_content'));
    for (const area of areas) {
      const bounds = area.getBoundingClientRect();
      for (const row of Array.from(area.querySelectorAll('.md-ws-row'))) {
        const box = row.getBoundingClientRect();
        if (box.height > 0 && box.top >= bounds.top - 1 && box.bottom <= bounds.bottom + 1) rows++;
        else badRows++;
      }
      text += area.textContent;
    }
    return { rows, badRows, text, pages: areas.length };
  }, mode);
}

test('the worker decodes named character references', async ({ page }) => {
  await open(page, 'AT&amp;T &copy; 2026', '2026');
  await expect(page.locator('.prose-preview').first()).toContainText('AT&T © 2026');
});

for (const [type, count] of [['lines', 60], ['grid', 80]] as const) {
  for (const mode of ['preview', 'export'] as const) {
    test(`${mode}: ${count} rows of ${type} continue on the next page`, async ({ page }) => {
      await open(page, `:::${type}[${count}]:::\n\nAFTERWARDS`, 'AFTERWARDS');
      if (mode === 'preview') await openPagePreview(page);
      else await exportPdf(page);
      const result = await measure(page, mode);
      expect(result.badRows, 'rows outside their page').toBe(0);
      expect(result.rows).toBe(count);
      expect(result.text).toContain('AFTERWARDS');
      expect(result.pages).toBeGreaterThan(1);
    });
  }
}

test('grid columns and rows have the chosen size everywhere', async ({ page }) => {
  await open(page, ':::grid[4]:::\n\nEND', 'END', { worksheetGridSizeMm: 7.5 });
  const size = () =>
    page.evaluate(() => {
      const frame = document.querySelector<HTMLIFrameElement>('iframe[title="Print preview pages"]')!;
      return [document, frame.contentDocument!].flatMap((doc) =>
        Array.from(doc.querySelectorAll('.md-ws-row svg'), (svg) => {
          const path = svg.querySelector('path')!;
          const scale = (svg as SVGSVGElement).getScreenCTM()!;
          return [svg.getBoundingClientRect().height, scale.a, path.getTotalLength() > 0 ? scale.d : 0];
        }),
      );
    });
  const expected = (7.5 * 96) / 25.4;
  await openPagePreview(page);
  const sizes = await size();
  expect(sizes.length).toBe(8); // four rows in the live preview and four on the page
  for (const values of sizes) for (const v of values) expect(Math.abs(v - expected)).toBeLessThan(0.5);
});

test('a 200-row grid opens quickly', async ({ page }) => {
  await open(page, ':::grid[200]:::\n\nEND', 'END');
  const start = Date.now();
  await openPagePreview(page);
  expect(Date.now() - start).toBeLessThan(10_000);
});

test('text color and font size from the toolbar show only the text', async ({ page }) => {
  await open(page, 'hello', 'hello');
  const editor = page.locator('.cm-content');
  await editor.click();
  await page.keyboard.press('Control+a');
  await page.getByTitle('Text Color').click();
  await page.getByRole('button', { name: /apply/i }).click();
  await editor.click();
  await page.keyboard.press('Control+a');
  await page.getByTitle('Font Size').click();
  await page.getByRole('button', { name: /24/ }).first().click();
  await expect(editor).toContainText('font-size');
  await expect(editor).toContainText('color');
  await expect(page.locator('.prose-preview').first()).toHaveText('hello');
});
