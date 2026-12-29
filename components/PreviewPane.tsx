import React, { forwardRef, useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { StyleSettings, stylesToCSSVars, DEFAULT_STYLE_SETTINGS } from '../lib/styleSettings';
import clsx from 'clsx';
import { postProcessHtml } from '../lib/markdownEngine';
import { BlockRenderer } from '../lib/blockRenderer';
import { extractMkimgIds, replaceInternalImageSources } from '../lib/sessionImages';
import { getPageGeometry } from '../lib/print/geometry';
import { computePageBreaks } from '../lib/pageLines';

interface PreviewPaneProps {
  htmlBlocks: string[];
  styleSettings?: StyleSettings;
  showPageBreakLines?: boolean;
  orientation?: 'portrait' | 'landscape';
  imageSources?: Record<string, string>;
  /** How long the last update kept the page busy, roughly. */
  onRendered?: (ms: number) => void;
  /** The real number of pages, if Page Preview has counted them for this document. */
  pageCount?: number;
}

const PX_PER_MM = 96 / 25.4;
/** Elements that move to the next page instead of being cut. */
const UNBREAKABLE = 'table[data-split-short="never"], img, .mermaid-diagram, tbody, thead, .katex-display, .md-ws-space, .md-ws-row, .callout-title, h1, h2, h3, h4';
// Kept from the start: Paged.js switches ResizeObserver off while it lays out pages.
const SizeObserver = typeof ResizeObserver === 'undefined' ? undefined : ResizeObserver;

const NO_IMAGES: Record<string, string> = {};

export const PreviewPane = forwardRef<HTMLDivElement, PreviewPaneProps>(({
  htmlBlocks,
  styleSettings = DEFAULT_STYLE_SETTINGS,
  showPageBreakLines = false,
  orientation = 'portrait',
  imageSources = NO_IMAGES,
  onRendered,
  pageCount,
}, ref) => {
  const contentRef = useRef<HTMLDivElement>(null);
  const renderer = useRef<BlockRenderer | null>(null);
  const [pageBreaks, setPageBreaks] = useState<number[]>([]);
  const [renderCount, setRenderCount] = useState(0);
  const [retryCount, setRetryCount] = useState(0);

  // Only these settings change the elements. Colors, sizes and fonts are CSS variables.
  const { codeBlockLineNumbers, tableRepeatHeader, tableSplitShort, tableFitWidth, calloutColors } = styleSettings;
  const contentKey = JSON.stringify([codeBlockLineNumbers, tableRepeatHeader, tableSplitShort, tableFitWidth, calloutColors, retryCount]);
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

  // The lines are measured at the width of the paper, not of the window.
  const { contentWidthMm, contentHeightMm } = getPageGeometry(styleSettings, orientation);

  useEffect(() => {
    const content = contentRef.current;
    if (!showPageBreakLines || !content) {
      setPageBreaks([]);
      return;
    }

    const measure = () => {
      const top = content.getBoundingClientRect().top;
      const spanOf = (el: Element) => {
        const box = el.getBoundingClientRect();
        return { top: box.top - top, bottom: box.bottom - top };
      };
      const forced = Array.from(content.querySelectorAll('.page-break, hr.print-page-break'), (el) => spanOf(el).top);
      const unbreakable = Array.from(content.querySelectorAll(UNBREAKABLE), spanOf);
      const breaks = computePageBreaks(content.scrollHeight, contentHeightMm * PX_PER_MM, forced, unbreakable);
      // The lines are placed in the box around the content, which has padding.
      setPageBreaks(breaks.map((y) => y + content.offsetTop));
    };
    measure();
    // Images that load and fonts that arrive change the height.
    const observer = SizeObserver && new SizeObserver(measure);
    observer?.observe(content);
    return () => observer?.disconnect();
  }, [showPageBreakLines, contentWidthMm, contentHeightMm, renderCount]);

  return (
    <div
      ref={ref}
      // So that it can be scrolled with the keyboard.
      tabIndex={0}
      className={clsx(
        "h-full overflow-y-auto p-2 md:p-8 bg-canvas",
        "prose-preview-container"
      )}
    >
      <div
        className={clsx('prose-preview mx-auto shadow-sm p-4 md:p-10 min-h-full rounded-lg relative', styleSettings.plainBackgrounds && 'md-plain')}
        style={{
          ...stylesToCSSVars(styleSettings),
          ...(showPageBreakLines && {
            // The text width of the printed page, plus the padding of this box.
            width: `calc(min(var(--md-max-width), ${contentWidthMm}mm) + var(--preview-padding-x))`,
            maxWidth: 'none',
            '--page-lines-height': `${contentHeightMm}mm`,
          }),
        } as React.CSSProperties}
      >
        {/* Content container managed via ref for post-processing */}
        <div ref={contentRef} className={clsx(showPageBreakLines && 'page-lines')} />

        {/* Page break indicator lines */}
        {showPageBreakLines && pageBreaks.map((y, i) => (
          <div
            key={i}
            className="page-break-indicator"
            style={{ top: `${y}px` }}
          >
            <span className="page-break-indicator-label">
              about page {i + 2}{pageCount ? ` of ${pageCount}` : ''}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
});

PreviewPane.displayName = 'PreviewPane';
