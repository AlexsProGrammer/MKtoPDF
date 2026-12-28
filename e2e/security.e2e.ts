import { expect, Page, test } from '@playwright/test';

// Each case tries to run a script in one of the places where document text becomes HTML.

const handler = 'onerror="window.__xss=1"';
// The print page is a frame, so its scripts have to reach the parent window.
const frameHandler = 'onerror="parent.__xss=1"';

interface Route {
  name: string;
  markdown: string;
  title?: string;
  settings?: Record<string, unknown>;
}

const ROUTES: Route[] = [
  { name: 'mermaid block', markdown: `<pre><code class="language-mermaid"><img src=x ${handler}></code></pre>` },
  { name: 'math block', markdown: `<pre><code class="language-math"><img src=x ${handler}></code></pre>` },
  { name: 'callout title', markdown: `> [!note] \`<img src=x ${handler}>\`` },
  { name: 'document title', markdown: 'text', title: `</title><img src=x ${frameHandler}>` },
  {
    name: 'document name in the page header',
    markdown: 'text',
    // No quotes: CSS escaping would turn a quoted handler into a harmless string.
    title: `</style><img src=x onerror=parent.__xss=1>`,
    settings: { headerCenter: '{doc_name}' },
  },
  {
    name: 'math in a sequence diagram label',
    markdown: `\`\`\`mermaid\nsequenceDiagram\n participant A as Alice<img src=x ${handler}>$$$$\\\\text{a}$$$$\n A->>B: hi\n\`\`\``,
  },
];

async function open(page: Page, { markdown, title, settings }: Route) {
  await page.addInitScript(
    (entries) => entries.forEach(([key, value]) => localStorage.setItem(key, value)),
    [
      ['MD_DRAFT_BUFFER', JSON.stringify(markdown + '\n\nEND')],
      ['MD_DOC_TITLE', JSON.stringify(title ?? 'Untitled Document')],
      ['MD_STYLE_SETTINGS', JSON.stringify(settings ?? {})],
    ],
  );
  await page.goto('/');
  await expect(page.locator('.prose-preview').first()).toContainText('END', { timeout: 20_000 });
}

for (const route of ROUTES) {
  test(`no script runs: ${route.name}`, async ({ page }) => {
    await open(page, route);
    await page.getByTitle('Page Preview').click();
    await expect(page.getByText('Ready to Print')).toBeVisible({ timeout: 40_000 });
    await page.reload();
    await expect(page.locator('.prose-preview').first()).toContainText('END', { timeout: 20_000 });
    await page.getByRole('button', { name: 'Export', exact: true }).click();
    const done = page.getByText(/Print dialog opened|Please check the PDF/);
    // Some cases leave a broken image behind, which the export asks about first.
    const anyway = page.getByRole('button', { name: 'Export anyway' });
    await expect(done.or(anyway)).toBeVisible({ timeout: 40_000 });
    if (await anyway.isVisible()) await anyway.click();
    await expect(done).toBeVisible({ timeout: 40_000 });
    // Sequence diagrams load late, so a shorter wait can miss a script.
    await page.waitForTimeout(5000);
    expect(await page.evaluate(() => (window as any).__xss)).toBeUndefined();
  });
}

test('flowcharts and sequence diagrams still render', async ({ page }) => {
  await open(page, {
    name: '',
    markdown: '```mermaid\ngraph TD\nA["<b>bold</b>"]-->B\n```\n\n```mermaid\nsequenceDiagram\n A->>B: hello\n```',
  });
  await expect(page.locator('.prose-preview .mermaid-diagram svg')).toHaveCount(2, { timeout: 20_000 });
});

test('the document title is the title of the print page', async ({ page }) => {
  const title = 'Report <1> & "two"';
  await open(page, { name: '', markdown: 'text', title });
  await page.getByRole('button', { name: 'Export', exact: true }).click();
  await expect(page.getByText('Print dialog opened')).toBeVisible({ timeout: 40_000 });
  expect(await page.evaluate(() => document.querySelector<HTMLIFrameElement>('iframe[data-print-frame]')!.contentDocument!.title)).toBe(title);
});
