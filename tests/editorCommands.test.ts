import { EditorState, type TransactionSpec } from '@codemirror/state';
import { describe, expect, it } from 'vitest';
import {
  activeFormats, insertBlock, insertImageLink, insertLineBreak, setAlignment, setBlock, setStyle,
  toggleInline, toggleLink, type BlockKind, type InlineFormat,
} from '../lib/editorCommands';
import { formatKey } from '../lib/shortcuts';

// In a test document, « and » mark the selection and ¦ marks a cursor.
function state(marked: string): EditorState {
  const anchor = marked.search(/[«¦]/);
  const head = marked.includes('«') ? marked.indexOf('»') - 1 : anchor;
  return EditorState.create({
    doc: marked.replace(/[«»¦]/g, ''),
    selection: anchor < 0 ? { anchor: 0 } : { anchor, head },
  });
}
const all = (doc: string) => state(`«${doc}»`);

function apply(s: EditorState, command: (s: EditorState) => TransactionSpec): EditorState {
  return s.update(command(s)).state;
}
const doc = (s: EditorState) => s.doc.toString();
const selected = (s: EditorState) => s.sliceDoc(s.selection.main.from, s.selection.main.to);

describe('setBlock', () => {
  const cases: [BlockKind, string][] = [
    ['h1', '# one\n# two'],
    ['h2', '## one\n## two'],
    ['h3', '### one\n### two'],
    ['h4', '#### one\n#### two'],
    ['bullet', '- one\n- two'],
    ['numbered', '1. one\n2. two'],
    ['task', '- [ ] one\n- [ ] two'],
    ['quote', '> one\n> two'],
  ];
  it.each(cases)('applies %s to every selected line, and removes it the second time', (kind, expected) => {
    const once = apply(all('one\ntwo'), (s) => setBlock(s, kind));
    expect(doc(once)).toBe(expected);
    expect(doc(apply(once, (s) => setBlock(s, kind)))).toBe('one\ntwo');
  });

  const replaced: [string, BlockKind, string][] = [
    ['## head', 'h1', '# head'],
    ['- item', 'task', '- [ ] item'],
    ['- [x] done', 'bullet', '- done'],
    ['# head', 'paragraph', 'head'],
    ['> quoted', 'paragraph', 'quoted'],
    ['  - nested', 'numbered', '  1. nested'],
  ];
  it.each(replaced)('turns "%s" into %s', (before, kind, expected) => {
    expect(doc(apply(state(before), (s) => setBlock(s, kind)))).toBe(expected);
  });

  it('formats an empty line and leaves the cursor after the prefix', () => {
    const result = apply(state(''), (s) => setBlock(s, 'bullet'));
    expect(doc(result)).toBe('- ');
    expect(result.selection.main.head).toBe(2);
  });

  it('skips empty lines in a selection', () => {
    expect(doc(apply(all('a\n\nb'), (s) => setBlock(s, 'numbered')))).toBe('1. a\n\n2. b');
  });

  it('leaves out a line that the selection only touches at its start', () => {
    expect(doc(apply(state('«a\n»b'), (s) => setBlock(s, 'bullet')))).toBe('- a\nb');
  });
});

describe('toggleInline', () => {
  const cases: [InlineFormat, string][] = [
    ['bold', '**word**'],
    ['italic', '*word*'],
    ['strike', '~~word~~'],
    ['code', '`word`'],
    ['underline', '<u>word</u>'],
    ['sup', '<sup>word</sup>'],
    ['sub', '<sub>word</sub>'],
  ];
  it.each(cases)('adds and removes %s', (format, expected) => {
    const once = apply(all('word'), (s) => toggleInline(s, format));
    expect(doc(once)).toBe(expected);
    expect(selected(once)).toBe('word');
    // Markers around the selection.
    expect(doc(apply(once, (s) => toggleInline(s, format)))).toBe('word');
    // Markers inside the selection.
    expect(doc(apply(all(expected), (s) => toggleInline(s, format)))).toBe('word');
  });

  it('removes a format around the cursor or around a part of the text', () => {
    expect(doc(apply(state('**wo¦rd**'), (s) => toggleInline(s, 'bold')))).toBe('word');
    expect(doc(apply(state('<u>one «two» three</u>'), (s) => toggleInline(s, 'underline')))).toBe('one two three');
  });

  it('puts italic inside bold, and takes it out again', () => {
    const once = apply(state('**«text»**'), (s) => toggleInline(s, 'italic'));
    expect(doc(once)).toBe('***text***');
    expect(doc(apply(once, (s) => toggleInline(s, 'italic')))).toBe('**text**');
    expect(doc(apply(once, (s) => toggleInline(s, 'bold')))).toBe('*text*');
  });

  it('inserts a selected placeholder at an empty cursor', () => {
    const result = apply(state(''), (s) => toggleInline(s, 'bold'));
    expect(doc(result)).toBe('**text**');
    expect(selected(result)).toBe('text');
  });

  const merged: [string, string][] = [
    ['«**a** and **b**»', '**a and b**'],
    ['**one «two** three»', '**one two three**'],
    ['**a**«b»', '**ab**'],
    ['*a «b* c»', '***a b* c**'],
    ['«word »next', '**word** next'],
    ['# «Title»', '# **Title**'],
    ['«# Title»', '# **Title**'],
    ['a `x «y» z` b', 'a **`x y z`** b'],
  ];
  it.each(merged)('makes valid bold from "%s"', (before, expected) => {
    expect(doc(apply(state(before), (s) => toggleInline(s, 'bold')))).toBe(expected);
  });

  it('works line by line, and keeps list, quote and table markers', () => {
    const before = '- one\n- two\n\n> three\n\n| a | b |\n|---|---|';
    const once = apply(all(before), (s) => toggleInline(s, 'bold'));
    expect(doc(once)).toBe('- **one**\n- **two**\n\n> **three**\n\n| **a** | **b** |\n|---|---|');
    expect(doc(apply(once, (s) => toggleInline(s, 'bold')))).toBe(before);
  });

  it('adds only the missing lines when some are bold already', () => {
    expect(doc(apply(all('**one**\ntwo'), (s) => toggleInline(s, 'bold')))).toBe('**one**\n**two**');
  });

  it('does nothing to a selection without text, such as a ruler', () => {
    const before = all('---');
    expect(doc(apply(before, (s) => toggleInline(s, 'bold')))).toBe('---');
    expect(doc(apply(before, (s) => setStyle(s, { color: 'red' })))).toBe('---');
    expect(doc(apply(before, toggleLink))).toBe('---');
  });

  it('uses a longer code fence for text with backticks', () => {
    const once = apply(all('a `b` c'), (s) => toggleInline(s, 'code'));
    expect(doc(once)).toBe('``a `b` c``');
    expect(doc(apply(once, (s) => toggleInline(s, 'code')))).toBe('a `b` c');
  });
});

describe('setStyle', () => {
  it('changes the style of a span instead of adding another', () => {
    const red = apply(all('word'), (s) => setStyle(s, { color: '#ff0000' }));
    expect(doc(red)).toBe('<span style="color:#ff0000">word</span>');
    const blue = apply(red, (s) => setStyle(s, { color: '#0000ff' }));
    expect(doc(blue)).toBe('<span style="color:#0000ff">word</span>');
    const big = apply(all(doc(blue)), (s) => setStyle(s, { 'font-size': '24px' }));
    expect(doc(big)).toBe('<span style="color:#0000ff;font-size:24px">word</span>');
    expect(selected(big)).toBe('word');
  });

  it('removes a setting, and the span with the last one', () => {
    const both = '<span style="color:red;font-size:24px">«word»</span>';
    const color = apply(state(both), (s) => setStyle(s, { 'font-size': '' }));
    expect(doc(color)).toBe('<span style="color:red">word</span>');
    expect(doc(apply(color, (s) => setStyle(s, { color: '' })))).toBe('word');
    expect(doc(apply(state('word¦'), (s) => setStyle(s, { color: '' })))).toBe('word');
  });

  it('keeps quoted font names', () => {
    const result = apply(all('word'), (s) => setStyle(s, { 'font-family': "'My; Font', sans-serif" }));
    const big = apply(result, (s) => setStyle(s, { 'font-size': '18px' }));
    expect(doc(big)).toBe('<span style="font-family:\'My; Font\', sans-serif;font-size:18px">word</span>');
  });

  it('wraps each line on its own', () => {
    expect(doc(apply(all('a\n\nb'), (s) => setStyle(s, { color: 'red' }))))
      .toBe('<span style="color:red">a</span>\n\n<span style="color:red">b</span>');
  });
});

describe('setAlignment', () => {
  const centered = '<div style="text-align:center">\n\n**text**\n\n</div>';

  it('puts the block on its own lines, changes it and removes it', () => {
    const once = apply(state('**te¦xt**'), (s) => setAlignment(s, 'center'));
    expect(doc(once)).toBe(centered);
    const right = apply(once, (s) => setAlignment(s, 'right'));
    expect(doc(right)).toBe(centered.replace('center', 'right'));
    expect(doc(apply(right, (s) => setAlignment(s, 'right')))).toBe('**text**');
    expect(doc(apply(all(centered), (s) => setAlignment(s, 'center')))).toBe('**text**');
  });

  it('separates the block from its neighbours and takes whole blocks', () => {
    expect(doc(apply(state('before\n```\nco¦de\n```\nafter'), (s) => setAlignment(s, 'center'))))
      .toBe('before\n\n<div style="text-align:center">\n\n```\ncode\n```\n\n</div>\n\nafter');
  });

  it('understands the one-line form of older documents', () => {
    expect(doc(apply(state('<div style="text-align:left">te¦xt</div>'), (s) => setAlignment(s, 'left')))).toBe('text');
  });
});

describe('inserting', () => {
  const rule = (s: EditorState) => insertBlock(s, '---');

  it('keeps an empty line before and after, so text does not become a heading', () => {
    expect(doc(apply(state('ab¦c\nnext'), rule))).toBe('abc\n\n---\n\nnext');
    expect(doc(apply(state('abc\n\n¦\n\nnext'), rule))).toBe('abc\n\n---\n\nnext');
    expect(doc(apply(state('abc¦'), rule))).toBe('abc\n\n---\n');
  });

  it('does not delete the selection, or split a code block or table', () => {
    expect(doc(apply(all('abc'), rule))).toBe('abc\n\n---\n');
    expect(doc(apply(state('```\na¦\nb\n```'), rule))).toBe('```\na\nb\n```\n\n---\n');
    expect(doc(apply(state('| a |\n|---|\n| «1» |\n| 2 |'), rule))).toBe('| a |\n|---|\n| 1 |\n| 2 |\n\n---\n');
  });

  it('uses the selected web address as the link target', () => {
    const link = apply(all('https://example.com'), toggleLink);
    expect(doc(link)).toBe('[link](https://example.com)');
    expect(selected(link)).toBe('link');
  });

  it('selects the address of a new link, and removes the link the second time', () => {
    const link = apply(all('word'), toggleLink);
    expect(doc(link)).toBe('[word](url)');
    expect(selected(link)).toBe('url');
    expect(doc(apply(link, toggleLink))).toBe('word');
  });

  it('inserts an image from a web address, and a line break without deleting text', () => {
    expect(doc(apply(all('https://a.de/x.png'), insertImageLink))).toBe('![alt text](https://a.de/x.png)');
    expect(selected(apply(state(''), insertImageLink))).toBe('image-url');
    expect(doc(apply(all('abc'), insertLineBreak))).toBe('abc<br>');
  });
});

describe('activeFormats', () => {
  it('reports the line format, the inline formats and the alignment', () => {
    expect(activeFormats(state('## a ***b¦c*** d'))).toEqual({ block: 'h2', inline: ['bold', 'italic'], align: null });
    expect(activeFormats(state('<div style="text-align:center">\n\n- [ ] <u>x¦y</u>\n\n</div>')))
      .toEqual({ block: 'task', inline: ['underline'], align: 'center' });
    expect(activeFormats(state('plain¦'))).toEqual({ block: 'paragraph', inline: [], align: null });
  });
});

describe('formatKey', () => {
  it('names keys for Windows, Linux and Mac', () => {
    expect(formatKey('Mod-b', false)).toBe('Ctrl+B');
    expect(formatKey('Mod-b', true)).toBe('⌘B');
    expect(formatKey('Mod-Alt-1', false)).toBe('Ctrl+Alt+1');
    expect(formatKey('Mod-Shift-x', true)).toBe('⇧⌘X');
  });
});
