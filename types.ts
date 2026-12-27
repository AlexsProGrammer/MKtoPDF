import type { EditorView } from '@codemirror/view';

export type ViewMode = 'split' | 'editor' | 'preview';

export interface EditorProps {
  content: string;
  onChange: (value: string) => void;
  wordWrap?: boolean;
  onEditorMount?: (view: EditorView) => void;
}
