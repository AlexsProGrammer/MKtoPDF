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

/** Borders and padding that follow the last row once the table is cut there. */
function spaceBelowRows(table: Element, root: Element): number {
  let sum = 0;
  for (let el: Element | null = table; el && el !== root; el = el.parentElement) {
    const style = getComputedStyle(el);
    sum += (parseFloat(style.paddingBottom) || 0) + (parseFloat(style.borderBottomWidth) || 0);
  }
  return sum;
}

const outside = (el: Element | Range, b: DOMRect, limit: number) =>
  Array.from(el.getClientRects()).some((r) => r.height > 0 && (r.left >= b.right - 1 || r.bottom > limit));
const fullHeight = (el: Element) => Array.from(el.getClientRects()).reduce((h, r) => h + r.height, 0);

/**
 * Where to split a row: before the first word that leaves no room for the padding and border of its
 * cell. Cells are searched in order, as everything after the cut moves to the next page.
 */
function findCut(row: Element, bounds: DOMRect, limit: number): Range | null {
  const range = document.createRange();
  const walker = document.createTreeWalker(row, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode() as Text | null; node; node = walker.nextNode() as Text | null) {
    const cell = node.parentElement!.closest('td, th');
    if (!cell) continue;
    const style = getComputedStyle(cell);
    const room = limit - (parseFloat(style.paddingBottom) || 0) - (parseFloat(style.borderBottomWidth) || 0);
    for (const word of node.data.matchAll(/\S+/g)) {
      range.setStart(node, word.index);
      range.setEnd(node, word.index + word[0].length);
      if (!outside(range, bounds, room)) continue;
      range.setStart(node, word.index);
      // Before the whole line or element, so that no empty one stays behind.
      let start: Node = node;
      if (!node.data.slice(0, word.index).trim()) {
        while (start.parentElement !== cell && !start.previousSibling) start = start.parentElement!;
        range.setStartBefore(start);
      }
      return range;
    }
  }
  return null;
}

const rowGroups = (table: Element) =>
  Array.from(table.children).filter((c) => !['THEAD', 'CAPTION', 'COLGROUP'].includes(c.tagName));

/**
 * The first row that cannot stay on the page, if it is not after the place Paged.js breaks at.
 * Paged.js only sees what is outside the page now. A row that just fits now is pushed off it by
 * the browser, and lost, as soon as the rows after it are removed and the table ends there.
 */
function findRow(overflow: Range, rendered: HTMLElement, bounds: DOMRect) {
  for (const table of Array.from(rendered.querySelectorAll('table'))) {
    if (table.parentElement!.closest('table')) continue;
    // One pixel spare, as the browser rounds differently from what it reports.
    const limit = bounds.bottom - spaceBelowRows(table, rendered) - 1;
    const groups = rowGroups(table);
    const head = table.querySelector(':scope > thead');
    const row = (head ? [head, ...groups] : groups).find((g) => outside(g, bounds, limit));
    if (!row) continue;
    const range = document.createRange();
    range.selectNode(row);
    if (range.compareBoundaryPoints(Range.START_TO_START, overflow) > 0) return null;
    return { table, groups, row, limit, inHead: row === head, breaksInRow: range.compareBoundaryPoints(Range.START_TO_END, overflow) > 0 };
  }
  return null;
}

let registered = false;
export async function ensureTableFillHandlerRegistered(): Promise<void> {
  if (registered) return;
  registered = true;
  try {
    const { Handler, registerHandlers } = await import('pagedjs/dist/paged.js');
    class TableFillHandler extends Handler {
      onOverflow(overflow: Range | undefined, rendered: HTMLElement, bounds: DOMRect) {
        if (!overflow || !rendered.lastChild) return;
        const found = findRow(overflow, rendered, bounds);
        if (!found) return;
        const { table, groups, row, limit, breaksInRow, inHead } = found;
        const first = row.getClientRects()[0];
        const startsHere = first.left < bounds.right - 1;
        const pushFrom = withLeadingHeadings(table);
        const continued = table.hasAttribute('data-split-from');
        const canPushTable = !continued && hasContentBefore(pushFrom, rendered);

        // A header is never cut: the table starts on the next page. With no room to move it, leave it.
        if (inHead && !canPushTable) return;
        const spaceForRow = startsHere ? limit - first.top : 0;
        let decision = inHead ? 'push-table' : decideRowBreak({
          rowHeight: fullHeight(row), pageHeight: bounds.height, spaceForRow,
          isFirstRow: groups[0] === row && !continued,
          canPushTable,
          isFirstOnPage: groups[0] === row && !hasContentBefore(table, rendered),
        });
        if (canPushTable && !inHead) {
          // The height of the rows that would stay, with the upper part of a row that is split.
          const above = groups[groups.indexOf(row) - 1];
          const rows = above ? above.getBoundingClientRect().bottom - groups[0].getBoundingClientRect().top : 0;
          const staying = rows + (decision === 'split-row' ? spaceForRow : 0);
          if (movesWhole(table, pushFrom, bounds, staying)) decision = 'push-table';
        }
        const range = document.createRange();
        range.selectNode(decision === 'push-table' ? pushFrom : row);
        if (decision === 'split-row') {
          // Paged.js may break too late, or after the row, so the place is chosen here if needed.
          const cut = findCut(row, bounds, limit);
          if (cut && cut.compareBoundaryPoints(Range.START_TO_START, overflow) < 0) range.setStart(cut.startContainer, cut.startOffset);
          else if (breaksInRow || (groups[0] === row && !hasContentBefore(table, rendered))) return;
        }
        range.setEndAfter(rendered.lastChild);
        return range;
      }
    }
    registerHandlers(TableFillHandler);
  } catch (err) { console.warn('Failed to register PagedJS table fill handler:', err); registered = false; }
}

/**
 * True if a table that fits on a page, together with its headings, is to start on the next one
 * instead of being split. `staying` is the height of the rows that would stay on this page.
 */
function movesWhole(table: Element, start: Element, bounds: DOMRect, staying: number): boolean {
  const mode = table.getAttribute('data-split-short');
  if (mode !== 'never' && mode !== 'half') return false;
  const headings = table.getBoundingClientRect().top - start.getBoundingClientRect().top;
  const height = Number(table.getAttribute('data-height'));
  if (headings + height > bounds.height) return false;
  const header = table.querySelector(':scope > thead')?.getBoundingClientRect().height ?? 0;
  return mode === 'never' || staying <= (height - header) / 2;
}
