import { execFileSync } from 'node:child_process';
import { expect, Page, test } from '@playwright/test';

const BUILT = 'http://127.0.0.1:4318';
const PRINT = 'iframe[data-print-frame]';
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');

const EVERYTHING = [
  '# Title *slanted*', 'Text with **bold** words.', '```js\nconst answer = 42;\n```', '$$\nx^2 + y^2\n$$',
  '```mermaid\ngraph TD\nStart-->Finish\n```', '> [!note] Note\n> text', 'END',
].join('\n\n');

const REMOTE = [
  '![Chart](https://images.example/chart.png)',
  '<video poster="https://images.example/poster.png"></video>',
  '<div style="background-image:url(https://images.example/back.png);width:50px;height:50px">box</div>',
  '<svg width="20" height="20"><image href="https://images.example/vector.png" width="20" height="20"/></svg>',
  '<style>body { background: url(https://images.example/sheet.png) }</style>',
  '```mermaid\ngraph TD\nA["<img src=\'https://images.example/diagram.png\' width=\'20\'>"]-->B\n```',
  'END',
].join('\n\n');

async function open(page: Page, markdown: string, url = '/') {
  await page.addInitScript((draft) => {
    // Set for the dev server in the config, but the build has another address.
    localStorage.setItem('MD_PRINT_HELP_HIDDEN', 'true');
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    localStorage.setItem('MD_DRAFT_BUFFER', draft);
  }, JSON.stringify(markdown));
  await page.goto(url);
  await expect(page.locator('.prose-preview').first()).toContainText('END', { timeout: 20_000 });
}

/** Addresses of every request that leaves the app's own server. */
function watchRequests(page: Page) {
  const outside: string[] = [];
  page.context().on('request', (request) => {
    const url = new URL(request.url());
    if (/^https?:$/.test(url.protocol) && url.hostname !== '127.0.0.1') outside.push(request.url());
  });
  return outside;
}

async function pagePreview(page: Page) {
  await page.getByTitle('Page Preview').click();
  await expect(page.getByText(/Ready to Print|Check layout/)).toBeVisible({ timeout: 40_000 });
  await page.keyboard.press('Escape');
}

async function exportPdf(page: Page) {
  await page.getByRole('button', { name: 'Export', exact: true }).click();
  const done = page.getByText(/Print dialog opened|Please check the PDF/);
  const anyway = page.getByRole('button', { name: 'Export anyway' });
  await expect(done.or(anyway)).toBeVisible({ timeout: 40_000 });
  if (await anyway.isVisible()) await anyway.click();
  await expect(done).toBeVisible({ timeout: 40_000 });
}

test('writing, previewing and exporting stay on this server', async ({ page }) => {
  const outside = watchRequests(page);
  await open(page, EVERYTHING);
  await page.locator('.cm-content').click();
  await page.keyboard.press('Control+End');
  await page.keyboard.type(' more');
  await pagePreview(page);
  await exportPdf(page);
  expect(outside).toEqual([]);
});

test('images from other websites wait for permission', async ({ page }) => {
  const outside = watchRequests(page);
  const referrers: (string | undefined)[] = [];
  await page.context().route('https://images.example/**', (route) => {
    referrers.push(route.request().headers()['referer']);
    return route.fulfill({ contentType: 'image/png', body: PNG });
  });
  await open(page, REMOTE);
  const preview = page.locator('.prose-preview').first();
  await expect(preview).toContainText('Image not loaded: Chart (images.example)');
  await expect(preview).toContainText('Diagram not drawn');
  await pagePreview(page);
  await exportPdf(page);
  expect(outside).toEqual([]);

  await page.getByRole('button', { name: 'Load images' }).click();
  await expect(preview.locator('img[src="https://images.example/chart.png"]')).toBeVisible();
  await expect(preview.locator('.mermaid-diagram img')).toBeAttached({ timeout: 20_000 });
  await expect(page.getByRole('button', { name: 'Load images' })).toBeHidden();
  await exportPdf(page);
  expect(outside.length).toBeGreaterThan(0);
  expect(referrers.filter(Boolean)).toEqual([]);

  // Remembered for this document, and not for a new one with the same content.
  await page.reload();
  await expect(preview.locator('img[src="https://images.example/chart.png"]')).toBeAttached({ timeout: 20_000 });
  await expect(page.getByRole('button', { name: 'Load images' })).toBeHidden();
});

// Less common ways to make a browser load something.
const HIDDEN = [
  '<audio src="https://images.example/a.mp3" controls></audio>',
  '<video controls><source src="https://images.example/v.mp4"><track default src="https://images.example/t.vtt"></video>',
  '<picture><source srcset="https://images.example/p.png"><img src="data:image/gif;base64,R0lGODlhAQABAAAAACw="></picture>',
  '<input type="image" src="//images.example/input.png">',
  '<table background="https://images.example/table.png"><tr><td>cell</td></tr></table>',
  '<svg width="40" height="40"><filter id="f"><feImage href="https://images.example/filter.png"/></filter><rect width="40" height="40" filter="url(#f)" fill="url(https://images.example/paint.svg#p)" mask="url(https://images.example/mask.svg#m)"/></svg>',
  '<div style="list-style-image:u\\72l(https://images.example/escaped.png);cursor:url(https://images.example/cursor.png),auto">list</div>',
  '<image src="https://images.example/oldtag.png">',
  '> [!note] ![in title](https://images.example/title.png)',
  '![by reference][r]\n\n[r]: https://images.example/reference.png',
  '$$\n\\includegraphics{https://images.example/math.png}\n$$',
  '```mermaid\n%%{init: {"themeCSS": ".node rect { fill: url(https://images.example/theme.svg#a); } @import \'https://images.example/theme.css\';"}}%%\ngraph TD\nA-->B\n```',
  '```mermaid\ngraph TD\nA-->B\nstyle A fill:url(https://images.example/style.svg#a)\n```',
  '```mermaid\ngraph TD\nA["<img src=\'https#colon;//images.example/entity.png\'>"]-->B\n```',
  '```mermaid\nsequenceDiagram\n A->>B: <img src="https://images.example/sequence.png">\n```',
  'END',
].join('\n\n');

test('nothing loads through less common elements, styles and diagrams', async ({ page }) => {
  const outside = watchRequests(page);
  await page.context().route('https://images.example/**', (route) => route.abort());
  await open(page, HIDDEN);
  await pagePreview(page);
  await exportPdf(page);
  // Diagrams and late styles have had time to ask.
  await page.waitForTimeout(3000);
  expect(outside).toEqual([]);
});

test('loading images can be switched off again', async ({ page }) => {
  await page.context().route('https://images.example/**', (route) => route.fulfill({ contentType: 'image/png', body: PNG }));
  await open(page, '![Chart](https://images.example/chart.png)\n\nEND');
  const image = page.locator('.prose-preview img');
  await page.getByRole('button', { name: 'Always load' }).click();
  await expect(image).toBeVisible();
  await page.getByRole('button', { name: 'Remote images' }).click();
  await page.getByRole('radio', { name: /Never load/ }).check();
  await page.getByRole('button', { name: 'Close', exact: true }).click();
  await expect(image).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Load images' })).toBeHidden();
});

test('the app opens and exports without a connection', async ({ page, context }) => {
  const errors: string[] = [];
  page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
  await open(page, EVERYTHING, BUILT);
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await context.setOffline(true);
  await page.reload();

  const preview = page.locator('.prose-preview').first();
  await expect(preview.locator('.mermaid-diagram svg')).toBeVisible({ timeout: 20_000 });
  await expect(preview.locator('.katex').first()).toBeVisible();
  // The keyword color of the code theme.
  await expect(preview.locator('.hljs-keyword').first()).toHaveCSS('color', 'rgb(215, 58, 73)');
  await page.locator('.cm-content').click();
  await page.keyboard.press('Control+End');
  await page.keyboard.type(' offline');
  await expect(preview).toContainText('END offline');
  await pagePreview(page);
  await exportPdf(page);

  const loaded = await page.evaluate((selector) => {
    const names = (doc: Document) => Array.from(doc.fonts)
      .filter((font) => font.status === 'loaded')
      .map((font) => font.family.replace(/"/g, ''));
    return [names(document), names(document.querySelector<HTMLIFrameElement>(selector)!.contentDocument!)];
  }, PRINT);
  for (const families of loaded) {
    expect(families).toContain('Inter Variable');
    expect(families).toContain('Fira Code');
    expect(families.some((family) => family.startsWith('KaTeX_'))).toBe(true);
  }
  expect(errors).toEqual([]);
});

test('the PDF uses the included font', async ({ page }, testInfo) => {
  let pdffonts = true;
  try { execFileSync('pdffonts', ['-v'], { stdio: 'ignore' }); } catch { pdffonts = false; }
  test.skip(!pdffonts, 'pdffonts is not installed');

  await open(page, 'Some text\n\nEND');
  await exportPdf(page);
  const html = await page.evaluate((selector) =>
    document.querySelector<HTMLIFrameElement>(selector)!.contentDocument!.documentElement.outerHTML, PRINT);
  const printPage = await page.context().newPage();
  await printPage.goto('/');
  await printPage.setContent(`<!DOCTYPE html>${html}`);
  await printPage.evaluate(() => Promise.all(Array.from(document.fonts, (font) => font.load().catch(() => undefined))));
  const file = testInfo.outputPath('fonts.pdf');
  await printPage.pdf({ path: file, preferCSSPageSize: true, printBackground: true });
  expect(execFileSync('pdffonts', [file]).toString()).toMatch(/Inter/);
});
