/**
 * @vitest-environment jsdom
 */
import { describe, it, expect } from 'vitest';
import {
  KEEP_ROW_WHOLE_RATIO,
  MIN_SPLIT_SPACE_PX,
  RowBreakInput,
  decideRowBreak,
  hasContentBefore,
  outermostTable,
  withLeadingHeadings,
} from '../lib/pagedTableFillHandler';

const PAGE = 1000;
const input = (over: Partial<RowBreakInput>): RowBreakInput => ({
  rowHeight: 40,
  pageHeight: PAGE,
  spaceForRow: 500,
  isFirstRow: false,
  canPushTable: true,
  isFirstOnPage: false,
  ...over,
});

const root = (html: string) => {
  const el = document.createElement('div');
  el.innerHTML = html;
  return el;
};

describe('decideRowBreak', () => {
  it('moves a short row to the next page', () => {
    expect(decideRowBreak(input({}))).toBe('move-row');
    expect(decideRowBreak(input({ rowHeight: PAGE * KEEP_ROW_WHOLE_RATIO }))).toBe('move-row');
  });

  it('splits a tall row', () => {
    expect(decideRowBreak(input({ rowHeight: PAGE * KEEP_ROW_WHOLE_RATIO + 1 }))).toBe('split-row');
  });

  it('does not start a split row in very little space', () => {
    expect(decideRowBreak(input({ rowHeight: 900, spaceForRow: MIN_SPLIT_SPACE_PX - 1 }))).toBe('move-row');
  });

  it('moves the whole table when not even the first row fits', () => {
    expect(decideRowBreak(input({ isFirstRow: true }))).toBe('push-table');
  });

  it('splits instead of looping when the row is already first on the page', () => {
    expect(decideRowBreak(input({ isFirstRow: true, canPushTable: false, isFirstOnPage: true }))).toBe('split-row');
  });
});

describe('outermostTable', () => {
  it('returns the outer table for a node in a nested table', () => {
    const el = root('<table id="outer"><tbody><tr><td><table><tbody><tr><td>x</td></tr></tbody></table></td></tr></tbody></table>');
    const text = el.querySelectorAll('td')[1].firstChild;
    expect(outermostTable(text, el)?.id).toBe('outer');
  });

  it('returns null outside tables', () => {
    const el = root('<p>x</p>');
    expect(outermostTable(el.querySelector('p'), el)).toBeNull();
  });
});

describe('withLeadingHeadings', () => {
  it('includes all headings directly above the table', () => {
    const el = root('<p>a</p><h1>one</h1><h2>two</h2><table></table>');
    expect(withLeadingHeadings(el.querySelector('table')!).tagName).toBe('H1');
  });

  it('stops at other content', () => {
    const el = root('<h1>one</h1><p>a</p><table></table>');
    expect(withLeadingHeadings(el.querySelector('table')!).tagName).toBe('TABLE');
  });
});

describe('hasContentBefore', () => {
  it('is true when text or an image precedes the element', () => {
    const text = root('<p>a</p><table></table>');
    const image = root('<div><img></div><table></table>');
    expect(hasContentBefore(text.querySelector('table')!, text)).toBe(true);
    expect(hasContentBefore(image.querySelector('table')!, image)).toBe(true);
  });

  it('is false for the first element', () => {
    const el = root('  <div></div><table></table>');
    expect(hasContentBefore(el.querySelector('table')!, el)).toBe(false);
  });
});
