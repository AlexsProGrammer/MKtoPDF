/**
 * Makes long tables split cleanly across pages, filling available space on
 * the current page before continuing on the next, instead of always being
 * pushed whole to the next page.
 *
 * Background / root cause:
 * `normalizeTablesForPagination` (lib/markdownEngine.ts) wraps each table
 * row in its own `<tbody>` so PagedJS's `break-inside: avoid` can apply
 * per-row (PagedJS only honors `break-inside: avoid` on the immediate
 * `TBODY`/`THEAD` parent of a row, never on `<tr>` itself). That works for
 * preventing mid-row splits, but it introduced a NEW bug: PagedJS's overflow
 * walker (`Layout.findOverflow` in node_modules/pagedjs/dist/paged.js) has a
 * generic "skip children of any break-inside:avoid element" optimization
 * that does not check whether *that specific element* is the one actually
 * overflowing. Since every row had `avoid`, the walker could skip straight
 * over the row that truly doesn't fit (and every row after it) without ever
 * recording a break point there — which is what caused whole tables (or
 * large parts of them) to be pushed entirely to the next page even when
 * plenty of the table's rows would have fit on the current page.
 *
 * Fix: stop relying on CSS `break-inside: avoid` for row cohesion
 * (see the CSS in hooks/useExport.ts / components/PagePreviewModal.tsx —
 * intentionally NOT set on tbody/thead). Instead, register a custom PagedJS
 * `Handler` using the public `onOverflow` hook to compute the correct break
 * point ourselves. Two distinct cases from PagedJS's default computation
 * need correcting:
 *
 * 1. The default overflow point lands *inside* a table row (a `<tbody>` or
 *    `<thead>`, when a row partially overflows and PagedJS descended into
 *    its cells). Move the break to the START of that row instead of the
 *    mid-row content it found.
 * 2. The default overflow point selects the *whole `<table>` element*
 *    directly (this happens when PagedJS's walker, visiting the table as a
 *    single container node, decides — for whatever reason — that it should
 *    be excluded as a unit, without ever checking whether some of its rows
 *    would actually fit). In this case we independently measure each of the
 *    table's row-containers (thead + each per-row tbody) against the page
 *    bounds ourselves to find exactly where the real split should be. If
 *    none of the table's own rows overflow, the table actually fits
 *    entirely — in that case the real overflow must be caused by content
 *    that comes *after* the table, so we look at the table's following
 *    siblings instead of pushing the (fitting) table itself.
 *
 * In both cases: if no earlier row of this table already rendered on the
 * current page, and the space remaining (from the table's own top to the
 * page's bottom bound) is less than MIN_TABLE_FILL_HEIGHT_PX, the entire
 * table (including its header) is pushed to the next page instead —
 * avoiding a barely-visible sliver of a table at the bottom of a page.
 * Otherwise the table starts now and fills however many rows fit.
 */

export const MIN_TABLE_FILL_HEIGHT_PX = 150;

function isDebugEnabled(): boolean {
  try {
    return window.localStorage.getItem('MKTOPDF_EXPORT_DEBUG') === '1';
  } catch {
    return false;
  }
}

function debugLog(message: string, payload?: unknown): void {
  if (!isDebugEnabled()) {
    return;
  }
  if (typeof payload === 'undefined') {
    console.debug(`[MKtoPDF pagedTableFill] ${message}`);
    return;
  }
  console.debug(`[MKtoPDF pagedTableFill] ${message}`, payload);
}

/**
 * Finds the nearest table row container (`<tbody>` or `<thead>`, per the
 * one-row-per-tbody structure from `normalizeTablesForPagination`) starting
 * from an arbitrary DOM node, and the `<table>` it belongs to.
 *
 * Pure DOM-structure logic (no geometry), exported for unit testing.
 */
export function findTableRowContainer(
  node: Node | null
): { rowContainer: Element; table: Element } | null {
  let element: Element | null = node && node.nodeType === 1 ? (node as Element) : node?.parentElement ?? null;
  if (!element || typeof element.closest !== 'function') {
    return null;
  }

  const rowContainer = element.closest('tbody, thead');
  if (!rowContainer) {
    return null;
  }

  const table = rowContainer.closest('table');
  if (!table) {
    return null;
  }

  return { rowContainer, table };
}

/**
 * Handles the case where PagedJS's default overflow computation selected an
 * entire `<table>` element directly (rather than descending into a specific
 * row) — i.e. `startContainer.childNodes[startOffset]` is itself a table.
 *
 * Pure DOM-structure logic, exported for unit testing.
 */
export function findWholeTableSelection(startContainer: Node | null, startOffset: number): Element | null {
  if (!startContainer || startContainer.nodeType !== 1) {
    return null;
  }

  const candidate = startContainer.childNodes[startOffset];
  if (candidate && candidate.nodeType === 1 && (candidate as Element).tagName === 'TABLE') {
    return candidate as Element;
  }

  return null;
}

/**
 * Resolves which `<table>` (and, if already known, which specific row
 * container) a computed overflow `Range` relates to — combining both the
 * "overflow lands inside a row" and "overflow selected the whole table"
 * cases into a single lookup.
 *
 * Pure DOM-structure logic, exported for unit testing.
 */
export function findTableAnchor(
  startContainer: Node | null,
  startOffset: number
): { table: Element; rowContainer: Element | null } | null {
  const insideRow = findTableRowContainer(startContainer);
  if (insideRow) {
    return { table: insideRow.table, rowContainer: insideRow.rowContainer };
  }

  const wholeTable = findWholeTableSelection(startContainer, startOffset);
  if (wholeTable) {
    return { table: wholeTable, rowContainer: null };
  }

  return null;
}

/**
 * Returns true if any table row (a `<tbody>` element — `<thead>` doesn't
 * count as a "data row") appears before `rowContainer` among `table`'s
 * direct children, i.e. whether the table has already placed at least one
 * data row on the current page. When `rowContainer` is `null` (the "whole
 * table was selected" case), nothing has rendered yet, so this is `false`.
 *
 * Pure DOM-structure logic, exported for unit testing.
 */
export function hasEarlierDataRow(table: Element, rowContainer: Element | null): boolean {
  if (!rowContainer) {
    return false;
  }

  const children = Array.from(table.children);
  const index = children.indexOf(rowContainer);
  if (index <= 0) {
    return false;
  }

  return children.slice(0, index).some((el) => el.tagName === 'TBODY');
}

/**
 * Decides whether a table that hasn't placed any data row on the current
 * page yet should be pushed whole to the next page, based on how much
 * vertical space remains.
 *
 * Pure logic, exported for unit testing.
 */
export function shouldPushWholeTable(availableSpacePx: number, minFillHeightPx = MIN_TABLE_FILL_HEIGHT_PX): boolean {
  return availableSpacePx < minFillHeightPx;
}

/**
 * Finds the first direct child of `table` (a `<thead>` or per-row
 * `<tbody>`) whose bottom edge exceeds `boundsBottom` — i.e. the first row
 * that doesn't fully fit. Used when PagedJS's default computation selected
 * the whole table without checking individual rows, so we determine the
 * correct split point ourselves.
 *
 * `measure` is injectable for unit testing (jsdom has no real layout).
 * Returns `null` if every child fits (defensive; should not normally
 * happen when this is called).
 *
 * Pure logic over an injected measurement function, exported for testing.
 */
export function findFirstOverflowingChild(
  table: Element,
  boundsBottom: number,
  measure: (el: Element) => { bottom: number } = (el) => el.getBoundingClientRect()
): Element | null {
  for (const child of Array.from(table.children)) {
    if (measure(child).bottom > boundsBottom) {
      return child;
    }
  }
  return null;
}

/**
 * Finds the first element *after* `table` (walking `nextElementSibling`)
 * whose bottom edge exceeds `boundsBottom`.
 *
 * Used when `findFirstOverflowingChild` finds that none of the table's own
 * rows overflow — which actually means the table fits entirely on the
 * page. In that case PagedJS's own overflow computation (which selected
 * the whole `<table>` as the anchor) must really be about content that
 * comes *after* the table, so we look there instead of blindly pushing the
 * (fitting) table itself.
 *
 * `measure` is injectable for unit testing (jsdom has no real layout).
 * Returns `null` if `table` has no next sibling, or if every sibling fits.
 *
 * Pure logic over an injected measurement function, exported for testing.
 */
export function findFirstOverflowingSiblingAfter(
  table: Element,
  boundsBottom: number,
  measure: (el: Element) => { bottom: number } = (el) => el.getBoundingClientRect()
): Element | null {
  let sibling = table.nextElementSibling;
  while (sibling) {
    if (measure(sibling).bottom > boundsBottom) {
      return sibling;
    }
    sibling = sibling.nextElementSibling;
  }
  return null;
}

let registered = false;

export async function ensureTableFillHandlerRegistered(): Promise<void> {
  if (registered) {
    return;
  }
  registered = true;

  try {
    const { Handler, registerHandlers } = await import('pagedjs/dist/paged.js');

    class TableFillHandler extends Handler {
      onOverflow(overflow: Range | undefined, rendered: HTMLElement, bounds: DOMRect) {
        if (!overflow) {
          return;
        }

        const anchor = findTableAnchor(overflow.startContainer, overflow.startOffset);
        if (!anchor) {
          return;
        }

        const { table } = anchor;
        let { rowContainer } = anchor;
        if (!rendered.contains(table)) {
          return;
        }

        const noEarlierRow = !hasEarlierDataRow(table, rowContainer);
        const tableRect = table.getBoundingClientRect();
        const wrapperRect = rendered.getBoundingClientRect();
        const availableSpace = bounds.bottom - tableRect.top;

        if (isDebugEnabled()) {
          const childRects = Array.from(table.children).map((child, i) => {
            const r = child.getBoundingClientRect();
            return `#${i} ${child.tagName} top=${r.top.toFixed(0)} bottom=${r.bottom.toFixed(0)} h=${r.height.toFixed(0)}`;
          });

          debugLog('table overflow detected', {
            hadRowContainer: !!rowContainer,
            noEarlierRow,
            tableTop: tableRect.top,
            tableBottom: tableRect.bottom,
            tableHeight: tableRect.height,
            boundsTop: bounds.top,
            boundsBottom: bounds.bottom,
            availableSpace,
            wrapperTop: wrapperRect.top,
            wrapperBottom: wrapperRect.bottom,
            childCount: table.children.length,
            children: childRects,
          });
        }

        let breakTarget: Element;

        if (noEarlierRow && shouldPushWholeTable(availableSpace)) {
          breakTarget = table;
          debugLog('pushing whole table to next page (below min fill height)', {
            availableSpace,
            minFillHeight: MIN_TABLE_FILL_HEIGHT_PX,
          });
        } else if (rowContainer) {
          breakTarget = rowContainer;
        } else {
          // Default computation selected the whole table without checking
          // individual rows — determine the real split point ourselves.
          const firstOverflowing = findFirstOverflowingChild(table, bounds.bottom);
          if (firstOverflowing) {
            breakTarget = firstOverflowing;
            debugLog('splitting table to fill available space', {
              availableSpace,
              breakTarget: (breakTarget as HTMLElement).tagName,
            });
          } else {
            // None of the table's rows individually exceed the page
            // bounds — meaning the table actually fits entirely. PagedJS's
            // own computation selecting the whole `<table>` as the anchor
            // must therefore really be about content that comes AFTER the
            // table, not the table itself. Pushing the whole (fitting)
            // table here would waste the rest of the page (the original
            // bug this fix addresses), so look for the real overflowing
            // element among the table's following siblings instead.
            const firstOverflowingSibling = findFirstOverflowingSiblingAfter(table, bounds.bottom);
            if (firstOverflowingSibling) {
              breakTarget = firstOverflowingSibling;
              debugLog('table fits — pushing only the overflowing content after it', {
                availableSpace,
                breakTarget: (breakTarget as HTMLElement).tagName,
              });
            } else {
              // Genuinely nothing after the table overflows either
              // (rare edge case, e.g. the table is the last content on the
              // page). IMPORTANT: do NOT return `null`/veto the overflow
              // here — that previously caused PagedJS's render loop to
              // conclude "nothing ever overflows", collapsing the entire
              // remaining document onto a single page. Fall back to the
              // table's own default (push the whole table), which is safe
              // even though not perfectly space-filling.
              debugLog('no overflow found in table or after it — falling back to default (push whole table)', {
                availableSpace,
              });
              breakTarget = table;
            }
          }
        }

        if (!rendered.lastChild) {
          return;
        }

        const range = document.createRange();
        range.selectNode(breakTarget);
        range.setEndAfter(rendered.lastChild);
        return range;
      }
    }

    registerHandlers(TableFillHandler);
  } catch (err) {
    console.warn('Failed to register PagedJS table fill handler:', err);
    registered = false;
  }
}
