/**
 * @vitest-environment jsdom
 */
import { describe, it, expect } from 'vitest';
import {
  findTableRowContainer,
  findWholeTableSelection,
  findTableAnchor,
  findFirstOverflowingChild,
  findFirstOverflowingSiblingAfter,
  hasEarlierDataRow,
  shouldPushWholeTable,
  MIN_TABLE_FILL_HEIGHT_PX,
} from '../lib/pagedTableFillHandler';

function makeNormalizedTable(rowCount: number, withThead = true): HTMLTableElement {
  const table = document.createElement('table');
  if (withThead) {
    const thead = document.createElement('thead');
    const headRow = document.createElement('tr');
    headRow.innerHTML = '<th>h1</th>';
    thead.appendChild(headRow);
    table.appendChild(thead);
  }
  for (let i = 0; i < rowCount; i++) {
    const tbody = document.createElement('tbody');
    const tr = document.createElement('tr');
    tr.innerHTML = `<td>row${i}</td>`;
    tbody.appendChild(tr);
    table.appendChild(tbody);
  }
  document.body.appendChild(table);
  return table;
}

describe('findTableRowContainer', () => {
  it('finds the containing tbody and table from a deeply nested node', () => {
    const table = makeNormalizedTable(3);
    const td = table.querySelectorAll('td')[1];
    const textNode = td.firstChild!;

    const result = findTableRowContainer(textNode);
    expect(result).not.toBeNull();
    expect(result!.rowContainer.tagName).toBe('TBODY');
    expect(result!.table).toBe(table);
  });

  it('finds the containing thead when node is inside the header', () => {
    const table = makeNormalizedTable(2);
    const th = table.querySelector('th')!;

    const result = findTableRowContainer(th);
    expect(result).not.toBeNull();
    expect(result!.rowContainer.tagName).toBe('THEAD');
  });

  it('returns null when the node is not inside a table', () => {
    const div = document.createElement('div');
    div.textContent = 'not a table';
    document.body.appendChild(div);

    expect(findTableRowContainer(div)).toBeNull();
  });

  it('returns null for a null node', () => {
    expect(findTableRowContainer(null)).toBeNull();
  });
});

describe('hasEarlierDataRow', () => {
  it('returns false for the first data row after thead', () => {
    const table = makeNormalizedTable(3);
    const firstTbody = table.querySelectorAll('tbody')[0];

    expect(hasEarlierDataRow(table, firstTbody)).toBe(false);
  });

  it('returns true for a later data row', () => {
    const table = makeNormalizedTable(3);
    const thirdTbody = table.querySelectorAll('tbody')[2];

    expect(hasEarlierDataRow(table, thirdTbody)).toBe(true);
  });

  it('returns false for thead itself (nothing precedes it)', () => {
    const table = makeNormalizedTable(3);
    const thead = table.querySelector('thead')!;

    expect(hasEarlierDataRow(table, thead)).toBe(false);
  });

  it('returns false for the first row when there is no thead', () => {
    const table = makeNormalizedTable(2, false);
    const firstTbody = table.querySelectorAll('tbody')[0];

    expect(hasEarlierDataRow(table, firstTbody)).toBe(false);
  });

  it('returns false when rowContainer is null (whole table selected, nothing rendered yet)', () => {
    const table = makeNormalizedTable(3);
    expect(hasEarlierDataRow(table, null)).toBe(false);
  });
});

describe('findWholeTableSelection', () => {
  it('finds the table when it is the exact child selected by startOffset', () => {
    const parent = document.createElement('div');
    const before = document.createElement('p');
    const table = makeNormalizedTable(2);
    parent.appendChild(before);
    parent.appendChild(table);

    const result = findWholeTableSelection(parent, 1);
    expect(result).toBe(table);
  });

  it('returns null when the selected child is not a table', () => {
    const parent = document.createElement('div');
    const p = document.createElement('p');
    parent.appendChild(p);

    expect(findWholeTableSelection(parent, 0)).toBeNull();
  });

  it('returns null for a text node container', () => {
    const text = document.createTextNode('hello');
    expect(findWholeTableSelection(text, 0)).toBeNull();
  });

  it('returns null for a null container', () => {
    expect(findWholeTableSelection(null, 0)).toBeNull();
  });
});

describe('findTableAnchor', () => {
  it('prefers the row-container lookup when overflow lands inside a row', () => {
    const table = makeNormalizedTable(3);
    const td = table.querySelectorAll('td')[1];

    const result = findTableAnchor(td.firstChild, 0);
    expect(result).not.toBeNull();
    expect(result!.table).toBe(table);
    expect(result!.rowContainer?.tagName).toBe('TBODY');
  });

  it('falls back to whole-table selection when overflow selected the table directly', () => {
    const parent = document.createElement('div');
    const table = makeNormalizedTable(2);
    parent.appendChild(table);

    const result = findTableAnchor(parent, 0);
    expect(result).not.toBeNull();
    expect(result!.table).toBe(table);
    expect(result!.rowContainer).toBeNull();
  });

  it('returns null when overflow is unrelated to any table', () => {
    const div = document.createElement('div');
    div.textContent = 'plain text';
    document.body.appendChild(div);

    expect(findTableAnchor(div.firstChild, 0)).toBeNull();
  });
});

describe('findFirstOverflowingChild', () => {
  it('returns the first child whose bottom exceeds the bounds', () => {
    const table = makeNormalizedTable(3);
    const children = Array.from(table.children);
    // thead + 3 tbodies -> heights 20 each, bounds bottom = 45 -> thead(0-20) fits,
    // first tbody(20-40) fits, second tbody(40-60) overflows.
    const heights: Record<number, { top: number; bottom: number }> = {};
    children.forEach((_, i) => {
      heights[i] = { top: i * 20, bottom: (i + 1) * 20 };
    });
    const measure = (el: Element) => heights[children.indexOf(el)];

    const result = findFirstOverflowingChild(table, 45, measure);
    expect(result).toBe(children[2]);
  });

  it('returns null when every child fits', () => {
    const table = makeNormalizedTable(2);
    const measure = () => ({ bottom: 10 });

    expect(findFirstOverflowingChild(table, 1000, measure)).toBeNull();
  });
});

describe('findFirstOverflowingSiblingAfter', () => {
  it('returns the first sibling after the table whose bottom exceeds bounds when the table itself fits', () => {
    const parent = document.createElement('div');
    const table = makeNormalizedTable(2);
    const p1 = document.createElement('p');
    const p2 = document.createElement('p');
    parent.appendChild(table);
    parent.appendChild(p1);
    parent.appendChild(p2);

    const rects: Record<string, { bottom: number }> = {
      p1: { bottom: 100 },
      p2: { bottom: 200 },
    };
    const measure = (el: Element) => (el === p1 ? rects.p1 : rects.p2);

    const result = findFirstOverflowingSiblingAfter(table, 150, measure);
    expect(result).toBe(p2);
  });

  it('returns null when no later sibling overflows either', () => {
    const parent = document.createElement('div');
    const table = makeNormalizedTable(2);
    const p1 = document.createElement('p');
    parent.appendChild(table);
    parent.appendChild(p1);

    const measure = () => ({ bottom: 50 });

    expect(findFirstOverflowingSiblingAfter(table, 150, measure)).toBeNull();
  });

  it('returns null when the table has no next sibling', () => {
    const parent = document.createElement('div');
    const table = makeNormalizedTable(2);
    parent.appendChild(table);

    expect(findFirstOverflowingSiblingAfter(table, 150)).toBeNull();
  });
});

describe('shouldPushWholeTable', () => {
  it('pushes the whole table when available space is below the threshold', () => {
    expect(shouldPushWholeTable(100)).toBe(true);
    expect(shouldPushWholeTable(MIN_TABLE_FILL_HEIGHT_PX - 1)).toBe(true);
  });

  it('allows splitting when available space meets or exceeds the threshold', () => {
    expect(shouldPushWholeTable(MIN_TABLE_FILL_HEIGHT_PX)).toBe(false);
    expect(shouldPushWholeTable(300)).toBe(false);
  });

  it('respects a custom threshold', () => {
    expect(shouldPushWholeTable(100, 50)).toBe(false);
    expect(shouldPushWholeTable(40, 50)).toBe(true);
  });
});
