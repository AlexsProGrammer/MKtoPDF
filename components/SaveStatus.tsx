import React, { useEffect } from 'react';
import { Download, Save } from 'lucide-react';
import { toast } from 'sonner';

interface SaveStatusProps {
  saveFailed: boolean;
  isProcessing: boolean;
  previewFailed: boolean;
  markdown: string;
  title: string;
}

function downloadMarkdown(markdown: string, title: string) {
  const url = URL.createObjectURL(new Blob([markdown], { type: 'text/markdown' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = `${title.replace(/[\\/:*?"<>|]/g, '_').trim() || 'document'}.md`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export const SaveStatus: React.FC<SaveStatusProps> = ({ saveFailed, isProcessing, previewFailed, markdown, title }) => {
  useEffect(() => {
    if (!saveFailed) return;
    toast.error('Your browser storage is full. Download your document so you do not lose changes.', {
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
  }, [saveFailed]);

  return (
    <div className="flex items-center gap-2 text-xs whitespace-nowrap">
      {isProcessing && <span className="text-gray-400 animate-pulse">Updating preview...</span>}
      {previewFailed && !isProcessing && (
        <span className="px-1.5 py-0.5 rounded bg-yellow-100 text-yellow-800">Preview not updated</span>
      )}
      {saveFailed ? (
        <div role="alert" className="flex items-center gap-2 px-2 py-1 rounded bg-red-50 text-red-700 font-medium">
          Not saved
          <button
            onClick={() => downloadMarkdown(markdown, title)}
            className="flex items-center gap-1 px-2 py-0.5 rounded bg-red-600 text-white hover:bg-red-700"
          >
            <Download size={12} /> Download .md
          </button>
        </div>
      ) : (
        <span className="flex items-center gap-1 text-green-600">
          <Save size={12} /> Saved
        </span>
      )}
    </div>
  );
};
