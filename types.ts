import type { EditorView } from '@codemirror/view';

export type ViewMode = 'split' | 'editor' | 'preview';

export interface EditorProps {
  content: string;
  onChange: (value: string) => void;
  wordWrap?: boolean;
  /** Called with the formats at the cursor, as JSON. */
  onFormatsChange?: (formats: string) => void;
  onEditorMount?: (view: EditorView) => void;
  /** Images that were pasted or dropped. `position` is where they were dropped. */
  onImageFiles?: (files: File[], position?: number) => void;
}
