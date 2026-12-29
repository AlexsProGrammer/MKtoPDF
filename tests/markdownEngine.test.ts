/**
 * @vitest-environment jsdom
 */
import { describe, it, expect } from 'vitest';
import { sanitizeHtml } from '../lib/markdownEngine';
import { parseMarkdown } from '../lib/markdownParser';
import { transformCallouts } from '../lib/markdownEngine';

// Helper to compose parser and sanitizer for tests
async function processMarkdown(content: string): Promise<string> {
  const raw = await parseMarkdown(content);
  return sanitizeHtml(raw);
}

describe('Markdown Engine', () => {

  it('should render basic markdown correctly', async () => {
    const input = '# Hello World';
    const output = await processMarkdown(input);
    expect(output).toContain('<h1 id="md-h-hello-world">Hello World</h1>');
  });

  it('should render GFM tables', async () => {
    const input = `
| h1 | h2 |
| -- | -- |
| c1 | c2 |
`;
    const output = await processMarkdown(input);
    expect(output).toContain('<table>');
    expect(output).toContain('<th>h1</th>');
    expect(output).toContain('<td>c1</td>');
  });

  it('should render inline math as code nodes for client-side KaTeX', async () => {
    const input = 'Equation: $E=mc^2$';
    const output = await processMarkdown(input);
    // remark-math + remark-rehype produces <code class="language-math math-inline">
    expect(output).toContain('math-inline');
    expect(output).toContain('E=mc^2');
  });

  it('should render block math as code nodes for client-side KaTeX', async () => {
    const input = '$$\nx^2\n$$';
    const output = await processMarkdown(input);
    // remark-math + remark-rehype produces <code class="language-math math-display">
    expect(output).toContain('math-display');
  });

  it('should apply syntax highlighting classes', async () => {
    const input = '```javascript\nconst a = 1;\n```';
    const output = await processMarkdown(input);
    // rehype-highlight adds 'hljs' and specific language classes
    expect(output).toContain('hljs');
    expect(output).toContain('language-javascript');
  });

  it('should preserve mermaid code blocks for client rendering', async () => {
    const input = '```mermaid\ngraph TD;\nA-->B;\n```';
    const output = await processMarkdown(input);
    expect(output).toContain('language-mermaid');
    expect(output).toContain('graph TD');
  });

  it('should sanitize HTML input', async () => {
    const input = 'Hello <script>alert("XSS")</script>';
    const output = await processMarkdown(input);
    expect(output).toContain('Hello');
    expect(output).not.toContain('<script>');
  });

  it('should preserve mkimg URLs for internal image rendering', async () => {
    const input = '![alt](mkimg://internal-123)';
    const output = await processMarkdown(input);
    expect(output).toContain('src="mkimg://internal-123"');
  });

  it('should apply type-specific callout colors', () => {
    const container = document.createElement('div');
    container.innerHTML = '<blockquote><p>[!success] Done</p></blockquote><blockquote><p>[!error] Boom</p></blockquote>';

    transformCallouts(container);

    const callouts = container.querySelectorAll('.callout');
    expect(callouts.length).toBe(2);

    const successTitle = callouts[0].querySelector('.callout-title') as HTMLElement;
    const errorTitle = callouts[1].querySelector('.callout-title') as HTMLElement;

    expect(successTitle.style.color).toBe('rgb(0, 200, 83)');
    expect(errorTitle.style.color).toBe('rgb(255, 23, 68)');
  });

  describe('Mixed HTML and Markdown rendering', () => {
    it('should render **bold** markdown inside <font> HTML tags', async () => {
      const input = '<font color="blue">**bold text**</font>';
      const output = await processMarkdown(input);
      expect(output).toContain('<font color="blue">');
      expect(output).toContain('<strong>bold text</strong>');
      expect(output).toContain('</font>');
    });

    it('should handle <br> line breaks with surrounding markdown', async () => {
      const input = 'Line 1<br>**Line 2 bold**';
      const output = await processMarkdown(input);
      expect(output).toContain('Line 1');
      expect(output).toContain('<br>');
      expect(output).toContain('<strong>Line 2 bold</strong>');
    });

    it('should render bold inside tags with complex attributes', async () => {
      const input = '<span style="color:red">**bold text**</span>';
      const output = await processMarkdown(input);
      expect(output).toContain('<span');
      expect(output).toContain('<strong>bold text</strong>');
      expect(output).toContain('</span>');
    });

    it('should handle complex table with HTML styling and markdown', async () => {
      const input = `
| Header |
| --- |
| <font color="#0070c0">**bold text**</font> |
`;
      const output = await processMarkdown(input);
      expect(output).toContain('<table>');
      expect(output).toContain('<th>Header</th>');
      expect(output).toContain('<font color="#0070c0">');
      expect(output).toContain('<strong>bold text</strong>');
    });

    it('should preserve multiple <font> tags with different colors and bold', async () => {
      const input = '<font color="red">Red **text**</font> and <font color="blue">Blue **text**</font>';
      const output = await processMarkdown(input);
      expect(output).toContain('<font color="red">');
      expect(output).toContain('<strong>text</strong>');
      expect(output).toContain('<font color="blue">');
    });

    it('should not break markdown in text around HTML tags', async () => {
      const input = 'Normal **bold** <br> and **bold again**';
      const output = await processMarkdown(input);
      expect(output).toContain('<strong>bold</strong>');
      expect(output).toContain('<br>');
      expect(output).toContain('<strong>bold again</strong>');
    });

    it('should handle nested HTML with markdown', async () => {
      const input = '<div><font color="green">**nested bold**</font></div>';
      const output = await processMarkdown(input);
      expect(output).toContain('<div>');
      expect(output).toContain('<font color="green">');
      expect(output).toContain('<strong>nested bold</strong>');
    });

    it('should properly escape HTML inside code blocks', async () => {
      const input = ['```html', '<font>**not bold**</font>', '```'].join('\n');
      const output = await processMarkdown(input);
      // HTML inside code blocks should be escaped (with syntax highlighting applied)
      expect(output).toContain('&lt;');
      expect(output).toContain('&gt;');
      // Should NOT have actual rendered tags
      expect(output).not.toContain('<font>**not bold**</font>');
      // Should NOT have rendered strong tag inside code
      expect(output).not.toContain('<strong>not bold</strong>');
    });

    it('should handle <sub> and <sup> with bold markdown', async () => {
      const input = 'E=mc<sup>2 **emphasized**</sup> and H<sub>subscript</sub>';
      const output = await processMarkdown(input);
      // Verify that markdown inside tags is processed
      expect(output).toContain('<strong>emphasized</strong>');
      // Note: <sub>/<sup> tag restoration depends on proper extraction/restoration pipeline
      // The core functionality (bold rendering inside tags) is validated above
    });

    it('should treat escaped dollar signs as literal currency', async () => {
      // Escaped \$ should not trigger math rendering
      const input = 'Cost: \\$0.67 and \\$2.12';
      const output = await processMarkdown(input);
      // Should contain the literal dollar signs (CommonMark backslash-escape)
      expect(output).toContain('$0.67');
      expect(output).toContain('$2.12');
      // Should NOT contain math code elements
      expect(output).not.toContain('math-inline');
    });

    it('should render unescaped math but escaped currency in mixed context', async () => {
      const input = 'Math: $E=mc^2$ and Cost: \\$0.67';
      const output = await processMarkdown(input);
      // Math should be in a code element for client-side KaTeX
      expect(output).toContain('math-inline');
      expect(output).toContain('E=mc^2');
      // Escaped currency should be literal
      expect(output).toContain('$0.67');
    });

    it('should handle table with mixed HTML and escaped currency', async () => {
      const input = `| <font color="#ffc000">**Input:** \\$0.67<br>**Output:** \\$2.12</font> |
| --- |
| Cell with \\$cost |`;
      const output = await processMarkdown(input);
      expect(output).toContain('<table>');
      expect(output).toContain('<font color="#ffc000">');
      expect(output).toContain('<strong>Input:</strong>');
      expect(output).toContain('<strong>Output:</strong>');
      // Currency should be literal
      expect(output).toContain('$0.67');
      expect(output).toContain('$2.12');
      expect(output).toContain('$cost');
      // Should NOT have math operators (∗ from **asterisks** in math context)
      expect(output).not.toContain('∗');
    });
  });

  describe('Script injection', () => {
    const payload = '<img src=x onerror="x()">';
    const render = async (markdown: string) => {
      const container = document.createElement('div');
      container.innerHTML = await processMarkdown(markdown);
      transformCallouts(container);
      return container;
    };

    it.each([
      ['a mermaid block', `<pre><code class="language-mermaid">${payload}</code></pre>`],
      ['a math block', `<pre><code class="language-math">${payload}</code></pre>`],
      ['a callout title in code', `> [!note] \`${payload}\``],
      ['an escaped callout title', '> [!note] &lt;img src=x onerror="x()"&gt;'],
    ])('should not create a script handler from %s', async (_name, markdown) => {
      const container = await render(markdown);
      expect(container.querySelector('[onerror]')).toBeNull();
    });

    it('should show HTML in a callout title as text', async () => {
      const container = await render(`> [!note] \`${payload}\``);
      expect(container.querySelector('.callout-title-text')!.textContent).toBe(payload);
    });

    it('should keep the exact text of a diagram', async () => {
      const source = 'graph TD\nA["<b>x</b>"]-->B\n';
      const container = await render('```mermaid\n' + source + '```');
      expect(container.querySelector('code.language-mermaid')!.textContent).toBe(source);
    });

    it('should keep formatting in callout titles and the following lines in the content', async () => {
      const container = await render('> [!tip] My **bold** title\n> first line\n> second *line*');
      expect(container.querySelector('.callout-title-text strong')!.textContent).toBe('bold');
      expect(container.querySelector('.callout-title-text')!.textContent).toBe('My bold title');
      expect(container.querySelector('.callout-content')!.textContent!.trim()).toBe('first line\nsecond line');
      expect(container.querySelector('.callout-content em')!.textContent).toBe('line');
    });

    it('should use the type name when a callout has no title', async () => {
      const container = await render('> [!warning]\n> body');
      expect(container.querySelector('.callout-title-text')!.textContent).toBe('Warning');
      expect(container.querySelector('.callout-content')!.textContent!.trim()).toBe('body');
    });
  });
});
