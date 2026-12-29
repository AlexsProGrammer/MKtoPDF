/** One list of shortcuts, used by the editor, the tooltips and the help window. */
import type { EditorState, TransactionSpec } from '@codemirror/state';
import { setBlock, toggleInline, toggleLink } from './editorCommands';

export interface Shortcut {
  id: string;
  label: string;
  /** In CodeMirror's notation. `Mod` is Ctrl, or Cmd on a Mac. */
  key: string;
  macKey?: string;
  /** Not set where the editor or the app already handles the key. */
  command?: (state: EditorState) => TransactionSpec;
}

export const SHORTCUTS: Shortcut[] = [
  { id: 'bold', label: 'Bold', key: 'Mod-b', command: (s) => toggleInline(s, 'bold') },
  { id: 'italic', label: 'Italic', key: 'Mod-i', command: (s) => toggleInline(s, 'italic') },
  { id: 'underline', label: 'Underline', key: 'Mod-u', command: (s) => toggleInline(s, 'underline') },
  { id: 'strike', label: 'Strikethrough', key: 'Mod-Shift-x', command: (s) => toggleInline(s, 'strike') },
  { id: 'code', label: 'Inline code', key: 'Mod-e', command: (s) => toggleInline(s, 'code') },
  { id: 'link', label: 'Link', key: 'Mod-k', command: toggleLink },
  { id: 'paragraph', label: 'Paragraph', key: 'Mod-Alt-0', command: (s) => setBlock(s, 'paragraph') },
  { id: 'h1', label: 'Heading 1', key: 'Mod-Alt-1', command: (s) => setBlock(s, 'h1') },
  { id: 'h2', label: 'Heading 2', key: 'Mod-Alt-2', command: (s) => setBlock(s, 'h2') },
  { id: 'h3', label: 'Heading 3', key: 'Mod-Alt-3', command: (s) => setBlock(s, 'h3') },
  { id: 'h4', label: 'Heading 4', key: 'Mod-Alt-4', command: (s) => setBlock(s, 'h4') },
  { id: 'numbered', label: 'Numbered list', key: 'Mod-Shift-7', command: (s) => setBlock(s, 'numbered') },
  { id: 'bullet', label: 'Bulleted list', key: 'Mod-Shift-8', command: (s) => setBlock(s, 'bullet') },
  { id: 'task', label: 'Task list', key: 'Mod-Shift-9', command: (s) => setBlock(s, 'task') },
  { id: 'undo', label: 'Undo', key: 'Mod-z' },
  { id: 'redo', label: 'Redo', key: 'Mod-y', macKey: 'Mod-Shift-z' },
  { id: 'open', label: 'Open a file', key: 'Mod-o' },
  { id: 'save', label: 'Save as a file', key: 'Mod-s' },
  { id: 'export', label: 'Export as PDF', key: 'Mod-p' },
];

export const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform);

/** "Mod-Shift-x" as "Ctrl+Shift+X", or "⇧⌘X" on a Mac. */
export function formatKey(key: string, mac = isMac): string {
  const parts = key.split('-');
  const name = parts.pop()!.toUpperCase();
  if (!mac) return [...parts.map((part) => (part === 'Mod' ? 'Ctrl' : part)), name].join('+');
  const symbols = ([['Alt', '⌥'], ['Shift', '⇧'], ['Mod', '⌘']] as const)
    .map(([part, symbol]) => (parts.includes(part) ? symbol : ''));
  return symbols.join('') + name;
}

export const shortcutKeys = (shortcut: Shortcut) => formatKey((isMac && shortcut.macKey) || shortcut.key);

/** A tooltip such as "Bold (Ctrl+B)". */
export function tooltip(label: string, id?: string): string {
  const shortcut = SHORTCUTS.find((s) => s.id === id);
  return shortcut ? `${label} (${shortcutKeys(shortcut)})` : label;
}
