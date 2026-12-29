const PX_PER_MM = 96 / 25.4;

/**
 * Gives each diagram its natural size, scaled down only if it is larger than the page area.
 * Returns the smallest scale used, 1 if nothing had to be made smaller.
 */
export function fitDiagrams(container: ParentNode, maxWidthMm: number, maxHeightMm: number): number {
  let smallest = 1;
  container.querySelectorAll<SVGSVGElement>('.mermaid-diagram > svg').forEach((svg) => {
    const [, , w, h] = (svg.getAttribute('viewBox') ?? '').split(/[\s,]+/).map(Number);
    if (!(w > 0 && h > 0)) return;
    const scale = Math.min(1, (maxWidthMm * PX_PER_MM) / w, (maxHeightMm * PX_PER_MM) / h);
    svg.setAttribute('width', String(w * scale));
    svg.setAttribute('height', String(h * scale));
    svg.style.maxWidth = 'none';
    smallest = Math.min(smallest, scale);
  });
  return smallest;
}
