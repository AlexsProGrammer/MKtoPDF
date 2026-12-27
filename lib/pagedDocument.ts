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
