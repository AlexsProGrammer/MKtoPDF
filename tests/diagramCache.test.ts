import { describe, expect, it } from 'vitest';
import { cachedDiagram, rememberDiagram } from '../lib/diagramCache';

describe('diagram cache', () => {
  it('gives a stored diagram a new ID everywhere', () => {
    rememberDiagram('a', 'mermaid-1', '<svg id="mermaid-1"><style>#mermaid-1 .x{}</style><path marker-end="url(#mermaid-1_end)"/></svg>');
    const svg = cachedDiagram('a', 'mermaid-2')!;
    expect(svg).not.toContain('mermaid-1');
    expect(svg).toContain('id="mermaid-2"');
    expect(svg).toContain('#mermaid-2 .x');
    expect(svg).toContain('url(#mermaid-2_end)');
  });

  it('keeps the newest 50', () => {
    for (let i = 0; i <= 50; i++) rememberDiagram(`d${i}`, `id${i}`, `<svg id="id${i}"/>`);
    expect(cachedDiagram('d0', 'n')).toBeUndefined();
    expect(cachedDiagram('d1', 'n')).toBeDefined();
    expect(cachedDiagram('d50', 'n')).toBeDefined();
  });
});
