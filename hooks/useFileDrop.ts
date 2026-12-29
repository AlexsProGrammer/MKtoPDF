import { useEffect, useRef, useState } from 'react';

export const isModalOpen = () => !!document.querySelector('[aria-modal="true"]');

const hasFiles = (e: DragEvent) => !!e.dataTransfer?.types.includes('Files');
const inEditor = (e: DragEvent) => !!(e.target as Element | null)?.closest?.('.cm-content');

/**
 * Takes files dropped anywhere in the window, so that the browser does not open them itself.
 * Images dropped on the text are left to the editor. True while files are dragged over the window.
 */
export function useFileDrop(isDocument: (file: File) => boolean, onDrop: (files: File[]) => void) {
  const [dragging, setDragging] = useState(false);
  const latest = useRef({ isDocument, onDrop });
  latest.current = { isDocument, onDrop };

  useEffect(() => {
    const over = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      if (!isModalOpen()) setDragging(true);
    };
    const leave = (e: DragEvent) => {
      if (!e.relatedTarget) setDragging(false);
    };
    const drop = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      setDragging(false);
      const files = Array.from(e.dataTransfer!.files);
      if (inEditor(e) && !isModalOpen() && !files.some(latest.current.isDocument)) return;
      e.preventDefault();
      e.stopPropagation();
      if (!isModalOpen()) latest.current.onDrop(files);
    };
    window.addEventListener('dragover', over);
    window.addEventListener('dragleave', leave);
    // Before the editor, which would insert the text of a file.
    window.addEventListener('drop', drop, true);
    return () => {
      window.removeEventListener('dragover', over);
      window.removeEventListener('dragleave', leave);
      window.removeEventListener('drop', drop, true);
    };
  }, []);

  return dragging;
}
