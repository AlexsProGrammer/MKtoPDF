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
