/**
 * Splits document HTML into its top-level blocks and sanitizes each on its own,
 * so that typing only costs as much as the block that changed.
 */
import { sanitizeHtml } from './markdownEngine';
import { diagramLoadsRemote } from './remoteContent';

export type SanitizeCache = Map<string, string>;

export function splitHtmlBlocks(html: string): string[] {
  // A template runs no scripts and loads no images.
  const template = document.createElement('template');
  template.innerHTML = html;
  const text = document.createElement('div');
  return Array.from(template.content.childNodes, (node) => {
    if (node instanceof Element) return node.outerHTML;
    if (node.nodeType !== Node.TEXT_NODE) return '';
    text.textContent = node.textContent;
    return text.innerHTML;
  }).filter(Boolean);
}

/** `previous` is the cache returned for the last version of the document. */
export function sanitizeBlocks(rawHtml: string, previous: SanitizeCache = new Map(), sanitize = sanitizeHtml, blockRemote = false) {
  const cache: SanitizeCache = new Map();
  const blocks = splitHtmlBlocks(rawHtml).map((raw) => {
    const key = `${blockRemote}:${raw}`;
    const clean = cache.get(key) ?? previous.get(key) ?? sanitize(raw, blockRemote);
    cache.set(key, clean);
    return clean;
  });
  return { blocks, cache };
}

/** True if something in these sanitized blocks was not loaded. */
export function hasRemoteContent(blocks: string[]): boolean {
  return blocks.some((block) => {
    // A quick look first: most blocks have neither.
    if (!/data-block(ed)?-remote/.test(block)) return false;
    const template = document.createElement('template');
    template.innerHTML = block;
    return !!template.content.querySelector('[data-blocked-remote]') ||
      Array.from(template.content.querySelectorAll('code[data-block-remote]'))
        .some((code) => diagramLoadsRemote(code.textContent ?? ''));
  });
}
