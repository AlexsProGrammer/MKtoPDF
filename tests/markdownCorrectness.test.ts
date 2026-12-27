/**
 * @vitest-environment jsdom
 */
import { describe, expect, it } from 'vitest';
import { extractAndProtectHtml, preprocessMarkdown, restoreHtml } from '../lib/markdownPreprocess';
import { parseMarkdown } from '../lib/markdownParser';
import { renderWorksheets, sanitizeHtml } from '../lib/markdownEngine';
import { parseInternalImageId } from '../lib/sessionImages';

/** The same steps as the app: preprocess, parse, sanitize. */
async function render(markdown: string): Promise<HTMLElement> {
  const container = document.createElement('div');
  container.innerHTML = sanitizeHtml(await parseMarkdown(preprocessMarkdown(markdown)));
  return container;
}

const mathCount = (el: HTMLElement) => el.querySelectorAll('code.language-math').length;

describe('HTML tags survive extraction', () => {
  it.each([
    '<div><b>a</b></div> t',
    '<span style="color:red"><span style="font-size:2em">x</span></span>',
    '<b>unclosed <i>both</i>',
    '| <b><i>a</i></b> | <span>b<br>c</span> |',
    '<sub>a<sup>b</sup></sub>',
    '<SPAN title="a>b">x</SPAN>',
    '<span title="$& $1">x</span>',
  ])('restores %s unchanged', (input) => {
    const { markdown, htmlMap } = extractAndProtectHtml(input);
    expect(restoreHtml(markdown, htmlMap)).toBe(input);
  });

  it.each(['`<br>`', '`<b>x</b>`', '> ```\n> <b>x</b>\n> ```'])('leaves tags in code alone: %s', (input) => {
    expect(extractAndProtectHtml(input).markdown).toBe(input);
  });
});

describe('prices and math', () => {
  it.each(['Costs $5 today and $10 tomorrow', '$5-$10', 'Only \\$5', '$ x $'])('%s is plain text', async (input) => {
    const el = await render(input);
    expect(mathCount(el)).toBe(0);
    expect(el.textContent).toBe(input.replace('\\$', '$'));
  });

  it('keeps $E=mc^2$ as math', async () => {
    expect((await render('$E=mc^2$')).querySelector('code.math-inline')!.textContent).toBe('E=mc^2');
  });

  it('does not highlight inside math', async () => {
    const el = await render('$a==b==c$');
    expect(el.querySelector('code.math-inline')!.textContent).toBe('a==b==c');
    expect(el.querySelector('mark')).toBeNull();
  });

  it('does not change links', async () => {
    const el = await render('https://x.y/?a==1==2');
    expect(el.querySelector('a')!.getAttribute('href')).toBe('https://x.y/?a==1==2');
    expect(el.querySelector('mark')).toBeNull();
  });

  it('highlights text that ends with a link', async () => {
    const el = await render('==see https://x.y==');
    expect(el.querySelector('mark a')!.getAttribute('href')).toBe('https://x.y');
  });

  it.each([
    '`$5` and `$HOME`',
    '<span title="$5 ==x==">t</span>',
    '$$\n\\text{$5 ==x==}\n$$',
    '```\n$5 ==x==\n```',
    '> ```\n> echo $HOME ==x==\n> ```',
    '    echo $HOME ==x==',
  ])('leaves %j untouched', (input) => {
    expect(preprocessMarkdown(input)).toBe(input);
  });

  it.each(['Type `$$` to start math.\n\nIt costs $5 or $6.', 'Lots of $$ here\n\nIt costs $5 or $6.'])(
    'a stray $$ does not switch processing off: %j',
    async (input) => {
      expect(mathCount(await render(input))).toBe(0);
    }
  );

  it('treats prices in nested list items as text', async () => {
    const el = await render('- Menu\n    - Soup $5 and bread $2');
    expect(mathCount(el)).toBe(0);
    expect(el.textContent).not.toContain('\\');
  });

  it('adds no backslashes inside raw HTML blocks', async () => {
    const el = await render('<table><tr><td>$5</td></tr></table>\n\n<pre>\n\necho $HOME\n</pre>');
    expect(el.textContent).not.toContain('\\');
  });
});

describe('worksheets', () => {
  const worksheet = async (input: string) => {
    const el = await render(input);
    renderWorksheets(el);
    return el;
  };

  it('builds one row per line', async () => {
    expect((await worksheet(':::lines[20]:::')).querySelectorAll('.md-ws-lines > .md-ws-row')).toHaveLength(20);
  });

  it('builds one SVG per grid row', async () => {
    const rows = (await worksheet(':::grid[5]:::')).querySelectorAll('.md-ws-grid > .md-ws-row');
    expect(rows).toHaveLength(5);
    rows.forEach((row) => expect(row.querySelectorAll('*')).toHaveLength(2)); // svg and path
  });

  it('sets the height of empty space', async () => {
    const space = (await worksheet(':::space[3]:::')).querySelector<HTMLElement>('.md-ws-space')!;
    expect(space.style.getPropertyValue('--ws-rows')).toBe('3');
  });

  it('keeps the text around a worksheet in its own paragraphs', async () => {
    const el = await worksheet('before\n:::lines[2]:::\nafter $5');
    expect(Array.from(el.children, (c) => c.tagName)).toEqual(['P', 'DIV', 'P']);
    expect(el.lastElementChild!.textContent).toBe('after $5');
  });
});

describe('headings and front matter', () => {
  it.each([
    ['# Title', 'md-h-title'],
    ['# Root', 'md-h-root'],
    ['# <b>Bold</b> title', 'md-h-bold-title'],
    ['# Über uns & mehr', 'md-h-über-uns--mehr'],
  ])('gives %s the id %s', async (input, id) => {
    expect((await render(input)).querySelector('h1')!.id).toBe(id);
  });

  it('points # links at the heading', async () => {
    const el = await render('[x](#title) [y](#über) [z](#title-1) [n](#nothing)\n\n# Title\n\n# Über\n\n# <i>Title</i>');
    expect(Array.from(el.querySelectorAll('a'), (a) => decodeURIComponent(a.getAttribute('href')!))).toEqual([
      '#md-h-title', '#md-h-über', '#md-h-title-1', '#nothing',
    ]);
  });

  it('keeps footnote links working', async () => {
    const el = await render('a[^1]\n\n[^1]: note');
    for (const a of Array.from(el.querySelectorAll('a'))) {
      expect(el.querySelector(a.getAttribute('href')!)).not.toBeNull();
    }
  });

  it('hides YAML front matter', async () => {
    const el = await render('---\ntitle: Secret\ntags:\n  - a\n---\n\ntext');
    expect(el.textContent!.trim()).toBe('text');
  });

  it('keeps text between two rulers', async () => {
    const el = await render('---\n\nvisible\n\n---');
    expect(el.textContent).toContain('visible');
    expect(el.querySelectorAll('hr')).toHaveLength(2);
  });

  it('keeps prose after a leading ruler', async () => {
    const el = await render('---\nJust a sentence.\n\nAnother one.\n---\n');
    expect(el.textContent).toContain('Just a sentence.');
  });
});

describe('image links', () => {
  it('returns null for a malformed link', () => {
    expect(parseInternalImageId('mkimg://%E0%A4%A')).toBeNull();
  });
});

describe('text directly after a tag', () => {
  it('may start with digits', async () => {
    expect((await render('a<br>2026')).textContent).toBe('a2026');
  });
});
