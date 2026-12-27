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
