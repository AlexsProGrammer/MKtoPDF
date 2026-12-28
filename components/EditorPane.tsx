import React, { useMemo } from 'react';
import { EditorProps } from '../types';
import CodeMirror from '@uiw/react-codemirror';
import { markdown } from '@codemirror/lang-markdown';
import { EditorView } from '@codemirror/view';

// Kept outside the component: the editor reconfigures itself when these change.
const BASIC_SETUP = {
  lineNumbers: true,
  foldGutter: true,
  highlightActiveLine: true,
  autocompletion: true,
  bracketMatching: true,
  closeBrackets: true,
};

export const EditorPane: React.FC<EditorProps> = ({ content, onChange, onEditorMount, wordWrap }) => {
  const extensions = useMemo(() => [markdown(), ...(wordWrap ? [EditorView.lineWrapping] : [])], [wordWrap]);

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
