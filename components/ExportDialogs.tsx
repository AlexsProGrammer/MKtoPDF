import React, { useState } from 'react';
import { MessageDialog, primary, secondary } from './ui/Dialog';

export const MissingImagesDialog: React.FC<{ names: string[]; onAnswer: (choice: 'export' | 'open' | 'cancel') => void }> = ({ names, onAnswer }) => (
  <MessageDialog
    title={names.length === 1 ? '1 image is missing' : `${names.length} images are missing`}
    onClose={() => onAnswer('cancel')}
    actions={
      <>
        <button className={secondary} onClick={() => onAnswer('cancel')}>Cancel</button>
        <button className={secondary} onClick={() => onAnswer('export')}>Export anyway</button>
        <button className={primary} data-autofocus onClick={() => onAnswer('open')}>Open images</button>
      </>
    }
  >
    <ul className="max-h-40 overflow-auto list-disc pl-5 break-all">
      {names.map((name, i) => <li key={i}>{name}</li>)}
    </ul>
  </MessageDialog>
);

export const BrokenDiagramsDialog: React.FC<{ title: string; onAnswer: (proceed: boolean) => void }> = ({ title, onAnswer }) => (
  <MessageDialog
    title={title}
    onClose={() => onAnswer(false)}
    actions={
      <>
        <button className={secondary} onClick={() => onAnswer(false)}>Cancel</button>
        <button className={primary} data-autofocus onClick={() => onAnswer(true)}>Export anyway</button>
      </>
    }
  >
    <p>The PDF will show the diagram text instead of a picture. The preview says what is wrong.</p>
  </MessageDialog>
);

interface PrintHelpProps {
  pageSize: string;
  /** Set when an export is waiting. Without it, the dialog only explains. */
  onContinue?: (dontShowAgain: boolean) => void;
  onClose: () => void;
}

export const PrintHelpDialog: React.FC<PrintHelpProps> = ({ pageSize, onContinue, onClose }) => {
  const [dontShowAgain, setDontShowAgain] = useState(false);
  return (
    <MessageDialog
      title="Print settings"
      onClose={onClose}
      actions={
        onContinue ? (
          <>
            <button className={secondary} onClick={onClose}>Cancel</button>
            <button className={primary} data-autofocus onClick={() => onContinue(dontShowAgain)}>Continue</button>
          </>
        ) : (
          <button className={primary} data-autofocus onClick={onClose}>Close</button>
        )
      }
    >
      <p>Your browser creates the PDF. Choose these settings in its print dialog:</p>
      <ul className="list-disc pl-5 space-y-1">
        <li>Destination: <strong>Save as PDF</strong></li>
        <li>Paper size: <strong>{pageSize}</strong>, if your browser does not choose it itself</li>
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
    </MessageDialog>
  );
};
