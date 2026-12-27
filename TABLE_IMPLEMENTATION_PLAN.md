# Table Implementation Plan

**Date:** 2026-12-27
**Based on:** [TABLE_AUDIT.md](TABLE_AUDIT.md) (issue numbers T1 to T10 refer to it)
**Status:** implemented in version 0.7.0. The checkboxes and code below are the plan as written; the code in the repo is the reference.

## 1. Goal

Tables look the same in Page Preview and in the PDF, fill the pages, and never lose content.

**Decisions made**

| Question | Decision |
|---|---|
| May rows split across pages? | Yes |
| Is the repeated header optional? | Yes, as a setting, on by default |

**Resulting table behaviour**

| Situation | Behaviour |
|---|---|
| Row up to 25% of the page height | Stays whole and moves to the next page. Splitting a two-line row would look untidy |
| Taller row | Splits between lines and continues on the next page |
| Less than 80 px left for a tall row | Moves to the next page first, then splits if needed |
| No data row fits below the table header | The table moves, together with any heading directly above it |
| Table continues on a new page | Header repeats if the setting is on, and column widths stay the same |
| Header taller than 30% of the page | Is not repeated |
| Table wider than the page | Shrinks in up to three steps |
| Quote or callout longer than a page | Splits like normal content |

## 2. Prototype results

| Check | Working tree today | Prototype |
|---|---|---|
| 80-document sweep from the audit | 53 passed | **78 passed**. The other 2 only have a page 59% and 67% full; nothing is lost |
| 63 further preview and export runs (tall rows, quotes, callouts, wide tables, rowspans, nested tables, 400 rows, rulers) | not run | **no lost content** |
| 8 real PDF files, text extracted | 150-row table: **12 of 152 IDs missing** | **0 missing** |
| Column width change between pages | up to 231 px without the fix | **0 px** |

The 12 missing IDs show that the bug is worse in the real PDF than the audit measured on screen (6 rows).

**Not covered by the prototype:** the setting's checkbox, the user-facing warnings, the browser test suite, and browsers other than Chrome.

## 3. Overview

| Phase | Content | Solves |
|---|---|---|
| 1 | Restore the PagedJS patch and clean the working tree | T3 |
| 2 | Prepare tables: rowspans, stripes, header marker | T8 |
| 3 | New pagination: header, row breaks, table width | T1, T2, T5, T7 |
| 4 | Connect preview and export to one shared module | T4, T6, T10 |
| 5 | Setting "Repeat table header" | new |
| 6 | Warn when content is missing | T9 |
| 7 | Tests | - |

**Phases 2 to 4 must be merged together.** Some of the changes make things worse on their own; for example, the new content root without the new row logic loses whole tables.

---

## Phase 1: Restore the patch and clean up

- [ ] Put this in `pnpm-workspace.yaml`. Keep the `allowBuilds` block there, and replace its placeholder texts with `true` or `false`:

  ```yaml
  overrides:
    '@codemirror/state': 6.5.4
    '@codemirror/view': 6.39.14
  patchedDependencies:
    pagedjs: patches/pagedjs.patch
  ```
- [ ] Remove the `pnpm` block from `package.json`.
- [ ] Run `git restore pnpm-lock.yaml`, then `pnpm install`.
- [ ] Do not commit the empty files `.bashrc`, `.zshrc`, `.gitconfig`, `.mcp.json`, `.vscode` and similar.

**Done when** this prints `1` or more, and `pnpm-lock.yaml` contains `patchedDependencies`:

```bash
grep -c "if (!node) { return; }" node_modules/pagedjs/dist/paged.js
```

## Phase 2: Prepare tables

**File:** `lib/markdownEngine.ts`

- [ ] Replace `normalizeTablesForPagination`. New: rows joined by a `rowspan` stay in one `<tbody>`, stripes are set as classes, and the table is marked if its header should repeat.

```ts
export function normalizeTablesForPagination(container: HTMLElement, repeatHeader = true): void {
  container.querySelectorAll('table').forEach((table) => {
    table.toggleAttribute('data-repeat-header', repeatHeader);

    table.querySelectorAll(':scope > tbody').forEach((tbody) => {
      const rows = Array.from(tbody.querySelectorAll<HTMLTableRowElement>(':scope > tr'));
      const groups: HTMLElement[] = [];
      let openUntil = 0; // first row index not covered by a rowspan of the current group
      rows.forEach((row, index) => {
        if (index >= openUntil) groups.push(document.createElement('tbody'));
        groups[groups.length - 1].appendChild(row);
        Array.from(row.cells).forEach((cell) => {
          const span = cell.rowSpan === 0 ? rows.length - index : cell.rowSpan;
          openUntil = Math.max(openUntil, index + span);
        });
        openUntil = Math.max(openUntil, index + 1);
      });
      if (groups.length) tbody.replaceWith(...groups);
    });

    const bodies = Array.from(table.querySelectorAll(':scope > tbody'));
    bodies.forEach((body, index) => body.classList.toggle('md-row-even', index % 2 === 1));
    bodies[bodies.length - 1]?.classList.add('md-row-last');
  });
}
```

- [ ] In `postProcessHtml`, call it with the setting:

  ```ts
  normalizeTablesForPagination(container, settings?.tableRepeatHeader ?? true);
  ```

**Why classes for stripes:** PagedJS evaluates `:nth-of-type` rules against the source document. After phase 4 the source no longer contains `.prose-preview`, so the old rules would stop matching.

**Done when** the 10 tests in `tests/tablePagination.test.ts` pass (they do with this code).

## Phase 3: New pagination logic

### 3.1 Repeat the header during layout

**File:** `lib/pagedTableHeaderHandler.ts` (replace). `renderNode` runs while the page is being filled, so the header height is counted and no row is pushed off the page.

```ts
/** Repeats a table header on continuation pages, during layout so its height is counted. */
export const MAX_REPEATED_HEADER_RATIO = 0.3;
let registered = false;
export async function ensureTableHeaderRepeatHandlerRegistered(): Promise<void> {
  if (registered) return;
  registered = true;
  try {
    const { Handler, registerHandlers } = await import('pagedjs/dist/paged.js');
    class TableHeaderRepeatHandler extends Handler {
      renderNode(clone: Node) {
        const el = clone.nodeType === 1 ? (clone as Element) : clone.parentElement;
        const table = el?.closest('table[data-split-from][data-repeat-header]');
        if (!table || table.querySelector(':scope > thead')) return;
        const ref = table.getAttribute('data-split-from');
        const thead = (this as any).chunker.source.querySelector(`[data-ref="${ref}"]`)?.querySelector(':scope > thead');
        if (!thead) return;
        const copy = thead.cloneNode(true) as HTMLElement;
        copy.setAttribute('data-repeated-header', '');
        [copy, ...Array.from(copy.querySelectorAll('[data-ref]'))].forEach((n) => n.removeAttribute('data-ref'));
        [copy, ...Array.from(copy.querySelectorAll('[id]'))].forEach((n) => n.removeAttribute('id'));
        table.insertBefore(copy, table.firstChild);
        const page = table.closest('.pagedjs_page_content');
        if (page && copy.getBoundingClientRect().height > page.getBoundingClientRect().height * MAX_REPEATED_HEADER_RATIO) {
          copy.remove(); table.removeAttribute('data-repeat-header');
        }
      }
    }
    registerHandlers(TableHeaderRepeatHandler);
  } catch (err) { console.warn('Failed to register PagedJS table header repeat handler:', err); registered = false; }
}
```

### 3.2 Decide where a table breaks

**File:** `lib/pagedTableFillHandler.ts` (replace). `decideRowBreak` contains the rules from section 1 and can be unit tested without a browser.

```ts
/** Decides where a table breaks when it does not fit on the current page. */
export const KEEP_ROW_WHOLE_RATIO = 0.25; // rows up to 25% of the page never split
export const MIN_SPLIT_SPACE_PX = 80;     // do not start a split row in less space

export interface RowBreakInput {
  rowHeight: number; pageHeight: number; spaceForRow: number;
  isFirstRow: boolean; canPushTable: boolean; isFirstOnPage: boolean;
}
export type RowBreak = 'push-table' | 'move-row' | 'split-row';

export function decideRowBreak(i: RowBreakInput): RowBreak {
  const keepWhole = i.rowHeight <= i.pageHeight * KEEP_ROW_WHOLE_RATIO || i.spaceForRow < MIN_SPLIT_SPACE_PX;
  if (!keepWhole) return 'split-row';
  if (i.isFirstRow && i.canPushTable) return 'push-table';
  return i.isFirstOnPage ? 'split-row' : 'move-row';
}

export function outermostTable(node: Node | null, root: Element): Element | null {
  let el: Element | null = node && node.nodeType === 1 ? (node as Element) : node?.parentElement ?? null;
  let found: Element | null = null;
  while (el && el !== root) { if (el.tagName === 'TABLE') found = el; el = el.parentElement; }
  return found;
}

/** The table plus any headings directly above it, so a heading never stays behind. */
export function withLeadingHeadings(table: Element): Element {
  let start = table;
  while (start.previousElementSibling && /^H[1-6]$/.test(start.previousElementSibling.tagName)) start = start.previousElementSibling;
  return start;
}

export function hasContentBefore(el: Element, root: Element): boolean {
  for (let n: Element | null = el; n && n !== root; n = n.parentElement) {
    for (let p = n.previousSibling; p; p = p.previousSibling) if (p.textContent?.trim() || (p.nodeType === 1 && (p as Element).querySelector('img,svg'))) return true;
  }
  return false;
}

const overflows = (el: Element, b: DOMRect) =>
  Array.from(el.getClientRects()).some((r) => r.height > 0 && (r.left >= b.right - 1 || r.bottom > b.bottom + 1));
const fullHeight = (el: Element) => Array.from(el.getClientRects()).reduce((h, r) => h + r.height, 0);

let registered = false;
export async function ensureTableFillHandlerRegistered(): Promise<void> {
  if (registered) return;
  registered = true;
  try {
    const { Handler, registerHandlers } = await import('pagedjs/dist/paged.js');
    class TableFillHandler extends Handler {
      onOverflow(overflow: Range | undefined, rendered: HTMLElement, bounds: DOMRect) {
        if (!overflow || !rendered.lastChild) return;
        const start = overflow.startContainer.childNodes[overflow.startOffset] ?? overflow.startContainer;
        const table = outermostTable(start, rendered);
        if (!table) return;
        const groups = Array.from(table.children).filter((c) => c.tagName !== 'THEAD' && c.tagName !== 'CAPTION' && c.tagName !== 'COLGROUP');
        const row = groups.find((g) => overflows(g, bounds));
        if (!row) return;
        const first = row.getClientRects()[0];
        const startsHere = first.left < bounds.right - 1;
        const pushFrom = withLeadingHeadings(table);
        const decision = decideRowBreak({
          rowHeight: fullHeight(row), pageHeight: bounds.height,
          spaceForRow: startsHere ? bounds.bottom - first.top : 0,
          isFirstRow: groups[0] === row && !table.hasAttribute('data-split-from'),
          canPushTable: hasContentBefore(pushFrom, rendered),
          isFirstOnPage: groups[0] === row && !hasContentBefore(table, rendered),
        });
        if (decision === 'split-row') return;
        const range = document.createRange();
        range.selectNode(decision === 'push-table' ? pushFrom : row);
        range.setEndAfter(rendered.lastChild);
        return range;
      }
    }
    registerHandlers(TableFillHandler);
  } catch (err) { console.warn('Failed to register PagedJS table fill handler:', err); registered = false; }
}
```

While a page is being laid out, overflowing content flows into a hidden column to the right. That is why `overflows` checks the right edge as well as the bottom.

### 3.3 Fit wide tables and keep column widths stable

**File:** `lib/pagedTableFitHandler.ts` (new). It measures each table once at page width before pagination, shrinks it if needed, and fixes its column widths.

```ts
/** Shrinks tables that are wider than the page, before pagination starts. */
export const FIT_CLASSES = ['md-table-fit-1', 'md-table-fit-2', 'md-table-fit-3'];
export const TALL_ROW_PX = 240;

/** Same column widths on every page, and top alignment for rows that may split. */
function freezeLayout(measured: HTMLTableElement, source: HTMLTableElement): void {
  const tableWidth = measured.getBoundingClientRect().width;
  if (!tableWidth) return;
  Array.from(measured.rows).forEach((row, r) => {
    const target = source.rows[r];
    if (row.getBoundingClientRect().height > TALL_ROW_PX) target.classList.add('md-row-tall');
    Array.from(row.cells).forEach((cell, c) => {
      target.cells[c].style.width = `${((cell.getBoundingClientRect().width / tableWidth) * 100).toFixed(3)}%`;
    });
  });
}

let registered = false;
export async function ensureTableFitHandlerRegistered(): Promise<void> {
  if (registered) return;
  registered = true;
  try {
    const { Handler, registerHandlers } = await import('pagedjs/dist/paged.js');
    class TableFitHandler extends Handler {
      async afterParsed(parsed: ParentNode) {
        const blocks = Array.from(parsed.children).filter((c) => c.matches('table') || c.querySelector('table'));
        if (!blocks.length) return;
        await document.fonts?.ready;
        const host = document.createElement('div');
        host.className = 'pagedjs_page_content';
        host.style.cssText = 'position:absolute;left:-10000px;top:0;visibility:hidden;width:var(--md-export-content-width);max-width:none;';
        document.body.appendChild(host);
        try {
          for (const block of blocks) {
            const copy = block.cloneNode(true) as Element;
            host.replaceChildren(copy);
            const src = block.matches('table') ? [block] : Array.from(block.querySelectorAll('table'));
            const cop = copy.matches('table') ? [copy] : Array.from(copy.querySelectorAll('table'));
            cop.forEach((t, i) => {
              const tooWide = () => t.getBoundingClientRect().width > (t.parentElement!.clientWidth || host.clientWidth) + 1;
              for (const cls of FIT_CLASSES) { if (!tooWide()) break; t.classList.add(cls); src[i].classList.add(cls); }
              freezeLayout(t as HTMLTableElement, src[i] as HTMLTableElement);
            });
          }
        } finally { host.remove(); }
      }
    }
    registerHandlers(TableFitHandler);
  } catch (err) { console.warn('Failed to register PagedJS table fit handler:', err); registered = false; }
}
```

## Phase 4: One shared module for preview and export

### 4.1 New file `lib/pagedDocument.ts`

```ts
/** Shared between Page Preview and PDF export so both paginate identically. */
import { ensureTableFillHandlerRegistered } from './pagedTableFillHandler';
import { ensureTableFitHandlerRegistered } from './pagedTableFitHandler';
import { ensureTableHeaderRepeatHandlerRegistered } from './pagedTableHeaderHandler';

export async function registerTableHandlers(): Promise<void> {
  await ensureTableFitHandlerRegistered();
  await ensureTableHeaderRepeatHandlerRegistered();
  await ensureTableFillHandlerRegistered();
}

/** PagedJS must not get a wrapper element as root: it has no data-ref and breaks lookups. */
export function toPagedContent(wrapper: HTMLElement): DocumentFragment {
  const fragment = document.createDocumentFragment();
  fragment.append(...Array.from(wrapper.childNodes));
  return fragment;
}

export const PAGED_TABLE_CSS = `
  :is(.prose-preview, .pagedjs_page_content) tbody.md-row-last td { border-bottom: none; }
  :is(.prose-preview, .pagedjs_page_content) tbody.md-row-even td { background-color: var(--md-table-stripe-bg, #fafbfc); }
  .pagedjs_page_content table.md-table-fit-1 { font-size: 0.85em; }
  .pagedjs_page_content table.md-table-fit-1 :is(th, td) { padding: 6px 8px; }
  .pagedjs_page_content table.md-table-fit-2 { font-size: 0.7em; }
  .pagedjs_page_content table.md-table-fit-2 :is(th, td) { padding: 4px 5px; letter-spacing: 0; }
  .pagedjs_page_content table.md-table-fit-3 { table-layout: fixed; }
  .pagedjs_page_content table.md-table-fit-3 :is(th, td) { overflow-wrap: anywhere; overflow: clip; }
  .pagedjs_page_content tr.md-row-tall > td { vertical-align: top; }
  .pagedjs_page_content .callout { overflow: clip; }
`;

export interface PaginationReport { missing: number; clipped: number; }

/** Finds source text that is absent from the pages, or lies outside the visible page area. */
export function checkPagination(source: ParentNode, pagesRoot: ParentNode): PaginationReport {
  const strip = (s: string | null | undefined) => (s ?? '').replace(/[\s\u2011\u00ad]+/g, '');
  let clipped = 0; let shown = 0;
  pagesRoot.querySelectorAll('.pagedjs_page_content').forEach((area) => {
    const a = area.getBoundingClientRect();
    const walker = document.createTreeWalker(area, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const text = strip(n.textContent); const parent = n.parentElement!;
      if (!text || parent.closest('[data-repeated-header]')) continue;
      shown += text.length;
      if (parent.closest('.katex, svg, pre')) continue;
      const range = document.createRange(); range.selectNodeContents(n);
      const r = range.getBoundingClientRect();
      if (r.height > 0 && (r.bottom > a.bottom + 4 || r.left >= a.right)) clipped += 1;
    }
  });
  const expected = strip((source as any).textContent).length;
  return { missing: Math.max(0, expected - shown), clipped };
}
```

### 4.2 Change both `components/PagePreviewModal.tsx` and `hooks/useExport.ts`

- [ ] Call `registerTableHandlers()` instead of the two `ensure...Registered()` functions.
- [ ] Pass `toPagedContent(wrapper)` to `previewer.preview(...)`, in the retry as well.
- [ ] Insert `${PAGED_TABLE_CSS}` in the table CSS, and delete these rules:
  - `tbody:last-of-type td`
  - `tbody:nth-of-type(even) td`
  - `break-inside: avoid` on `tbody` and `thead`
  - `blockquote { page-break-inside: avoid; }`
- [ ] Delete `patchPagedJSPreviewer` and its calls. It never ran (T4).

**Preview only**
- [ ] Clone `contentWrapper` *before* the first `preview()` call and use the clone for the retry. `toPagedContent` empties the wrapper, so cloning later would give a blank page.

**Export only**
- [ ] Delete `appendPagedJSSentinel` and its call. It caused the empty last page. Documents ending in a ruler (`---`) still export correctly without it.

**Done when** a heading followed by 60 rows shows every row in preview and PDF, with striped rows.

## Phase 5: Setting "Repeat table header"

- [ ] `lib/styleSettings.ts`: add `tableRepeatHeader: boolean` to `StyleSettings` and `tableRepeatHeader: true` to the defaults. Users with saved settings get the default automatically, because `App.tsx` merges the two.
- [ ] `components/StylesModal.tsx`, *Tables* section of the Colors tab: add a checkbox in the style of the existing code block options.
  - Label: **Repeat table header on every page**
  - Help text: *Shows the column names again when a table continues on a new page.*
- [ ] `components/StylesModal.tsx`, reset function: reset it together with the table colours.

**Done when** switching it changes both preview and PDF, and it survives a page reload.

## Phase 6: Never lose content silently

- [ ] After pagination, call `checkPagination(previewer.chunker.source, pagesRoot)`. In the export, do this before `hiddenRenderTarget.innerHTML` is read.
- [ ] If `missing` or `clipped` is above 0:
  - **Preview:** show a yellow notice, "Some content may not fit on the page", instead of "Ready to Print".
  - **Export:** show a warning toast and still open the print dialog.
- [ ] If the preview fails, show an error message with a retry button instead of a blank page.

The check gave no false alarm in the 63 further runs, and it reported the lost rows when the old header code was put back. It skips clipping checks for formulas, diagrams and code blocks.

## Phase 7: Tests

**Unit tests (Vitest)**
- [ ] `tests/pagedTableFillHandler.test.ts`: replace. All 24 tests cover functions that no longer exist. Test `decideRowBreak`, `outermostTable`, `withLeadingHeadings` and `hasContentBefore`.
- [ ] `tests/tablePagination.test.ts`: add rowspan groups, stripe classes, and the header marker on and off.
- [ ] `tests/pagedTableRowLoss.test.ts`: delete. It cannot test pagination, because jsdom has no layout.

**Browser tests (Playwright, new dev dependency)**

Give every row an ID such as `R001`, and check that each is visible inside a page. Run each case in preview and export:

- [ ] 60 and 400 rows
- [ ] First row, and a middle row, with 60 lines
- [ ] 0 to 20 paragraphs before a heading and table, so the table starts at different heights
- [ ] Heading and table in landscape
- [ ] 60 rows in a quote, 40 rows in a callout
- [ ] 14 columns with long words
- [ ] Rowspan across 3 rows and across 40 rows
- [ ] Repeated header switched off
- [ ] Document ending in `---`, which must not add an empty page
- [ ] One real PDF, with the IDs checked in its extracted text

---

## 4. Final check by hand

- [ ] Open the document that first showed the problem, in portrait and landscape.
- [ ] Compare preview and PDF: same page count, same breaks.
- [ ] Check the PDF in Firefox too, since it was not tested.
- [ ] Update `changelog.md`.

## 5. Known limits

- **Very wide tables stay hard to read.** With 14 columns in portrait, long words break in the middle. Landscape is the better choice there.
- **Unbreakable content**, such as a long formula in a very narrow column, can still be cut off at the cell edge.
- **Tall rows with several tall cells:** if an earlier cell already runs past the page end, PagedJS moves the cells after it to the next page completely. Nothing is lost, but the first part can look empty.
- **PagedJS is pinned to 0.4.3.** The handlers rely on its internal behaviour, so rerun the browser tests before upgrading.
