import React from 'react';
import type { useTheme } from '../hooks/useTheme';
import { MessageDialog, primary } from './ui/Dialog';

const CHOICES = [['system', 'System'], ['light', 'Light'], ['dark', 'Dark']] as const;

export const AppearanceDialog: React.FC<ReturnType<typeof useTheme> & { onClose: () => void }> = ({
  theme, setTheme, isDark, dimPage, setDimPage, onClose,
}) => (
  <MessageDialog title="Appearance" onClose={onClose} actions={<button className={primary} onClick={onClose}>Close</button>}>
    <fieldset className="space-y-1">
      <legend className="mb-1 font-medium">Theme of the app</legend>
      {CHOICES.map(([value, label]) => (
        <label key={value} className="flex items-center gap-2 py-1 cursor-pointer">
          <input type="radio" name="theme" data-autofocus={theme === value || undefined} checked={theme === value} onChange={() => setTheme(value)} />
          {label}
        </label>
      ))}
    </fieldset>
    <label className="flex items-center gap-2 cursor-pointer aria-disabled:opacity-60" aria-disabled={!isDark}>
      <input type="checkbox" checked={dimPage} disabled={!isDark} onChange={(e) => setDimPage(e.target.checked)} />
      Dim the page
    </label>
    <p className="text-xs text-subtle">The paper keeps its own colors, so you see what will be printed. Dimming works in dark mode and only changes the preview.</p>
  </MessageDialog>
);
