import { describe, expect, it } from 'vitest';
import { countText } from '../lib/textStats';

const words = (markdown: string) => countText(markdown).words;

describe('countText', () => {
  it('counts words and characters of plain text', () => {
    expect(countText('Hello **wor**ld, this is it.')).toEqual({ words: 5, characters: 24, minutes: 1 });
  });

  it('is empty for no text', () => {
    expect(countText('')).toEqual({ words: 0, characters: 0, minutes: 0 });
  });

  it('leaves out code, math and front matter', () => {
    expect(words('---\ntitle: a b c\n---\n\none `two three` $x + y$\n\n```js\nconst four = 5;\n```\n\n$$\nz\n$$\n')).toBe(1);
  });

  it('counts the text of links but not their addresses', () => {
    expect(words('[two words](https://example.com/a/b/c) <https://example.org> https://example.net ![alt text](x.png)')).toBe(2);
  });

  it('counts table cells and lists separately', () => {
    expect(words('| one | two |\n|---|---|\n| three | four |\n\n- five\n- six')).toBe(6);
  });

  it('leaves out tags, comments, styles and markers', () => {
    expect(words('<div class="page-break"></div>\n\n<u>one</u> <!-- two --> ==three==\n\n:::lines[4]:::\n\n> [!note] four\n\n<style>.a{color:red}</style>')).toBe(3);
  });

  it('counts an emoji as one character and not as a word', () => {
    expect(countText('👩‍👩‍👧 hi')).toEqual({ words: 1, characters: 4, minutes: 1 });
  });

  it('counts words in languages without spaces', () => {
    expect(words('私は本を読みます')).toBeGreaterThan(2);
  });

  it('rounds the reading time up', () => {
    expect(countText('word '.repeat(401)).minutes).toBe(3);
  });

  it('counts only the selection', () => {
    const markdown = 'one two three\n\n`code` four';
    expect(countText(markdown, 4, 13)).toMatchObject({ words: 2, characters: 9 });
    expect(countText(markdown, 8, markdown.length).words).toBe(2);
  });
});
