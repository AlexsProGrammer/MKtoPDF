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
