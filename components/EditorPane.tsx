import React, { useMemo } from 'react';
import { EditorProps } from '../types';
import CodeMirror from '@uiw/react-codemirror';
import { markdown } from '@codemirror/lang-markdown';
import { Prec } from '@codemirror/state';
import { EditorView, keymap } from '@codemirror/view';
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

export const EditorPane: React.FC<EditorProps> = ({ content, onChange, onEditorMount, wordWrap, onFormatsChange }) => {
  const extensions = useMemo(() => [
    markdown(),
    SHORTCUT_KEYS,
    EditorView.updateListener.of((update) => {
      if (update.selectionSet || update.docChanged) onFormatsChange?.(JSON.stringify(activeFormats(update.state)));
    }),
    ...(wordWrap ? [EditorView.lineWrapping] : []),
  ], [wordWrap, onFormatsChange]);

  return (
    <div className="w-full h-full flex flex-col bg-white">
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
          theme="light"
          basicSetup={BASIC_SETUP}
        />
      </div>
    </div>
  );
};
