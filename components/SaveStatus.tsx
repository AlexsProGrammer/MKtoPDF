import React, { useEffect } from 'react';
import { AlertTriangle, Download, Save } from 'lucide-react';
import { toast } from 'sonner';
import { downloadMarkdown } from '../lib/documents/download';

interface SaveStatusProps {
  saveFailed: boolean;
  isProcessing: boolean;
  previewFailed: boolean;
  markdown: string;
  title: string;
  /** False when the browser keeps only the open document. */
  persistent: boolean;
}

export const SaveStatus: React.FC<SaveStatusProps> = ({ saveFailed, isProcessing, previewFailed, markdown, title, persistent }) => {
  useEffect(() => {
    if (!saveFailed) return;
    toast.error(persistent
      ? 'Your browser storage is full. Download your document so you do not lose changes.'
      : 'This browser keeps only the open document. Download the others so you do not lose them.', {
      id: 'save-failed',
      duration: Infinity,
    });
    const warnBeforeClose = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', warnBeforeClose);
    return () => {
      window.removeEventListener('beforeunload', warnBeforeClose);
      toast.dismiss('save-failed');
    };
  }, [saveFailed, persistent]);

  return (
    <div className="flex items-center gap-2 text-xs whitespace-nowrap">
      {/* Not announced: it appears on every change. */}
      {isProcessing && <span aria-hidden="true" className="hidden lg:inline text-subtle animate-pulse">Updating preview...</span>}
      <span role="status">
        {previewFailed && !isProcessing && (
          <span className="flex items-center px-1.5 py-0.5 rounded bg-warn-soft text-warn-ink" title="Preview not updated">
            <AlertTriangle size={12} className="lg:hidden" />
            <span className="sr-only lg:not-sr-only">Preview not updated</span>
          </span>
        )}
      </span>
      {saveFailed ? (
        <div role="alert" className="flex items-center gap-2 px-1 md:px-2 py-1 rounded bg-danger-soft text-danger-ink font-medium">
          <span className="sr-only md:not-sr-only">Not saved</span>
          <button
            onClick={() => downloadMarkdown(markdown, title)}
            className="flex items-center justify-center gap-1 px-2 py-0.5 rounded bg-red-600 text-white hover:bg-red-700"
          >
            <Download size={12} /> <span className="sr-only md:not-sr-only">Download .md</span>
          </button>
        </div>
      ) : (
        <span className="flex items-center gap-1 text-ok-ink" title="Saved">
          <Save size={12} /> <span className="sr-only lg:not-sr-only">Saved</span>
        </span>
      )}
    </div>
  );
};
