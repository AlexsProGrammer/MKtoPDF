import React from 'react';
import { SHORTCUTS, shortcutKeys } from '../lib/shortcuts';
import { MessageDialog, primary } from './ui/Dialog';

export const ShortcutsDialog: React.FC<{ onClose: () => void }> = ({ onClose }) => (
  <MessageDialog
    title="Keyboard shortcuts"
    onClose={onClose}
    actions={<button className={primary} data-autofocus onClick={onClose}>Close</button>}
  >
    <dl className="max-h-[60vh] overflow-auto grid grid-cols-[1fr_auto] gap-x-4 gap-y-1.5">
      {SHORTCUTS.map((shortcut) => (
        <React.Fragment key={shortcut.id}>
          <dt>{shortcut.label}</dt>
          <dd><kbd className="font-mono text-xs px-1.5 py-0.5 rounded border border-gray-200 bg-gray-50">{shortcutKeys(shortcut)}</kbd></dd>
        </React.Fragment>
      ))}
      <dt>Leave the editor</dt>
      <dd><kbd className="font-mono text-xs px-1.5 py-0.5 rounded border border-gray-200 bg-gray-50">Esc, then Tab</kbd></dd>
    </dl>
  </MessageDialog>
);
