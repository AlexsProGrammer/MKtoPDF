/** Measures tables before pagination: fits wide ones to the page and notes each height. */
export const TALL_ROW_PX = 240;
/** Text smaller than this can hardly be read, so long words are broken instead. */
export const MIN_FIT_SCALE = 0.5;
const FIT_ATTEMPTS = 5;

/** Makes a too wide table smaller, and breaks words if that is not allowed or not enough. */
function fitWidth(table: HTMLTableElement, source: HTMLTableElement): void {
  const available = () => table.parentElement!.clientWidth;
  const width = () => table.getBoundingClientRect().width;
  const tooWide = () => width() > available() + 1;
  if (source.hasAttribute('data-fit-width')) {
    let scale = 1;
    for (let i = 0; i < FIT_ATTEMPTS && tooWide() && scale > MIN_FIT_SCALE; i++) {
      // A little less than the ratio, because borders do not shrink.
      scale = Math.max(MIN_FIT_SCALE, scale * (available() / width()) * 0.99);
      for (const t of [table, source]) t.style.setProperty('--md-table-fit', scale.toFixed(3));
    }
  }
  if (tooWide()) for (const t of [table, source]) t.classList.add('md-table-wrap');
}

/** Same column widths on every page, and top alignment for rows that may split. */
function freezeLayout(measured: HTMLTableElement, source: HTMLTableElement): void {
  const { width: tableWidth, height } = measured.getBoundingClientRect();
  if (!tableWidth) return;
  // Known before the table is laid out, when only some of its rows are on the page.
  source.setAttribute('data-height', String(Math.ceil(height)));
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
        // Inside a page, so that fonts and sizes from the style settings apply.
        const page = document.createElement('div');
        page.className = 'pagedjs_page';
        page.style.cssText = 'position:absolute;left:-10000px;top:0;visibility:hidden;';
        const host = document.createElement('div');
        host.className = 'pagedjs_page_content';
        host.style.cssText = 'width:min(var(--md-max-width, 900px), var(--md-export-content-width));max-width:none;columns:auto;';
        page.appendChild(host);
        document.body.appendChild(page);
        try {
          for (const block of blocks) {
            const copy = block.cloneNode(true) as Element;
            host.replaceChildren(copy);
            const src = block.matches('table') ? [block] : Array.from(block.querySelectorAll('table'));
            const cop = copy.matches('table') ? [copy] : Array.from(copy.querySelectorAll('table'));
            cop.forEach((t, i) => {
              fitWidth(t as HTMLTableElement, src[i] as HTMLTableElement);
              freezeLayout(t as HTMLTableElement, src[i] as HTMLTableElement);
            });
          }
        } finally { page.remove(); }
      }
    }
    registerHandlers(TableFitHandler);
  } catch (err) { console.warn('Failed to register PagedJS table fit handler:', err); registered = false; }
}
