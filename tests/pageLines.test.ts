import { describe, expect, it } from 'vitest';
import { computePageBreaks } from '../lib/pageLines';

describe('computePageBreaks', () => {
  it('splits into pages of equal height', () => {
    expect(computePageBreaks(250, 100)).toEqual([100, 200]);
    expect(computePageBreaks(100, 100)).toEqual([]);
  });

  it('starts a new page at an explicit break', () => {
    expect(computePageBreaks(250, 100, [30])).toEqual([30, 130, 230]);
  });

  it('moves an element that would be cut to the next page', () => {
    expect(computePageBreaks(250, 100, [], [{ top: 80, bottom: 130 }])).toEqual([80, 180]);
  });

  it('cuts an element that is taller than a page', () => {
    expect(computePageBreaks(250, 100, [], [{ top: 0, bottom: 250 }])).toEqual([100, 200]);
  });
});
