import { parseMarkdown } from '../lib/markdownParser';
import { preprocessMarkdown } from '../lib/markdownPreprocess';

/**
 * Worker message handler.
 * Receives { id, content }, pre-processes it (==mark== syntax), then parses to HTML
 * and posts back the result (or error) with the same id.
 */
self.onmessage = async (e: MessageEvent) => {
  const { id, content } = e.data ?? {};

  // Basic validation
  if (typeof content !== 'string') {
    return;
  }

  try {
    // Pre-process ==highlight== syntax before parsing
    const preprocessed = preprocessMarkdown(content);
    const rawHtml = await parseMarkdown(preprocessed);
    self.postMessage({ type: 'success', id, html: rawHtml });
  } catch (error) {
    self.postMessage({ type: 'error', id, message: (error as Error).message });
  }
};
