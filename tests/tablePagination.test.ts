/**
 * @vitest-environment jsdom
 */
import { describe, it, expect } from 'vitest';
import { normalizeTablesForPagination, normalizeTableCellLineBreaks } from '../lib/markdownEngine';

function makeContainer(html: string): HTMLElement {
  const container = document.createElement('div');
  container.innerHTML = html;
  return container;
}

describe('normalizeTablesForPagination', () => {
  it('wraps each row of a multi-row tbody in its own tbody', () => {
    const container = makeContainer(`
      <table>
        <thead><tr><th>h1</th><th>h2</th></tr></thead>
        <tbody>
          <tr><td>a1</td><td>a2</td></tr>
          <tr><td>b1</td><td>b2</td></tr>
          <tr><td>c1</td><td>c2</td></tr>
        </tbody>
      </table>
    `);

    normalizeTablesForPagination(container);

    const table = container.querySelector('table')!;
    const tbodies = table.querySelectorAll(':scope > tbody');
    expect(tbodies.length).toBe(3);
    tbodies.forEach((tbody) => {
      expect(tbody.querySelectorAll(':scope > tr').length).toBe(1);
    });
  });

  it('preserves row order and cell content/attributes', () => {
    const container = makeContainer(`
      <table>
        <tbody>
          <tr data-row="1"><td>a1</td><td>a2</td></tr>
          <tr data-row="2"><td>b1</td><td>b2</td></tr>
        </tbody>
      </table>
    `);

    normalizeTablesForPagination(container);

    const rows = Array.from(container.querySelectorAll('tr'));
    expect(rows.map((r) => r.getAttribute('data-row'))).toEqual(['1', '2']);
    expect(rows[0].textContent).toBe('a1a2');
    expect(rows[1].textContent).toBe('b1b2');
  });

  it('leaves thead untouched', () => {
    const container = makeContainer(`
      <table>
        <thead><tr><th>h1</th><th>h2</th></tr></thead>
        <tbody>
          <tr><td>a1</td><td>a2</td></tr>
          <tr><td>b1</td><td>b2</td></tr>
        </tbody>
      </table>
    `);

    normalizeTablesForPagination(container);

    const theads = container.querySelectorAll('thead');
    expect(theads.length).toBe(1);
    expect(theads[0].querySelectorAll('tr').length).toBe(1);
  });

  it('is a no-op for a table with a single row', () => {
    const container = makeContainer(`
      <table>
        <tbody>
          <tr><td>only</td></tr>
        </tbody>
      </table>
    `);

    normalizeTablesForPagination(container);

    const table = container.querySelector('table')!;
    expect(table.querySelectorAll(':scope > tbody').length).toBe(1);
    expect(table.querySelectorAll('tr').length).toBe(1);
  });

  it('is safe to call on containers with no tables', () => {
    const container = makeContainer('<p>no tables here</p>');
    expect(() => normalizeTablesForPagination(container)).not.toThrow();
    expect(container.querySelector('table')).toBeNull();
  });

  it('handles multiple tables independently', () => {
    const container = makeContainer(`
      <table><tbody><tr><td>1a</td></tr><tr><td>1b</td></tr></tbody></table>
      <table><tbody><tr><td>2a</td></tr><tr><td>2b</td></tr><tr><td>2c</td></tr></tbody></table>
    `);

    normalizeTablesForPagination(container);

    const tables = container.querySelectorAll('table');
    expect(tables[0].querySelectorAll(':scope > tbody').length).toBe(2);
    expect(tables[1].querySelectorAll(':scope > tbody').length).toBe(3);
  });
});

describe('normalizeTableCellLineBreaks', () => {
  it('converts <br>-separated cell content into block-level lines', () => {
    const container = makeContainer(`
      <table><tbody><tr><td><code>a</code><br><code>b</code><br><code>c</code></td></tr></tbody></table>
    `);

    normalizeTableCellLineBreaks(container);

    const cell = container.querySelector('td')!;
    expect(cell.querySelector('br')).toBeNull();
    const lines = cell.querySelectorAll('.md-table-cell-line');
    expect(lines.length).toBe(3);
    expect(lines[0].textContent).toBe('a');
    expect(lines[1].textContent).toBe('b');
    expect(lines[2].textContent).toBe('c');
  });

  it('drops a trailing empty line caused by a trailing <br>', () => {
    const container = makeContainer(`
      <table><tbody><tr><td>a<br>b<br></td></tr></tbody></table>
    `);

    normalizeTableCellLineBreaks(container);

    const cell = container.querySelector('td')!;
    const lines = cell.querySelectorAll('.md-table-cell-line');
    expect(lines.length).toBe(2);
    expect(lines[1].textContent).toBe('b');
  });

  it('is a no-op for cells without <br>', () => {
    const container = makeContainer('<table><tbody><tr><td>plain</td></tr></tbody></table>');

    normalizeTableCellLineBreaks(container);

    const cell = container.querySelector('td')!;
    expect(cell.querySelectorAll('.md-table-cell-line').length).toBe(0);
    expect(cell.textContent).toBe('plain');
  });

  it('also normalizes <br> inside th header cells', () => {
    const container = makeContainer('<table><thead><tr><th>a<br>b</th></tr></thead><tbody><tr><td>x</td></tr></tbody></table>');

    normalizeTableCellLineBreaks(container);

    const th = container.querySelector('th')!;
    expect(th.querySelector('br')).toBeNull();
    expect(th.querySelectorAll('.md-table-cell-line').length).toBe(2);
  });
});

describe('normalizeTablesForPagination: groups and markers', () => {
  const rows = '<tr><td rowspan="2">g</td><td>1</td></tr><tr><td>2</td></tr><tr><td>g2</td><td>3</td></tr>';

  it('keeps rows joined by a rowspan in one tbody', () => {
    const container = makeContainer(`<table><tbody>${rows}</tbody></table>`);
    normalizeTablesForPagination(container);
    const bodies = container.querySelectorAll('tbody');
    expect(Array.from(bodies, (b) => b.rows.length)).toEqual([2, 1]);
  });

  it('marks even and last bodies with classes', () => {
    const container = makeContainer('<table><tbody><tr><td>1</td></tr><tr><td>2</td></tr><tr><td>3</td></tr></tbody></table>');
    normalizeTablesForPagination(container);
    const bodies = Array.from(container.querySelectorAll('tbody'));
    expect(bodies.map((b) => b.classList.contains('md-row-even'))).toEqual([false, true, false]);
    expect(bodies.map((b) => b.classList.contains('md-row-last'))).toEqual([false, false, true]);
  });

  it('marks the table for header repetition only when enabled', () => {
    const container = makeContainer('<table><tbody><tr><td>1</td></tr></tbody></table>');
    normalizeTablesForPagination(container);
    expect(container.querySelector('table')!.hasAttribute('data-repeat-header')).toBe(true);
    normalizeTablesForPagination(container, { tableRepeatHeader: false });
    expect(container.querySelector('table')!.hasAttribute('data-repeat-header')).toBe(false);
  });
});
