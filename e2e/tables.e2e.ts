import { execFileSync } from 'child_process';
import { expect, Page, test } from '@playwright/test';

// Every row or line carries a unique ID (R001, L014, ...) that must be visible on a page.

const id = (prefix: string, n: number) => prefix + String(n).padStart(3, '0');
const range = (n: number) => Array.from({ length: n }, (_, i) => i);
const table = (rows: number, cell: (row: number) => string = () => 'some text') =>
  '| Id | Name | Desc |\n|---|---|---|\n' + range(rows).map((i) => `| ${id('R', i + 1)} | item | ${cell(i)} |`).join('\n') + '\n';
const paragraphs = (n: number, prefix = 'P') => range(n).map((i) => `${id(prefix, i + 1)} lorem ipsum dolor sit amet.\n`).join('\n') + '\n';
const quote = (markdown: string) => markdown.split('\n').map((line) => `> ${line}`).join('\n');
const after = '\n' + paragraphs(2, 'Q');

const tallRow = (tall: number) => {
  let line = 0;
  return table(8, (row) => range(row === tall ? 60 : 1).map(() => id('L', ++line)).join('<br>'));
};

const rowspans = (groups: number, size: number) =>
  '<table><thead><tr><th>Group</th><th>Id</th></tr></thead><tbody>' +
  range(groups * size)
    .map((i) => `<tr>${i % size === 0 ? `<td rowspan="${size}">${id('G', i / size + 1)}</td>` : ''}<td>${id('R', i + 1)}</td></tr>`)
    .join('') +
  '</tbody></table>\n';

const wide =
  '| ' + range(14).map((i) => `Column${i}`).join(' | ') + ' |\n|' + '---|'.repeat(14) + '\n' +
  range(10).map((r) => '| ' + range(14).map((c) => (c === 13 ? id('W', r + 1) : 'internationalization')).join(' | ') + ' |').join('\n') + '\n';

interface Case {
  name: string;
  markdown: string;
  settings?: Record<string, unknown>;
}

const CASES: Case[] = [
  { name: '60 rows', markdown: '# Head\n\n' + table(60) },
  { name: '400 rows', markdown: '# Head\n\n' + table(400) },
  { name: 'first row taller than a page', markdown: '# Head\n\n' + tallRow(0) + after },
  { name: 'middle row taller than a page', markdown: '# Head\n\n' + tallRow(3) + after },
  { name: 'landscape', markdown: '# Head\n\n' + table(5, () => 'a<br>b') + after, settings: { orientation: 'landscape' } },
  { name: 'table in a quote', markdown: '# Head\n\n' + quote(table(60)) + '\n' + after },
  { name: 'table in a callout', markdown: '# Head\n\n> [!note] Title\n> \n' + quote(table(40)) + '\n' + after },
  { name: '14 columns', markdown: '# Head\n\n' + wide + after },
  { name: 'rowspan across 3 rows', markdown: '# Head\n\n' + rowspans(30, 3) },
  { name: 'rowspan across 40 rows', markdown: '# Head\n\n' + rowspans(2, 40) },
  { name: 'header repetition off', markdown: '# Head\n\n' + table(60), settings: { tableRepeatHeader: false } },
  { name: '60 rows on A5', markdown: '# Head\n\n' + table(60), settings: { pageSize: 'A5' } },
  { name: 'middle row taller than an A5 page', markdown: '# Head\n\n' + tallRow(3) + after, settings: { pageSize: 'A5' } },
  { name: '14 columns on A5', markdown: '# Head\n\n' + wide + after, settings: { pageSize: 'A5' } },
  { name: '60 rows on Letter', markdown: '# Head\n\n' + table(60), settings: { pageSize: 'Letter' } },
  { name: 'table in a callout on Letter', markdown: '# Head\n\n> [!note] Title\n> \n' + quote(table(40)) + '\n' + after, settings: { pageSize: 'Letter' } },
  { name: 'ends with a ruler', markdown: paragraphs(20) + '\ntext\n\n---\n' },
];

async function open(page: Page, c: Case) {
  await page.addInitScript(
    ([markdown, settings]) => {
      localStorage.setItem('MD_DRAFT_BUFFER', markdown);
      localStorage.setItem('MD_STYLE_SETTINGS', settings);
    },
    [JSON.stringify(c.markdown), JSON.stringify(c.settings ?? {})],
  );
  await page.goto('/');
  // Wait until the worker has parsed the document.
  const last = c.markdown.match(/[A-Z]\d{3}\b/g)!.pop()!;
  await expect(page.locator('.prose-preview').first()).toContainText(last, { timeout: 20_000 });
}

/** Measures the paged output, either in the preview modal or in the export print frame. */
async function measure(page: Page, mode: 'preview' | 'export') {
  return page.evaluate((mode) => {
    const frame = mode === 'export' ? 'iframe[data-print-frame]' : 'iframe[title="Print preview pages"]';
    const doc = document.querySelector<HTMLIFrameElement>(frame)!.contentDocument!;
    const visible: Record<string, number> = {};
    const columns: Record<string, number[]> = {};
    let columnJump = 0;
    const pages = Array.from(doc.querySelectorAll<HTMLElement>('.pagedjs_page_content')).map((area) => {
      const bounds = area.getBoundingClientRect();
      const walker = doc.createTreeWalker(area, NodeFilter.SHOW_TEXT);
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        for (const match of node.textContent!.matchAll(/[A-Z]\d{3}\b/g)) {
          const r = doc.createRange();
          r.setStart(node, match.index!);
          r.setEnd(node, match.index! + match[0].length);
          const box = r.getBoundingClientRect();
          const inside = box.height > 0 && box.left >= bounds.left - 1 && box.right <= bounds.right + 1 &&
            box.top >= bounds.top - 1 && box.bottom <= bounds.bottom + 1;
          if (inside) visible[match[0]] = (visible[match[0]] ?? 0) + 1;
        }
      }
      const tables = Array.from(area.querySelectorAll('table'));
      for (const t of tables) {
        const key = t.getAttribute('data-split-from') ?? t.getAttribute('data-ref')!;
        const row = Array.from(t.rows).find((x) => x.cells.length === t.rows[0].cells.length)!;
        const widths = Array.from(row.cells, (cell) => cell.getBoundingClientRect().width);
        columns[key] ??= widths;
        widths.forEach((w, i) => (columnJump = Math.max(columnJump, Math.abs(w - columns[key][i]))));
      }
      return { text: area.textContent!.trim().length, headers: tables.filter((t) => t.tHead).length, tables: tables.length };
    });
    return { visible, pages, columnJump };
  }, mode);
}

async function render(page: Page, mode: 'preview' | 'export') {
  if (mode === 'preview') {
    await page.getByTitle('Page Preview').click();
    // The status briefly reads "Ready to Print" before rendering starts, so wait for a page first.
    await expect(page.frameLocator('iframe[title="Print preview pages"]').locator('.pagedjs_page').first()).toBeAttached({ timeout: 40_000 });
    await expect(page.getByText(/^(Ready to Print|Check layout|Preview failed)$/)).toBeVisible({ timeout: 40_000 });
    await expect(page.getByText('Ready to Print')).toBeVisible();
  } else {
    await page.getByRole('button', { name: 'Export', exact: true }).click();
    await expect(page.getByText('Print dialog opened')).toBeVisible({ timeout: 40_000 });
  }
  return measure(page, mode);
}

function expectComplete(markdown: string, result: Awaited<ReturnType<typeof measure>>) {
  const ids = [...new Set(markdown.match(/[A-Z]\d{3}\b/g)!)];
  expect(ids.filter((x) => !result.visible[x]), 'IDs not visible on any page').toEqual([]);
  // A cell spanning rows is deliberately repeated when its rows continue on the next page.
  expect(ids.filter((x) => !x.startsWith('G') && result.visible[x] > 1), 'duplicated IDs').toEqual([]);
  expect(result.pages.filter((p) => p.text === 0), 'empty pages').toHaveLength(0);
  expect(result.columnJump, 'column width change between pages').toBeLessThan(1);
}

for (const mode of ['preview', 'export'] as const) {
  for (const c of CASES) {
    test(`${mode}: ${c.name}`, async ({ page }) => {
      await open(page, c);
      const result = await render(page, mode);
      expectComplete(c.markdown, result);

      const tablePages = result.pages.filter((p) => p.tables > 0);
      if (tablePages.length > 1) {
        const headers = tablePages.filter((p) => p.headers > 0).length;
        expect(headers).toBe(c.settings?.tableRepeatHeader === false ? 1 : tablePages.length);
      }
    });
  }
}

// The table starts at a different height in each of these.
for (let n = 0; n <= 20; n++) {
  test(`preview: heading and table after ${n} paragraphs`, async ({ page }) => {
    const c = { name: '', markdown: paragraphs(n) + '## Head\n\n' + table(30) + after };
    await open(page, c);
    expectComplete(c.markdown, await render(page, 'preview'));
  });
}

// A table that ends right at the bottom of a page must not lose its last row there.
const short = table(5);
const BOTTOM: Record<string, string> = {
  'short table': short,
  'short table in a callout': '> [!note] Title\n> \n' + quote(short) + '\n',
  'short table with a tall header': short.replace('| Id |', '| Identifier<br>second |'),
  'short table in a list': '- item\n\n' + short.split('\n').map((line) => `  ${line}`).join('\n'),
};
for (const [name, markdown] of Object.entries(BOTTOM)) {
  for (let n = 14; n <= 22; n++) {
    test(`preview: ${name} after ${n} paragraphs`, async ({ page }) => {
      const c = { name, markdown: paragraphs(n) + markdown + after };
      await open(page, c);
      expectComplete(c.markdown, await render(page, 'preview'));
    });
  }
}

// A tall row is split, and the line at the cut needs room for the padding below it.
const tallRows = () => {
  let line = 0;
  return table(5, () => range(14).map(() => id('L', ++line)).join('<br>'));
};
for (const before of [17, 24]) {
  test(`preview: tall rows in a callout after ${before} paragraphs`, async ({ page }) => {
    const markdown = paragraphs(before) + '> [!note] Title\n> \n' + quote(tallRows()) + '\n' + after;
    const c = { name: '', markdown, settings: { fontSize: 15, pageSize: 'Letter' } };
    await open(page, c);
    expectComplete(c.markdown, await render(page, 'preview'));
  });
}

/** How many of the table's rows are on each page. */
const rowsPerPage = (page: Page) => page.evaluate(() => {
  const doc = document.querySelector<HTMLIFrameElement>('iframe[title="Print preview pages"]')!.contentDocument!;
  return Array.from(doc.querySelectorAll('.pagedjs_page_content'), (area) => (area.textContent!.match(/R\d{3}/g) ?? []).length);
});

// Of 5 rows, 3 fit after 18 paragraphs and 2 after 19.
for (const [split, before, rows] of [
  ['always', 18, [3, 2]], ['half', 18, [3, 2]], ['never', 18, [0, 5]],
  ['always', 19, [2, 3]], ['half', 19, [0, 5]],
] as const) {
  test(`preview: short table after ${before} paragraphs, split ${split}`, async ({ page }) => {
    const c = { name: '', markdown: paragraphs(before) + short + after, settings: { tableSplitShort: split } };
    await open(page, c);
    expectComplete(c.markdown, await render(page, 'preview'));
    expect(await rowsPerPage(page)).toEqual(rows);
  });
}

test('preview: a long table still splits when short ones are kept together', async ({ page }) => {
  const c = { name: '', markdown: paragraphs(19) + table(60) + after, settings: { tableSplitShort: 'never' } };
  await open(page, c);
  expectComplete(c.markdown, await render(page, 'preview'));
  expect((await rowsPerPage(page))[0]).toBeGreaterThan(0);
});

for (const fit of [true, false]) {
  test(`preview: wide table in large text with scaling ${fit ? 'on' : 'off'}`, async ({ page }) => {
    const c = { name: '', markdown: '# Head\n\n' + wide + after, settings: { fontSize: 22, tableFitWidth: fit } };
    await open(page, c);
    expectComplete(c.markdown, await render(page, 'preview'));
    const result = await page.evaluate(() => {
      const doc = document.querySelector<HTMLIFrameElement>('iframe[title="Print preview pages"]')!.contentDocument!;
      const table = doc.querySelector('table')!;
      return { fontSize: parseFloat(doc.defaultView!.getComputedStyle(table).fontSize), overflow: table.getBoundingClientRect().width - table.parentElement!.getBoundingClientRect().width };
    });
    expect(result.overflow).toBeLessThan(2);
    if (fit) expect(result.fontSize).toBeLessThan(22);
    else expect(result.fontSize).toBe(22);
  });
}

test('PDF file contains every row', async ({ page, context }) => {
  let pdftotext = true;
  try { execFileSync('pdftotext', ['-v'], { stdio: 'ignore' }); } catch { pdftotext = false; }
  test.skip(!pdftotext, 'pdftotext is not installed');

  const c = { name: '', markdown: '# Head\n\n' + table(150) + after };
  await open(page, c);
  await render(page, 'export');
  const html = await page.evaluate(() => '<!DOCTYPE html>' + document.querySelector<HTMLIFrameElement>('iframe[data-print-frame]')!.contentDocument!.documentElement.outerHTML);

  const printPage = await context.newPage();
  await printPage.goto('/');
  await printPage.setContent(html);
  const file = test.info().outputPath('tables.pdf');
  await printPage.pdf({ path: file, preferCSSPageSize: true, printBackground: true });

  const text = execFileSync('pdftotext', ['-layout', file, '-']).toString();
  expect(c.markdown.match(/[A-Z]\d{3}\b/g)!.filter((x) => !text.includes(x))).toEqual([]);
});

test('header repetition setting is saved and applied', async ({ page }) => {
  const markdown = '# Head\n\n' + table(60);
  // Before the first load, which would otherwise save the example as the document.
  await page.addInitScript((md) => {
    if (!localStorage.getItem('MD_DRAFT_BUFFER')) localStorage.setItem('MD_DRAFT_BUFFER', md);
  }, JSON.stringify(markdown));
  await page.goto('/');
  await expect(page.locator('.prose-preview').first()).toContainText('R060', { timeout: 20_000 });

  const openTables = async () => {
    await page.getByTitle('Style Settings').click();
    await page.getByRole('tab', { name: 'Tables' }).click();
    return page.getByRole('checkbox', { name: /Repeat table header/ });
  };

  const checkbox = await openTables();
  await expect(checkbox).toBeChecked();
  await checkbox.uncheck();
  await page.getByRole('button', { name: 'Done' }).click();

  await page.reload();
  await expect(page.locator('.prose-preview').first()).toContainText('R060', { timeout: 20_000 });
  await expect(await openTables()).not.toBeChecked();
  await page.getByRole('button', { name: 'Done' }).click();

  const result = await render(page, 'preview');
  expectComplete(markdown, result);
  expect(result.pages.length).toBeGreaterThan(1);
  expect(result.pages.filter((p) => p.headers > 0)).toHaveLength(1);
});
