import React, { useState } from 'react';

interface DialogProps {
  title: string;
  onCancel: () => void;
  children: React.ReactNode;
  actions: React.ReactNode;
}

export const Dialog: React.FC<DialogProps> = ({ title, onCancel, children, actions }) => (
  // Above Page Preview and the image window.
  <div className="fixed inset-0 z-[120] flex items-center justify-center p-4" onKeyDown={(e) => e.key === 'Escape' && onCancel()}>
    <div className="absolute inset-0 bg-black/50" onClick={onCancel} />
    <div role="dialog" aria-modal="true" aria-label={title} className="relative w-full max-w-md rounded-2xl border border-gray-200 bg-white shadow-2xl">
      <h2 className="px-6 pt-5 pb-3 text-lg font-bold text-gray-900">{title}</h2>
      <div className="px-6 pb-4 text-sm text-gray-700 space-y-3">{children}</div>
      <div className="flex flex-wrap justify-end gap-2 border-t border-gray-100 px-6 py-4">{actions}</div>
    </div>
  </div>
);

export const secondary = 'px-4 py-2 text-sm font-medium text-gray-600 border border-gray-200 rounded-lg hover:bg-gray-50';
export const primary = 'px-4 py-2 text-sm font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700';

export const MissingImagesDialog: React.FC<{ names: string[]; onAnswer: (choice: 'export' | 'open' | 'cancel') => void }> = ({ names, onAnswer }) => (
  <Dialog
    title={names.length === 1 ? '1 image is missing' : `${names.length} images are missing`}
    onCancel={() => onAnswer('cancel')}
    actions={
      <>
        <button className={secondary} onClick={() => onAnswer('cancel')}>Cancel</button>
        <button className={secondary} onClick={() => onAnswer('export')}>Export anyway</button>
        <button className={primary} autoFocus onClick={() => onAnswer('open')}>Open images</button>
      </>
    }
  >
    <ul className="max-h-40 overflow-auto list-disc pl-5 break-all">
      {names.map((name, i) => <li key={i}>{name}</li>)}
    </ul>
  </Dialog>
);

export const BrokenDiagramsDialog: React.FC<{ title: string; onAnswer: (proceed: boolean) => void }> = ({ title, onAnswer }) => (
  <Dialog
    title={title}
    onCancel={() => onAnswer(false)}
    actions={
      <>
        <button className={secondary} onClick={() => onAnswer(false)}>Cancel</button>
        <button className={primary} autoFocus onClick={() => onAnswer(true)}>Export anyway</button>
      </>
    }
  >
    <p>The PDF will show the diagram text instead of a picture. The preview says what is wrong.</p>
  </Dialog>
);

interface PrintHelpProps {
  /** Set when an export is waiting. Without it, the dialog only explains. */
  onContinue?: (dontShowAgain: boolean) => void;
  onClose: () => void;
}

export const PrintHelpDialog: React.FC<PrintHelpProps> = ({ onContinue, onClose }) => {
  const [dontShowAgain, setDontShowAgain] = useState(false);
  return (
    <Dialog
      title="Print settings"
      onCancel={onClose}
      actions={
        onContinue ? (
          <>
            <button className={secondary} onClick={onClose}>Cancel</button>
            <button className={primary} autoFocus onClick={() => onContinue(dontShowAgain)}>Continue</button>
          </>
        ) : (
          <button className={primary} autoFocus onClick={onClose}>Close</button>
        )
      }
    >
      <p>Your browser creates the PDF. Choose these settings in its print dialog:</p>
      <ul className="list-disc pl-5 space-y-1">
        <li>Destination: <strong>Save as PDF</strong></li>
        <li>Margins: <strong>None</strong></li>
        <li>Headers and footers: <strong>off</strong></li>
        <li>Background graphics: <strong>on</strong></li>
      </ul>
      {onContinue && (
        <label className="flex items-center gap-2 cursor-pointer">
          <input type="checkbox" checked={dontShowAgain} onChange={(e) => setDontShowAgain(e.target.checked)} />
          Do not show again
        </label>
      )}
    </Dialog>
  );
};
