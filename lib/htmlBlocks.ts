/**
 * Splits document HTML into its top-level blocks and sanitizes each on its own,
 * so that typing only costs as much as the block that changed.
 */
import { sanitizeHtml } from './markdownEngine';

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
export function sanitizeBlocks(rawHtml: string, previous: SanitizeCache = new Map(), sanitize = sanitizeHtml) {
  const cache: SanitizeCache = new Map();
  const blocks = splitHtmlBlocks(rawHtml).map((raw, index) => {
    // A <style> at the very start of a document is dropped, one further down is kept.
    const key = `${index > 0}:${raw}`;
    const clean = cache.get(key) ?? previous.get(key) ?? sanitize(raw, index > 0);
    cache.set(key, clean);
    return clean;
  });
  return { blocks, cache };
}
