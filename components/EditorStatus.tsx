import React, { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { CursorStore } from '../lib/cursorStore';
import type { TextStats } from '../lib/textStats';

const DELAY_MS = 300;

const counted = (n: number, word: string) => `${n.toLocaleString()} ${word}${n === 1 ? '' : 's'}`;

/** Words, characters, reading time and cursor position below the editor. */
export const EditorStatus: React.FC<{ content: string; cursor: CursorStore }> = ({ content, cursor }) => {
  const { line, column, from, to } = useSyncExternalStore(cursor.subscribe, cursor.get);
  const [result, setResult] = useState<{ stats: TextStats; selection: boolean } | null>(null);
  const worker = useRef<Worker | null>(null);
  const latest = useRef(0);
  const selected = from < to;

  useEffect(() => () => {
    worker.current?.terminate();
    worker.current = null;
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      try {
        worker.current ??= new Worker(new URL('../workers/stats.worker.ts', import.meta.url), { type: 'module' });
      } catch (error) {
        console.warn('Words are not counted:', error);
        return;
      }
      const id = ++latest.current;
      worker.current.onmessage = (e) => {
        if (e.data.id === latest.current) setResult({ stats: e.data.stats, selection: selected });
      };
      worker.current.postMessage({ id, content, ...(selected && { from, to }) });
    }, DELAY_MS);
    return () => clearTimeout(timer);
  }, [content, selected, from, to]);

  return (
    // Not a live region: it changes while typing.
    <div role="group" aria-label="Editor status" className="flex flex-shrink-0 items-center justify-between gap-3 border-t border-gray-200 bg-gray-50 px-3 py-1 text-xs text-gray-600 whitespace-nowrap overflow-hidden">
      <span className="truncate">
        {result && (
          <>
            {result.selection && 'Selected: '}
            {counted(result.stats.words, 'word')} · {counted(result.stats.characters, 'character')}
            {!result.selection && ` · ${result.stats.minutes} min read`}
          </>
        )}
      </span>
      <span className="flex-shrink-0">Ln {line}, Col {column}</span>
    </div>
  );
};
