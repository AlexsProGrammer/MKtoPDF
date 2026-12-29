/** The editor in dark mode. The colors have enough contrast on its background, as text needs. */
import { HighlightStyle, syntaxHighlighting } from '@codemirror/language';
import { EditorView } from '@codemirror/view';
import { tags } from '@lezer/highlight';

const BACKGROUND = '#1f2937';
const TEXT = '#e5e7eb';
const FAINT = '#a5adba';

const theme = EditorView.theme({
  '&': { color: TEXT, backgroundColor: BACKGROUND },
  '.cm-content': { caretColor: TEXT },
  '.cm-cursor, .cm-dropCursor': { borderLeftColor: TEXT },
  '&.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground, .cm-selectionBackground, .cm-content ::selection': { backgroundColor: '#3b4a6b' },
  // See-through, so that the selection stays visible in the current line.
  '.cm-activeLine': { backgroundColor: '#ffffff0a' },
  '.cm-gutters': { color: FAINT, backgroundColor: BACKGROUND, border: 'none' },
  '.cm-activeLineGutter': { color: TEXT, backgroundColor: '#ffffff14' },
  '.cm-foldPlaceholder': { color: FAINT, backgroundColor: 'transparent', border: 'none' },
  '.cm-tooltip': { color: TEXT, backgroundColor: '#111827', border: '1px solid #4b5563' },
  '.cm-tooltip-autocomplete > ul > li[aria-selected]': { color: '#ffffff', backgroundColor: '#1d4ed8' },
}, { dark: true });

const highlight = HighlightStyle.define([
  { tag: tags.heading, color: '#f9a8a8', fontWeight: 'bold' },
  { tag: tags.emphasis, fontStyle: 'italic' },
  { tag: tags.strong, fontWeight: 'bold' },
  { tag: tags.strikethrough, textDecoration: 'line-through' },
  { tag: [tags.link, tags.url], color: '#93c5fd', textDecoration: 'underline' },
  { tag: tags.monospace, color: '#a7f3d0' },
  { tag: tags.quote, color: '#cbd5e1', fontStyle: 'italic' },
  { tag: [tags.meta, tags.processingInstruction, tags.comment, tags.contentSeparator], color: FAINT },
  { tag: [tags.tagName, tags.keyword, tags.atom], color: '#d8b4fe' },
  { tag: [tags.attributeName, tags.labelName], color: '#fcd34d' },
  { tag: [tags.string, tags.attributeValue], color: '#a7f3d0' },
]);

export const editorDarkTheme = [theme, syntaxHighlighting(highlight)];
