import React from 'react';
import type { ConflictChoice } from '../lib/documents/workspace';
import { Dialog, primary, secondary } from './ExportDialogs';

export const ConflictDialog: React.FC<{ title: string; onAnswer: (choice: ConflictChoice) => void }> = ({ title, onAnswer }) => (
  <Dialog
    title="Changed in another tab"
    // Closing without an answer loses nothing.
    onCancel={() => onAnswer('both')}
    actions={
      <>
        <button className={secondary} onClick={() => onAnswer('mine')}>Keep this version</button>
        <button className={secondary} onClick={() => onAnswer('theirs')}>Use the other version</button>
        <button className={primary} autoFocus onClick={() => onAnswer('both')}>Keep both</button>
      </>
    }
  >
    <p>“{title}” was changed in another tab, and you have changes of your own here. Which version do you want to keep?</p>
  </Dialog>
);
