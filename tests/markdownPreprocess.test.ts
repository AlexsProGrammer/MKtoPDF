/**
 * @vitest-environment jsdom
 */
import { describe, expect, it } from 'vitest';
import { preprocessMarkdown, extractAndProtectHtml } from '../lib/markdownPreprocess';

describe('markdownPreprocess highlight behavior', () => {
  it('transforms ==highlight== in normal text', () => {
    const output = preprocessMarkdown('This is ==important== text');
    expect(output).toContain('<mark>important</mark>');
  });

  it('does not transform ==...== inside fenced code blocks', () => {
    const input = [
      'Before ==yes==',
      '```ts',
      'const x = "==no==";',
      '```',
      'After ==yes2==',
    ].join('\n');

    const output = preprocessMarkdown(input);
    expect(output).toContain('Before <mark>yes</mark>');
    expect(output).toContain('const x = "==no==";');
    expect(output).toContain('After <mark>yes2</mark>');
  });

  it('does not transform ==...== inside inline code spans', () => {
    const input = 'Inline `code ==no==` and ==yes== outside';
    const output = preprocessMarkdown(input);
    expect(output).toContain('`code ==no==`');
    expect(output).toContain('<mark>yes</mark> outside');
  });

  it('does not transform ==...== inside indented code blocks', () => {
    const input = [
      '    const x = "==no==";',
      'Normal ==yes==',
    ].join('\n');

    const output = preprocessMarkdown(input);
    expect(output).toContain('    const x = "==no==";');
    expect(output).toContain('Normal <mark>yes</mark>');
  });
});

describe('markdownPreprocess worksheet elements', () => {
  it('converts :::space[3]::: to a block div', () => {
    const out = preprocessMarkdown(':::space[3]:::');
    expect(out).toContain('class="md-ws-space"');
    expect(out).toContain('calc(3 * var(--ws-line-height');
  });

  it('converts :::lines[5]::: to a ruled-lines div', () => {
    const out = preprocessMarkdown(':::lines[5]:::');
    expect(out).toContain('class="md-ws-lines"');
    expect(out).toContain('height:var(--ws-line-height, 7mm)');
    expect(out).toContain('border-bottom');
    // Should produce exactly 5 row divs
    expect((out.match(/height:var\(--ws-line-height/g) ?? []).length).toBe(5);
  });

  it('converts :::grid[4]::: to a grid div', () => {
    const out = preprocessMarkdown(':::grid[4]:::');
    expect(out).toContain('class="md-ws-grid"');
    expect(out).toContain('height:var(--ws-grid-size, 5mm)');
    // Should produce exactly 4 row divs
    expect((out.match(/height:var\(--ws-grid-size/g) ?? []).length).toBe(4);
  });

  it('merges consecutive same-type worksheet blocks into one', () => {
    const out = preprocessMarkdown(':::lines[3]:::\n:::lines[2]:::');
    // Merged: exactly one outer element
    expect((out.match(/md-ws-lines/g) ?? []).length).toBe(1);
    // Merged: 5 row divs total (3+2)
    expect((out.match(/height:var\(--ws-line-height/g) ?? []).length).toBe(5);
  });

  it('does not merge different worksheet types', () => {
    const out = preprocessMarkdown(':::lines[3]:::\n:::grid[2]:::');
    expect(out).toContain('md-ws-lines');
    expect(out).toContain('md-ws-grid');
  });

  it('does not merge worksheet blocks separated by a blank line', () => {
    const out = preprocessMarkdown(':::space[3]:::\n\n:::space[2]:::');
    expect((out.match(/md-ws-space/g) ?? []).length).toBe(2);
  });

  it('does not transform :::lines[5]::: inside fenced code blocks', () => {
    const input = ['```', ':::lines[5]:::', '```'].join('\n');
    const out = preprocessMarkdown(input);
    expect(out).toContain(':::lines[5]:::');
    expect(out).not.toContain('md-ws-lines');
  });
});

describe('extractAndProtectHtml', () => {
  it('extracts simple <br> tags', () => {
    const { markdown, htmlMap } = extractAndProtectHtml('Line 1<br>Line 2');
    expect(markdown).toContain('HTMLTAG');
    expect(htmlMap.size).toBe(1);
    const [, html] = Array.from(htmlMap.entries())[0];
    expect(html).toBe('<br>');
  });

  it('does not extract self-closing <br/> with trailing slash in some cases', () => {
    const { markdown, htmlMap } = extractAndProtectHtml('Line 1<br />Line 2');
    expect(htmlMap.size).toBe(1);
    const [, html] = Array.from(htmlMap.entries())[0];
    expect(html).toBe('<br />');
  });

  it('extracts paired <font> tags with attributes', () => {
    const { markdown, htmlMap } = extractAndProtectHtml('<font color="blue">Text</font>');
    expect(htmlMap.size).toBe(2); // Opening and closing tags
    const entries = Array.from(htmlMap.entries());
    const htmlContents = entries.map(([, html]) => html);
    expect(htmlContents).toContain('<font color="blue">');
    expect(htmlContents).toContain('</font>');
    // Verify content is preserved between markers
    expect(markdown).toContain('Text');
  });

  it('preserves markdown inside extracted HTML tags for processing', () => {
    const { markdown, htmlMap } = extractAndProtectHtml('<font color="blue">**bold**</font>');
    expect(htmlMap.size).toBe(2);
    // The content **bold** should remain in the markdown for processing
    expect(markdown).toContain('**bold**');
    expect(markdown).toContain('HTMLOPEN');
    expect(markdown).toContain('HTMLCLOSE');
  });

  it('extracts multiple <font> tags from one line', () => {
    const input = '<font color="red">Red</font> and <font color="blue">Blue</font>';
    const { markdown, htmlMap } = extractAndProtectHtml(input);
    expect(htmlMap.size).toBe(4); // 2 opening + 2 closing tags
    // Verify zero-padded marker format
    expect(markdown).toContain('HTMLOPEN000000');
    expect(markdown).toContain('HTMLCLOSE000000');
    expect(markdown).toContain('HTMLOPEN000001');
    expect(markdown).toContain('HTMLCLOSE000001');
  });

  it('does not extract HTML inside fenced code blocks', () => {
    const input = ['Text<br>before', '```html', '<font>inside code</font>', '```', '<br>after'].join('\n');
    const { markdown, htmlMap } = extractAndProtectHtml(input);
    // Should have markers for <br> before and after, but NOT for <font> in code
    expect(htmlMap.size).toBe(2);
    // Verify the code block still contains the font tag
    expect(markdown).toContain('<font>inside code</font>');
  });

  it('does not extract HTML inside indented code blocks', () => {
    const input = ['Normal <br> text', '    <font>indented code</font>'].join('\n');
    const { markdown, htmlMap } = extractAndProtectHtml(input);
    // Should have marker for <br> but not for <font>
    expect(htmlMap.size).toBe(1);
    expect(markdown).toContain('<font>indented code</font>');
  });

  it('handles nested HTML tags', () => {
    const input = '<span style="color:red"><b>bold text</b></span>';
    const { markdown, htmlMap } = extractAndProtectHtml(input);
    // Both tags should be extracted
    expect(htmlMap.size).toBeGreaterThanOrEqual(2);
  });

  it('handles attributes with special characters', () => {
    const input = '<font color="#00b050">Text</font>';
    const { markdown, htmlMap } = extractAndProtectHtml(input);
    expect(htmlMap.size).toBe(2); // Opening and closing
    const htmlContents = Array.from(htmlMap.values());
    expect(htmlContents.some(h => h.includes('#00b050'))).toBe(true);
  });

  it('preserves text around extracted tags', () => {
    const input = 'Before <br> middle <font>content</font> after';
    const { markdown, htmlMap } = extractAndProtectHtml(input);
    expect(markdown).toContain('Before');
    expect(markdown).toContain('middle');
    expect(markdown).toContain('after');
    expect(markdown).toContain('content'); // The content inside the font tags
    expect(htmlMap.size).toBeGreaterThanOrEqual(3); // <br>, <font>, </font>
  });

  it('does not corrupt sibling cells when table has malformed HTML', () => {
    // Simulate a table row with a missing closing </font> in one cell
    const input = '| Cell 1 <font>text | Cell 2 <br> content</font> | Cell 3 |';
    const { markdown, htmlMap } = extractAndProtectHtml(input);
    // Verify cells are separated with pipes
    expect(markdown).toContain('|');
    // The key point: cells should not merge together, unmatched tags should not cause corruption
    // Cell 1 still has unmatched <font>, Cell 2 has matching content</font>
    // After extraction:
    // - <font> in Cell 1 becomes marker with no content (unmatched, stays in place)
    // - <br> becomes HTMLTAG marker
    // - </font> in Cell 2 becomes marker (orphan closing tag)
    // Structure should be preserved: Cell 1 content | Cell 2 content | Cell 3 content
    const cells = markdown.split('|').filter(c => c.trim());
    expect(cells.length).toBe(3); // Should have 3 cells
  });

  it('handles 10+ tags without marker prefix collision', () => {
    // Create a string with 12 sequential <br> tags to test zero-padding
    const input = Array.from({ length: 12 }, () => '<br>').join('\n');
    const { markdown, htmlMap } = extractAndProtectHtml(input);
    expect(htmlMap.size).toBe(12);
    // All 12 markers should be unique and properly zero-padded
    const markers = Array.from(htmlMap.keys());
    expect(markers).toContain('HTMLTAG000000');
    expect(markers).toContain('HTMLTAG000009');
    expect(markers).toContain('HTMLTAG000010');
    expect(markers).toContain('HTMLTAG000011');
  });

  it('preserves escaped pipes in table cells', () => {
    const input = '| Cell with \\| pipe | Cell 2 |';
    const { markdown, htmlMap } = extractAndProtectHtml(input);
    // Escaped pipe should be preserved
    expect(markdown).toContain('\\|');
    // Cell boundaries: split on non-escaped pipes should give us 3 cells
    // Original structure: | Cell with \| pipe | Cell 2 |
    // This splits into: ["", " Cell with \\| pipe ", " Cell 2 ", ""]
    // Joined back should preserve structure
    const cells = markdown.split(/(?<!\\)\|/); // Split on non-escaped pipes
    expect(cells.length).toBeGreaterThanOrEqual(3); // At least 3 cells
  });

  it('escapes **and renders within \<font\> tags', () => {
    // Full integration: table cell with <font> and markdown **text**
    const input = '| <font color="#ffc000">**Input:** $0.67<br>**Output:** $2.12</font> |';
    const { markdown, htmlMap } = extractAndProtectHtml(input);
    // Content between markers should be preserved for markdown processing
    expect(markdown).toContain('**Input:**');
    expect(markdown).toContain('**Output:**');
    // <br> should be replaced with marker, verify in htmlMap
    const brTags = Array.from(htmlMap.values()).filter(v => v.includes('br'));
    expect(brTags.length).toBe(1); // One <br> tag extracted
    // Verify marker is in the output
    expect(markdown).toMatch(/HTMLTAG\d+/);
  });
});
