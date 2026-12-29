// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { hasRemoteContent, sanitizeBlocks } from '../lib/htmlBlocks';
import { postProcessHtml, sanitizeHtml } from '../lib/markdownEngine';
import { diagramLoadsRemote, isRemoteUrl, stripRemote } from '../lib/remoteContent';

const parse = (html: string) => {
  const template = document.createElement('template');
  template.innerHTML = html;
  return template.content;
};
const blocked = (html: string) => sanitizeHtml(html, true);

/** Every place that would make the browser load something from another server. */
function loadable(html: string): string[] {
  const found: string[] = [];
  parse(html).querySelectorAll('*').forEach((el) => {
    if (el.tagName === 'STYLE') found.push('<style>');
    for (const { name, value } of Array.from(el.attributes)) {
      if (name.startsWith('data-') || name === 'alt' || (name === 'href' && el.tagName === 'A')) continue;
      if (/evil\.example/.test(value)) found.push(`${el.tagName} ${name}`);
    }
  });
  return found;
}

describe('isRemoteUrl', () => {
  it.each([
    'https://evil.example/x.png',
    'HTTP://evil.example/x.png',
    '//evil.example/x.png',
    '\\\\evil.example/x.png',
    ' \thttps://evil.example/x.png',
    'ht\ntps://evil.example/x.png',
    'ftp://evil.example/x.png',
  ])('knows that %j is on another server', (url) => expect(isRemoteUrl(url)).toBe(true));

  it.each(['data:image/png;base64,AA==', 'blob:http://localhost:3000/1', 'mkimg://img-1', 'picture.png', '/local.png', '#part'])(
    'knows that %j is not',
    (url) => expect(isRemoteUrl(url)).toBe(false),
  );
});

describe('blocking remote content while sanitizing', () => {
  it.each([
    ['img', '<img src="https://evil.example/x.png">'],
    ['srcset', '<img srcset="https://evil.example/x.png 2x">'],
    ['an address without a scheme', '<img src="//evil.example/x.png">'],
    ['a style attribute', '<div style="background:url(https://evil.example/x.png)">a</div>'],
    ['an escaped style attribute', '<div style="background:u\\72l(https://evil.example/x.png)">a</div>'],
    ['image-set', '<div style=\'background-image:image-set("https://evil.example/x.png" 1x)\'>a</div>'],
    ['an SVG image', '<svg><image href="https://evil.example/x.png"/></svg>'],
    ['an SVG image with xlink', '<svg><image xlink:href="https://evil.example/x.png"/></svg>'],
    ['an SVG paint', '<svg><rect fill="url(https://evil.example/x.svg#a)"/></svg>'],
    ['a video poster', '<video poster="https://evil.example/x.png"></video>'],
    ['a video source', '<video><source src="https://evil.example/x.mp4"></video>'],
    ['an image input', '<input type="image" src="https://evil.example/x.png">'],
    ['a table background', '<table background="https://evil.example/x.png"><tr><td>a</td></tr></table>'],
    ['a style element', '<p>a</p><style>body { background: url(https://evil.example/x.png) }</style>'],
    ['a style element at the start', '<style>@import "https://evil.example/x.css";</style><p>a</p>'],
  ])('covers %s', (_name, html) => {
    expect(loadable(blocked(html))).toEqual([]);
  });

  it('marks what it blocked and keeps the address for later', () => {
    const img = parse(blocked('<img src="https://evil.example/x.png" alt="Chart">')).querySelector('img')!;
    expect(img.getAttribute('data-remote-src')).toBe('https://evil.example/x.png');
    expect(img.getAttribute('data-blocked-remote')).toBe('Chart (evil.example)');
  });

  it.each([
    '<img src="data:image/png;base64,AA==">',
    '<img src="blob:http://localhost:3000/1">',
    '<img src="mkimg://img-1">',
    '<p style="color:#ff0000;text-align:center">a</p>',
    '<span style="font-family:\'My; Font\', sans-serif;font-size:18px">a</span>',
    '<a href="https://example.com/page">a link</a>',
  ])('leaves %s unchanged', (html) => {
    expect(blocked(html)).toBe(sanitizeHtml(html));
    expect(blocked(html)).not.toContain('data-blocked-remote');
  });

  it('keeps remote images that are allowed, without telling where they are read', () => {
    const img = parse(sanitizeHtml('<img src="https://example.com/x.png">')).querySelector('img')!;
    expect(img.getAttribute('src')).toBe('https://example.com/x.png');
    expect(img.getAttribute('referrerpolicy')).toBe('no-referrer');
  });

  it('removes style elements also when remote images are allowed', () => {
    expect(sanitizeHtml('<p>a</p><style>p { color: red }</style>')).toBe('<p>a</p>');
  });

  it('does not reuse the result of the other choice', () => {
    const html = '<p><img src="https://evil.example/x.png"></p>';
    const first = sanitizeBlocks(html, new Map(), undefined, false);
    const second = sanitizeBlocks(html, first.cache, undefined, true);
    expect(loadable(second.blocks.join(''))).toEqual([]);
  });

  it('tells whether something was blocked', () => {
    expect(hasRemoteContent([blocked('<img src="https://evil.example/x.png">')])).toBe(true);
    expect(hasRemoteContent([blocked('<p>data-blocked-remote https://evil.example</p>')])).toBe(false);
    const diagram = blocked('<pre><code class="language-mermaid">graph TD\nA["&lt;img src=\'https://evil.example/x.png\'&gt;"]</code></pre>');
    expect(hasRemoteContent([diagram])).toBe(true);
  });
});

describe('diagrams that load from another server', () => {
  it.each([
    'graph TD\nA["<img src=\'https://evil.example/x.png\'>"]',
    'graph TD\nA["<img/src=//evil.example/x.png>"]',
    'graph TD\nA["<img src=\'https#colon;//evil.example/x.png\'>"]',
    'graph TD\nA["<img src=\'&#104;ttps://evil.example/x.png\'>"]',
    'graph TD\nA-->B\nstyle A fill:url(https://evil.example/x.svg)',
    'graph TD\nA-->B\nclassDef big background-image:url(//evil.example/x.png)',
    '%%{init: {"themeCSS": ".node { background: \\u0075rl(https://evil.example/x.png) }"}}%%\ngraph TD\nA-->B',
    '%%{init: {"themeCSS": "@import \'https://evil.example/x.css\';"}}%%\ngraph TD\nA-->B',
    '---\nconfig:\n  themeCSS: ".a { background: \\x75rl(//evil.example/x) }"\n---\ngraph TD\nA-->B',
  ])('finds %j', (source) => expect(diagramLoadsRemote(source)).toBe(true));

  it.each([
    'graph TD\nA["one<br/>two"]-->B',
    'graph TD\nA-->B\nclick A "https://example.com" "A link"',
    'sequenceDiagram\n A->>B: GET https://example.com/api',
    'graph TD\nA["<img src=\'data:image/png;base64,AA==\'>"]',
  ])('leaves %j alone', (source) => expect(diagramLoadsRemote(source)).toBe(false));

  it('is not drawn while blocked, and says so', async () => {
    const container = document.createElement('div');
    container.innerHTML = blocked('<pre><code class="language-mermaid">graph TD\nA["&lt;img src=\'https://evil.example/x.png\'&gt;"]</code></pre>');
    await postProcessHtml(container);
    expect(container.querySelector('.mermaid-diagram, pre')).toBeNull();
    expect(container.querySelector('.remote-blocked')!.textContent).toContain('Diagram not drawn');
  });

  it('is cleaned after drawing as well', () => {
    const root = document.createElement('div');
    root.innerHTML = '<svg><style>.a{fill:url(#arrow)} @import url(https://evil.example/a.css); .b{background:url("https://evil.example/b")}</style>'
      + '<image href="https://evil.example/x.png"></image><path marker-end="url(#arrow)"></path></svg>';
    stripRemote(root);
    // The note of what was blocked may name the website.
    expect(root.innerHTML.replace(/ data-[\w-]+="[^"]*"/g, '')).not.toContain('evil.example');
    expect(root.innerHTML).toContain('url(#arrow)');
    expect(root.querySelector('path')!.getAttribute('marker-end')).toBe('url(#arrow)');
  });
});

describe('blocked images', () => {
  it('become a placeholder with their text and website', async () => {
    const container = document.createElement('div');
    container.innerHTML = blocked('<p><img src="https://evil.example/x.png" alt="Chart"></p>');
    await postProcessHtml(container);
    expect(container.querySelector('img')).toBeNull();
    expect(container.querySelector('.remote-blocked')!.textContent).toBe('Image not loaded: Chart (evil.example)');
  });
});
