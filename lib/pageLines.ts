export interface Span { top: number; bottom: number }

/**
 * Where pages would end, in pixels from the top of the document. `forced` are explicit
 * page breaks, `unbreakable` are elements that move to the next page instead of being cut.
 */
export function computePageBreaks(height: number, pageHeight: number, forced: number[] = [], unbreakable: Span[] = []): number[] {
  const breaks: number[] = [];
  const sorted = [...forced].sort((a, b) => a - b);
  let start = 0;
  while (pageHeight > 0 && start < height) {
    let end = start + pageHeight;
    const explicit = sorted.find((y) => y > start && y < end);
    if (explicit !== undefined) {
      end = explicit;
    } else {
      if (end >= height) break;
      // An element that starts at the top of the page has to be cut.
      const cut = unbreakable.filter((span) => span.top > start && span.top < end && span.bottom > end);
      if (cut.length) end = Math.min(...cut.map((span) => span.top));
    }
    breaks.push(end);
    start = end;
  }
  return breaks;
}
