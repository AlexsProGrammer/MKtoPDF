/** Where the cursor is. Kept outside React state, so that moving it redraws only the status bar. */
export interface Cursor {
  line: number;
  column: number;
  /** The selection. Equal if nothing is selected. */
  from: number;
  to: number;
}

export function createCursorStore() {
  let cursor: Cursor = { line: 1, column: 1, from: 0, to: 0 };
  const listeners = new Set<() => void>();
  return {
    get: () => cursor,
    set(next: Cursor) {
      if (next.line === cursor.line && next.column === cursor.column && next.from === cursor.from && next.to === cursor.to) return;
      cursor = next;
      listeners.forEach((listener) => listener());
    },
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
  };
}

export type CursorStore = ReturnType<typeof createCursorStore>;
