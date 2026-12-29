import { countText } from '../lib/textStats';

/** Counts apart from the preview, so that neither waits for the other. */
self.onmessage = (e: MessageEvent) => {
  const { id, content, from, to } = e.data ?? {};
  if (typeof content !== 'string') return;
  try {
    self.postMessage({ id, stats: countText(content, from, to) });
  } catch (error) {
    console.warn('Could not count the words:', error);
  }
};
