/** Finished diagrams by their source text, so that a diagram is drawn only once. */
const MAX_DIAGRAMS = 50;

const cache = new Map<string, { id: string; svg: string }>();

/** The stored diagram with `newId` in place of its old ID, which is also used in styles and arrows. */
export function cachedDiagram(source: string, newId: string): string | undefined {
  const entry = cache.get(source);
  return entry?.svg.replaceAll(entry.id, newId);
}

export function rememberDiagram(source: string, id: string, svg: string): void {
  cache.delete(source);
  cache.set(source, { id, svg });
  // A Map keeps the order of insertion, so the first entry is the oldest.
  if (cache.size > MAX_DIAGRAMS) cache.delete(cache.keys().next().value!);
}
