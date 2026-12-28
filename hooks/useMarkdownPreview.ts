import { useCallback, useEffect, useRef, useState } from 'react';
import { sanitizeBlocks, SanitizeCache } from '../lib/htmlBlocks';
import { parseMarkdown } from '../lib/markdownParser';
import { preprocessMarkdown } from '../lib/markdownPreprocess';

const DEBOUNCE_MS = 300;
/** Used instead while updates take long, so that they disturb typing less often. */
const SLOW_DEBOUNCE_MS = 600;
const SLOW_UPDATE_MS = 100;

const NOTHING = { html: '', blocks: [] as string[] };

/**
 * Turns Markdown into sanitized HTML, in a worker when possible.
 * Every request is numbered so that outdated results are ignored.
 */
export function useMarkdownPreview(markdown: string, documentId = '') {
  const [{ html, blocks }, setResult] = useState(NOTHING);
  const cache = useRef<SanitizeCache>(new Map());
  const sanitizeMs = useRef(0);
  const renderMs = useRef(0);
  const reportRenderTime = useCallback((ms: number) => { renderMs.current = ms; }, []);
  const [isProcessing, setIsProcessing] = useState(false);
  const [previewFailed, setPreviewFailed] = useState(false);
  const workerRef = useRef<Worker | null>(null);
  const requestId = useRef(0);
  const latestMarkdown = useRef(markdown);
  latestMarkdown.current = markdown;

  const finish = useCallback((id: number, result: () => string) => {
    if (id !== requestId.current) return;
    try {
      const raw = result();
      const start = performance.now();
      const clean = sanitizeBlocks(raw, cache.current);
      cache.current = clean.cache;
      setResult({ html: clean.blocks.join(''), blocks: clean.blocks });
      sanitizeMs.current = performance.now() - start;
      setPreviewFailed(false);
    } catch (error) {
      console.error('Preview error:', error);
      setPreviewFailed(true);
    }
    setIsProcessing(false);
  }, []);

  // Without a worker, parse on the main thread.
  const request = useCallback(async (content: string) => {
    const id = ++requestId.current;
    setIsProcessing(true);
    if (workerRef.current) {
      workerRef.current.postMessage({ id, content });
      return;
    }
    try {
      const rawHtml = await parseMarkdown(preprocessMarkdown(content));
      finish(id, () => rawHtml);
    } catch (error) {
      finish(id, () => { throw error; });
    }
  }, [finish]);

  const workerBroken = useRef(false);

  useEffect(() => {
    if (!workerBroken.current) {
      try {
        // Vite-compliant worker initialization
        const worker = new Worker(new URL('../workers/markdown.worker.ts', import.meta.url), { type: 'module' });
        worker.onmessage = (e) => {
          const { type, id, html, message } = e.data;
          finish(id, () => {
            if (type === 'error') throw new Error(message);
            return html;
          });
        };
        worker.onerror = (e) => {
          console.error('Worker runtime error:', e);
          workerBroken.current = true;
          worker.terminate();
          workerRef.current = null;
          request(latestMarkdown.current);
        };
        workerRef.current = worker;
      } catch (error) {
        console.warn('Failed to initialize worker, using main-thread fallback:', error);
        workerBroken.current = true;
      }
    }
    request(latestMarkdown.current);

    return () => {
      workerRef.current?.terminate();
      workerRef.current = null;
    };
  }, [finish, request]);

  // Debounced updates while typing. The first document is handled above.
  const sent = useRef(markdown);
  const shown = useRef(documentId);
  useEffect(() => {
    // Another document is shown at once, so that it is never exported under the wrong name.
    if (shown.current !== documentId) {
      shown.current = documentId;
      sent.current = markdown;
      request(markdown);
      return;
    }
    if (markdown === sent.current) return;
    const slow = sanitizeMs.current + renderMs.current > SLOW_UPDATE_MS;
    const timer = setTimeout(() => {
      sent.current = markdown;
      request(markdown);
    }, slow ? SLOW_DEBOUNCE_MS : DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [markdown, documentId, request]);

  return { html, blocks, isProcessing, previewFailed, reportRenderTime };
}
