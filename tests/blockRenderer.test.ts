/**
 * @vitest-environment jsdom
 */
import { describe, expect, it, vi } from 'vitest';
import { BlockRenderer } from '../lib/blockRenderer';
import { sanitizeBlocks } from '../lib/htmlBlocks';

const same = (block: string) => block;

function setup() {
  const container = document.createElement('div');
  const renderer = new BlockRenderer(container);
  const build = vi.fn<(wrapper: HTMLElement) => Promise<boolean>>(async () => true);
  const update = (blocks: string[]) => renderer.update(blocks, same, build);
  return { container, renderer, build, update };
}

describe('BlockRenderer', () => {
  it('builds only the block that changed and keeps the other elements', async () => {
    const { container, build, update } = setup();
    await update(['<p>a</p>', '<p>b</p>', '<p>c</p>']);
    const [a, , c] = Array.from(container.children);
    build.mockClear();
    await update(['<p>a</p>', '<p>B</p>', '<p>c</p>']);
    expect(build).toHaveBeenCalledTimes(1);
    expect(container.innerHTML).toBe('<p>a</p><p>B</p><p>c</p>');
    expect(container.children[0]).toBe(a);
    expect(container.children[2]).toBe(c);
  });

  it('gives identical blocks their own elements', async () => {
    const { container, update } = setup();
    await update(['<hr>', '<p>a</p>', '<hr>']);
    await update(['<hr>', '<hr>', '<p>a</p>', '<hr>']);
    expect(container.innerHTML).toBe('<hr><hr><p>a</p><hr>');
  });

  it('removes and reorders blocks', async () => {
    const { container, build, update } = setup();
    await update(['<p>a</p>', '<p>b</p>', '<p>c</p>']);
    build.mockClear();
    await update(['<p>c</p>', '<p>b</p>']);
    expect(container.innerHTML).toBe('<p>c</p><p>b</p>');
    expect(build).not.toHaveBeenCalled();
  });

  it('builds a block again if it could not be finished', async () => {
    const { build, update } = setup();
    build.mockResolvedValueOnce(false);
    await update(['<p>a</p>']);
    await update(['<p>a</p>']);
    expect(build).toHaveBeenCalledTimes(2);
  });

  it('discards an outdated update', async () => {
    const { container, renderer } = setup();
    let release!: () => void;
    const slow = renderer.update(['<p>old</p>'], same, () => new Promise((resolve) => { release = () => resolve(true); }));
    await renderer.update(['<p>new</p>'], same, async () => true);
    release();
    expect(await slow).toBe(false);
    expect(container.innerHTML).toBe('<p>new</p>');
  });
});

describe('sanitizeBlocks', () => {
  it('sanitizes only new blocks', () => {
    const sanitize = vi.fn((html: string) => html);
    const first = sanitizeBlocks('<p>a</p>\n<p>b</p>', new Map(), sanitize);
    sanitize.mockClear();
    const second = sanitizeBlocks('<p>a</p>\n<p>c</p>', first.cache, sanitize);
    expect(sanitize.mock.calls.map(([html]) => html)).toEqual(['<p>c</p>']);
    expect(second.blocks.join('')).toBe('<p>a</p>\n<p>c</p>');
  });

  it('removes scripts and handlers, and keeps text as text', () => {
    const { blocks } = sanitizeBlocks('<p>a</p><script>x()</script><img src="x" onerror="x()">&lt;b&gt;<!-- c -->');
    expect(blocks.join('')).toBe('<p>a</p><img src="x">&lt;b&gt;');
  });

  it('keeps a style that is not at the start', () => {
    expect(sanitizeBlocks('<p>a</p><style>p { color: red }</style>').blocks.join('')).toContain('<style>');
  });
});
