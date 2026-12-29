import React, { useMemo, useRef } from 'react';
import { toast } from 'sonner';
import { nameScreenshot, splitImageFiles, validateImageFile } from '../lib/sessionImages';
import { EditorProps } from '../types';
import CodeMirror from '@uiw/react-codemirror';
import { markdown } from '@codemirror/lang-markdown';
import { Prec } from '@codemirror/state';
import { EditorView, keymap } from '@codemirror/view';
import { editorDarkTheme } from '../lib/editorDarkTheme';
import { activeFormats } from '../lib/editorCommands';
import { SHORTCUTS } from '../lib/shortcuts';

// Kept outside the component: the editor reconfigures itself when these change.
const BASIC_SETUP = {
  lineNumbers: true,
  foldGutter: true,
  highlightActiveLine: true,
  autocompletion: true,
  bracketMatching: true,
  closeBrackets: true,
};

// Ahead of the editor's own keys, which use some of the same ones.
const SHORTCUT_KEYS = Prec.high(keymap.of(SHORTCUTS.flatMap(({ key, command }) => (command ? [{
  key,
  preventDefault: true,
  run: (view: EditorView) => {
    view.dispatch(command(view.state));
    return true;
  },
}] : []))));

// `Esc` and then `Tab` leave the editor. CodeMirror does that itself only if nothing else used
// the `Esc`, and the completion list takes it even while it is not visible. An observer sees
// every key.
const LEAVE_KEYS = EditorView.domEventObservers({
  keydown(event, view) {
    if (event.key === 'Escape') view.setTabFocusMode(2000);
  },
});

export const EditorPane: React.FC<EditorProps> = ({ content, onChange, onEditorMount, wordWrap, onFormatsChange, onImageFiles, onCursorChange, dark }) => {
  // In a ref, so that a new function does not reconfigure the editor.
  const imageFiles = useRef(onImageFiles);
  imageFiles.current = onImageFiles;
  const extensions = useMemo(() => [
    markdown(),
    // The index tells that the scroll area around it can be reached with the keyboard.
    EditorView.contentAttributes.of({ 'aria-label': 'Markdown editor', tabindex: '0' }),
    SHORTCUT_KEYS,
    LEAVE_KEYS,
    EditorView.domEventHandlers({
      paste(event) {
        const { images, others } = splitImageFiles(event.clipboardData);
        // Office programs put a picture of the text next to the text itself.
        if ((!images.length && !others.length) || event.clipboardData?.types.includes('text/plain')) return false;
        event.preventDefault();
        if (images.length) imageFiles.current?.(images.map((file) => nameScreenshot(file)));
        else toast.error(validateImageFile(others[0]));
        return true;
      },
      drop(event, view) {
        const { images, others } = splitImageFiles(event.dataTransfer);
        // Without this the editor would insert the content of any other file as text.
        if (!images.length && !others.length) return false;
        event.preventDefault();
        const position = view.posAtCoords({ x: event.clientX, y: event.clientY }) ?? view.state.selection.main.head;
        if (images.length) imageFiles.current?.(images, position);
        else toast.error(validateImageFile(others[0]));
        return true;
      },
    }),
    EditorView.updateListener.of((update) => {
      if (!update.selectionSet && !update.docChanged) return;
      onFormatsChange?.(JSON.stringify(activeFormats(update.state)));
      const { from, to, head } = update.state.selection.main;
      const line = update.state.doc.lineAt(head);
      onCursorChange?.({ line: line.number, column: head - line.from + 1, from, to });
    }),
    ...(wordWrap ? [EditorView.lineWrapping] : []),
  ], [wordWrap, onFormatsChange, onCursorChange]);

  return (
    <div className="w-full h-full flex flex-col bg-surface">
      {/* CodeMirror Instance */}
      <div className="flex-1 overflow-hidden relative">
        <CodeMirror
          value={content}
          height="100%"
          className="h-full text-base"
          extensions={extensions}
          onChange={onChange}
          onCreateEditor={(view) => {
            onFormatsChange?.(JSON.stringify(activeFormats(view.state)));
            if (onEditorMount) {
              onEditorMount(view);
            }
          }}
          theme={dark ? editorDarkTheme : 'light'}
          basicSetup={BASIC_SETUP}
        />
      </div>
    </div>
  );
};
