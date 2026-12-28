/**
 * @vitest-environment jsdom
 */
import { describe, expect, it } from 'vitest';
import { fitDiagrams } from '../lib/fitDiagrams';

const PX = 96 / 25.4;

function fit(viewBox: string | null) {
  const root = document.createElement('div');
  root.innerHTML = `<div class="mermaid-diagram"><svg width="100%" style="max-width: 50px"${viewBox ? ` viewBox="${viewBox}"` : ''}></svg></div>`;
  const svg = root.querySelector('svg')!;
  const scale = fitDiagrams(root, 100, 200);
  return { scale, width: Number(svg.getAttribute('width')), height: Number(svg.getAttribute('height')), svg };
}

describe('fitDiagrams', () => {
  it('keeps the natural size of a small diagram', () => {
    const { scale, width, height, svg } = fit('0 0 120 80');
    expect([scale, width, height]).toEqual([1, 120, 80]);
    expect(svg.style.maxWidth).toBe('none');
  });

  it('shrinks a diagram that is too wide', () => {
    const { scale, width, height } = fit(`0 0 ${200 * PX} ${50 * PX}`);
    expect(scale).toBeCloseTo(0.5);
    expect(width).toBeCloseTo(100 * PX);
    expect(height).toBeCloseTo(25 * PX);
  });

  it('shrinks a diagram that is too high', () => {
    const { scale, width, height } = fit(`-8 -8 ${50 * PX} ${800 * PX}`);
    expect(scale).toBeCloseTo(0.25);
    expect(width).toBeCloseTo(12.5 * PX);
    expect(height).toBeCloseTo(200 * PX);
  });

  it('leaves a diagram without a viewBox alone', () => {
    const { scale, svg } = fit(null);
    expect(scale).toBe(1);
    expect(svg.getAttribute('width')).toBe('100%');
  });
});
