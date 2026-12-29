import { describe, expect, it } from 'vitest';
import { currentPage, fitScale, nextZoom } from '../lib/zoom';

const page = { width: 800, height: 1100 };

describe('fitScale', () => {
  it('fits the width without enlarging by default', () => {
    expect(fitScale('auto', { width: 400, height: 500 }, page)).toBe(0.5);
    expect(fitScale('auto', { width: 1600, height: 500 }, page)).toBe(1);
  });

  it('fits the width or the whole page', () => {
    expect(fitScale('width', { width: 1200, height: 550 }, page)).toBe(1.5);
    expect(fitScale('page', { width: 1200, height: 550 }, page)).toBe(0.5);
  });

  it('uses a chosen size as it is', () => {
    expect(fitScale(200, { width: 100, height: 100 }, page)).toBe(2);
  });
});

it('keeps a pinch between 50 and 200 percent', () => {
  expect(nextZoom(1, 1.234)).toBe(123);
  expect(nextZoom(1, 9)).toBe(200);
  expect(nextZoom(1, 0.1)).toBe(50);
});

it('names the page that fills most of the window', () => {
  const tops = [0, 1000, 2000];
  expect(currentPage(tops, 900, 0, 800)).toBe(0);
  expect(currentPage(tops, 900, 700, 800)).toBe(1);
  expect(currentPage(tops, 900, 2100, 800)).toBe(2);
});
