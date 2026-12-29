import { execFileSync } from 'child_process';
import { expect, Page, test } from '@playwright/test';

const PRINT = 'iframe[data-print-frame]';
const DOCUMENT = `# Title\n\n${'A paragraph with enough words to fill a line or two of the page. '.repeat(6)}\n\n`.repeat(14) + 'END';
const SIZES = { A4: [210, 297], A5: [148, 210], Letter: [215.9, 279.4], Legal: [215.9, 355.6] } as const;

async function open(page: Page, settings?: Record<string, unknown>) {
  await page.addInitScript(([md, styles]) => {
    if (localStorage.getItem('MD_DRAFT_BUFFER')) return;
    localStorage.setItem('MD_DRAFT_BUFFER', md!);
    if (styles) localStorage.setItem('MD_STYLE_SETTINGS', styles);
  }, [JSON.stringify(DOCUMENT), settings ? JSON.stringify(settings) : null]);
  await page.goto('/');
  await expect(page.locator('.prose-preview').first()).toContainText('END', { timeout: 20_000 });
}

async function exportPages(page: Page) {
  await page.getByRole('button', { name: 'Export', exact: true }).click();
  await expect(page.getByText('Print dialog opened')).toBeVisible({ timeout: 40_000 });
  return page.evaluate((selector) => {
    const doc = document.querySelector<HTMLIFrameElement>(selector)!.contentDocument!;
    return { count: doc.querySelectorAll('.pagedjs_page').length, html: '<!DOCTYPE html>' + doc.documentElement.outerHTML };
  }, PRINT);
}

for (const [size, [width, height]] of Object.entries(SIZES)) {
  for (const orientation of ['portrait', 'landscape']) {
    test(`PDF pages are ${size} ${orientation}`, async ({ page, context }) => {
      await open(page, { pageSize: size, orientation, footerCenter: '{page}' });
      const { count, html } = await exportPages(page);
      const printPage = await context.newPage();
      await printPage.goto('/');
      await printPage.setContent(html);
      const file = test.info().outputPath('paper.pdf');
      await printPage.pdf({ path: file, preferCSSPageSize: true, printBackground: true });
      const info = execFileSync('pdfinfo', [file]).toString();
      const [, w, h] = info.match(/Page size:\s+([\d.]+) x ([\d.]+)/)!;
      const points = (mm: number) => (mm * 72) / 25.4;
      const [long, short] = orientation === 'landscape' ? [height, width] : [width, height];
      expect(Math.abs(Number(w) - points(long))).toBeLessThan(1);
      expect(Math.abs(Number(h) - points(short))).toBeLessThan(1);
      // No page is added by rounding.
      expect(Number(info.match(/Pages:\s+(\d+)/)![1])).toBe(count);
    });
  }
}

test.describe('a new user in the United States', () => {
  // Without the stored choice about the print help, which would make this a returning user.
  test.use({ locale: 'en-US', storageState: { cookies: [], origins: [] } });

  test('starts with Letter and keeps it', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: 'Page Preview' }).click();
    await expect(page.getByRole('dialog').getByText('Letter', { exact: true })).toBeVisible();
    await page.reload();
    await page.getByRole('button', { name: 'Style Settings' }).click();
    await page.getByRole('tab', { name: 'Layout' }).click();
    await expect(page.getByLabel('Paper Size')).toHaveValue('Letter');
  });
});

test.describe('a returning user in the United States', () => {
  test.use({ locale: 'en-US' });

  test('keeps A4', async ({ page }) => {
    await open(page);
    await page.getByRole('button', { name: 'Style Settings' }).click();
    await page.getByRole('tab', { name: 'Layout' }).click();
    await expect(page.getByLabel('Paper Size')).toHaveValue('A4');
  });
});

test('margins can be chosen, typed and reset', async ({ page }) => {
  await open(page);
  await page.getByRole('button', { name: 'Style Settings' }).click();
  await page.getByRole('tab', { name: 'Layout' }).click();
  await page.getByRole('button', { name: 'custom' }).click();
  await expect(page.getByLabel('top (mm)')).toHaveValue('20');
  // Half typed numbers are not used.
  await page.getByLabel('left (mm)').fill('3');
  await expect(page.getByLabel('left (mm)')).toHaveAttribute('aria-invalid', 'true');
  await page.getByLabel('left (mm)').fill('35');
  await page.getByRole('button', { name: 'Done' }).click();
  const { html } = await exportPages(page);
  expect(html).toContain('35mm');

  await page.getByRole('button', { name: 'Style Settings' }).click();
  await page.getByRole('tab', { name: 'Layout' }).click();
  await page.getByRole('button', { name: 'narrow' }).click();
  await page.getByRole('tab', { name: 'Header & Footer' }).click();
  await page.getByLabel('Header left').fill('x');
  await expect(page.getByRole('alert').filter({ hasText: 'margin' })).toHaveCount(0);
  await page.getByRole('tab', { name: 'Layout' }).click();
  await page.getByRole('button', { name: 'custom' }).click();
  await page.getByLabel('top (mm)').fill('8');
  await expect(page.getByRole('alert')).toContainText('top margin is below 12 mm');
});

test('a command is inserted where the cursor was', async ({ page }) => {
  await open(page);
  await page.getByRole('button', { name: 'Style Settings' }).click();
  await page.getByRole('tab', { name: 'Header & Footer' }).click();
  const field = page.getByLabel('Header right');
  await field.fill('Date: !');
  await field.press('ArrowLeft');
  await page.getByRole('button', { name: 'Insert {date}', exact: true }).click();
  await expect(field).toHaveValue('Date: {date}!');
});
