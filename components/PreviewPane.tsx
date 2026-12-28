import React, { forwardRef, useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { StyleSettings, stylesToCSSVars, DEFAULT_STYLE_SETTINGS } from '../lib/styleSettings';
import clsx from 'clsx';
import { postProcessHtml } from '../lib/markdownEngine';
import { BlockRenderer } from '../lib/blockRenderer';
import { extractMkimgIds, replaceInternalImageSources } from '../lib/sessionImages';

interface PreviewPaneProps {
  htmlBlocks: string[];
  styleSettings?: StyleSettings;
  showPageBreakLines?: boolean;
  orientation?: 'portrait' | 'landscape';
  imageSources?: Record<string, string>;
  /** How long the last update kept the page busy, roughly. */
  onRendered?: (ms: number) => void;
}

// A4 dimensions in mm, minus margins (20mm each side)
const PAGE_HEIGHTS = {
  portrait: 257,   // 297 - 40
  landscape: 170,  // 210 - 40
};

// Convert mm to px (at 96 DPI, 1mm ≈ 3.7795px)
const MM_TO_PX = 3.7795;

const NO_IMAGES: Record<string, string> = {};

export const PreviewPane = forwardRef<HTMLDivElement, PreviewPaneProps>(({
  htmlBlocks,
  styleSettings = DEFAULT_STYLE_SETTINGS,
  showPageBreakLines = false,
  orientation = 'portrait',
  imageSources = NO_IMAGES,
  onRendered,
}, ref) => {
  const contentRef = useRef<HTMLDivElement>(null);
  const renderer = useRef<BlockRenderer | null>(null);
  const [pageBreaks, setPageBreaks] = useState<number[]>([]);
  const [renderCount, setRenderCount] = useState(0);
  const [retryCount, setRetryCount] = useState(0);

  // Only these settings change the elements. Colors, sizes and fonts are CSS variables.
  const { codeBlockLineNumbers, tableRepeatHeader, calloutColors } = styleSettings;
  const contentKey = JSON.stringify([codeBlockLineNumbers, tableRepeatHeader, calloutColors, retryCount]);
  const settingsRef = useRef(styleSettings);
  settingsRef.current = styleSettings;

  useEffect(() => {
    const container = contentRef.current;
    if (!container) return;
    renderer.current ??= new BlockRenderer(container);
    const settings = settingsRef.current;
    const start = performance.now();

    const keyOf = (block: string) => {
      const images = block.includes('mkimg:') ? extractMkimgIds(block).map((id) => imageSources[id]).join() : '';
      return `${contentKey}\n${images}\n${block}`;
    };
    const build = async (wrapper: HTMLElement) => {
      let complete = true;
      try {
        await postProcessHtml(wrapper, settings);
      } catch (error) {
        console.warn('Post-processing failed:', error);
        complete = false;
        toast.error('Parts of the preview could not be loaded.', {
          id: 'preview-load',
          action: { label: 'Try again', onClick: () => setRetryCount((n) => n + 1) },
        });
      }
      replaceInternalImageSources(wrapper, imageSources);
      return complete;
    };

    renderer.current.update(htmlBlocks, keyOf, build).then((current) => {
      if (!current) return;
      setRenderCount((n) => n + 1);
      // Measured after the browser has laid the new content out.
      requestAnimationFrame(() => setTimeout(() => onRendered?.(performance.now() - start)));
    });
  }, [htmlBlocks, contentKey, imageSources, onRendered]);

  useEffect(() => {
    const content = contentRef.current;
    if (!showPageBreakLines || !content) {
      setPageBreaks([]);
      return;
    }

    const pageHeightPx = PAGE_HEIGHTS[orientation] * MM_TO_PX;
    const contentHeight = content.scrollHeight;
    const breaks: number[] = [];

    // Find all explicit page-break elements in the DOM
    const containerTop = content.getBoundingClientRect().top;
    const explicit = Array.from(content.querySelectorAll('.page-break, hr.print-page-break'))
      .map((el) => el.getBoundingClientRect().top - containerTop)
      .sort((a, b) => a - b);

    // Combine explicit page breaks with natural page height overflows
    let lastBreakY = 0;
    let next = 0;
    while (lastBreakY < contentHeight) {
      const natural = lastBreakY + pageHeightPx;
      if (next < explicit.length && explicit[next] < natural && explicit[next] > lastBreakY) {
        breaks.push(explicit[next]);
        lastBreakY = explicit[next++];
      } else {
        if (natural < contentHeight) breaks.push(natural);
        lastBreakY = natural;
        while (next < explicit.length && explicit[next] <= lastBreakY) next++;
      }
    }
    setPageBreaks(breaks);
  }, [showPageBreakLines, orientation, renderCount]);

  return (
    <div
      ref={ref}
      className={clsx(
        "h-full overflow-y-auto p-8 bg-gray-50",
        "prose-preview-container"
      )}
    >
      <div
        className="prose-preview mx-auto shadow-sm p-10 min-h-full rounded-lg relative"
        style={stylesToCSSVars(styleSettings) as React.CSSProperties}
      >
        {/* Content container managed via ref for post-processing */}
        <div ref={contentRef} />

        {/* Page break indicator lines */}
        {showPageBreakLines && pageBreaks.map((y, i) => (
          <div
            key={i}
            className="page-break-indicator"
            style={{ top: `${y}px` }}
          >
            <span className="page-break-indicator-label">
              Page {i + 1} → {i + 2}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
});

PreviewPane.displayName = 'PreviewPane';
