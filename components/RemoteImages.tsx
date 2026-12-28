import React from 'react';
import type { RemoteImages } from '../hooks/useRemoteImages';
import { MessageDialog, primary, secondary } from './ui/Dialog';

export const RemoteImagesBar: React.FC<{ onLoad: () => void; onAlwaysLoad: () => void }> = ({ onLoad, onAlwaysLoad }) => (
  <div role="region" aria-label="Images from other websites" className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
    <p className="min-w-0 flex-1 basis-64">
      This document contains images from other websites. Loading them tells those sites your internet address.
    </p>
    <div className="flex gap-2">
      <button type="button" onClick={onLoad} className={primary}>Load images</button>
      <button type="button" onClick={onAlwaysLoad} className={secondary}>Always load</button>
    </div>
  </div>
);

const CHOICES: { value: RemoteImages; label: string; description: string }[] = [
  { value: 'ask', label: 'Ask for each document', description: 'Nothing is loaded until you choose "Load images".' },
  { value: 'always', label: 'Always load', description: 'Images are loaded as soon as a document is shown.' },
  { value: 'never', label: 'Never load', description: 'Also not for documents you allowed before.' },
];

interface DialogProps {
  choice: RemoteImages;
  onChange: (choice: RemoteImages) => void;
  onClose: () => void;
}

export const RemoteImagesDialog: React.FC<DialogProps> = ({ choice, onChange, onClose }) => (
  <MessageDialog
    title="Images from other websites"
    onClose={onClose}
    actions={<button className={primary} data-autofocus onClick={onClose}>Close</button>}
  >
    <fieldset className="space-y-2">
      <legend className="sr-only">When to load them</legend>
      {CHOICES.map(({ value, label, description }) => (
        <label key={value} className="flex items-start gap-2">
          <input type="radio" name="remote-images" className="mt-1" checked={choice === value} onChange={() => onChange(value)} />
          <span>
            <span className="block font-medium">{label}</span>
            <span className="block text-gray-500">{description}</span>
          </span>
        </label>
      ))}
    </fieldset>
  </MessageDialog>
);
