/**
 * Repeats a table's `<thead>` at the top of each continuation page when the
 * table splits across pages during PagedJS pagination.
 *
 * PagedJS 0.4.3 has no built-in support for this (`rebuildAncestors` only
 * clones the ancestor chain of the break point — `<table>` + `<tbody>` —
 * never a sibling `<thead>`). This module registers a custom PagedJS
 * `Handler` (its public plugin API) that runs after each page is laid out,
 * finds any table that was split onto this page (marked by PagedJS with
 * `data-split-from="<original data-ref>"`), and — if it doesn't already
 * have a `<thead>` — clones the original table's `<thead>` and prepends it.
 *
 * `registerHandlers` mutates a module-level array shared by every
 * `Previewer` instance created from the same `pagedjs` module, so this must
 * only be called once for the app's lifetime; `ensureTableHeaderRepeatHandlerRegistered`
 * guards against duplicate registration (which would duplicate the header).
 */

let registered = false;

export async function ensureTableHeaderRepeatHandlerRegistered(): Promise<void> {
  if (registered) {
    return;
  }
  registered = true;

  try {
    const { Handler, registerHandlers } = await import('pagedjs/dist/paged.js');

    class TableHeaderRepeatHandler extends Handler {
      afterPageLayout(pageElement: HTMLElement, _page: unknown, _breakToken: unknown, chunker: any) {
        const splitTables = pageElement.querySelectorAll('table[data-split-from]');

        splitTables.forEach((table) => {
          if (table.querySelector(':scope > thead')) {
            return;
          }

          const originalRef = table.getAttribute('data-split-from');
          if (!originalRef || !chunker?.source?.querySelector) {
            return;
          }

          const originalTable = chunker.source.querySelector(`[data-ref="${originalRef}"]`);
          const originalThead = originalTable?.querySelector(':scope > thead');
          if (!originalThead) {
            return;
          }

          const clonedThead = originalThead.cloneNode(true) as HTMLElement;
          table.insertBefore(clonedThead, table.firstChild);
        });
      }
    }

    registerHandlers(TableHeaderRepeatHandler);
  } catch (err) {
    // Non-fatal: pagination still works without a repeating header, just
    // without this cosmetic enhancement.
    console.warn('Failed to register PagedJS table header repeat handler:', err);
    registered = false;
  }
}
