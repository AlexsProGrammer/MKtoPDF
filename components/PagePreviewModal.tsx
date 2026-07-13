import React, { useEffect, useRef, useState } from 'react';
import { X, FileText, Check } from 'lucide-react';
import { StyleSettings, stylesToCSSVars, DEFAULT_STYLE_SETTINGS, buildFontFaceRules } from '../lib/styleSettings';
import { buildPageRules, hasCustomHeaderFooter } from '../lib/headerFooter';
import { postProcessHtml } from '../lib/markdownEngine';
import { Previewer } from 'pagedjs';
import { ensureTableHeaderRepeatHandlerRegistered } from '../lib/pagedTableHeaderHandler';
import { ensureTableFillHandlerRegistered } from '../lib/pagedTableFillHandler';
import { replaceInternalImageSources } from '../lib/sessionImages';

const A4_DIMENSIONS_MM = {
  portrait: { width: 210, height: 297 },
  landscape: { width: 297, height: 210 },
} as const;

function getPreviewPageGeometry(orientation: 'portrait' | 'landscape', hasHeaderOrFooter: boolean) {
  const marginMm = hasHeaderOrFooter ? 18 : 20;
  const page = A4_DIMENSIONS_MM[orientation];

  return {
    marginMm,
    contentWidthMm: page.width - marginMm * 2,
  };
}

async function runPagedPreviewWithoutResizeObserver<T>(run: () => Promise<T>): Promise<T> {
  const originalResizeObserver = (globalThis as any).ResizeObserver;

  try {
    (globalThis as any).ResizeObserver = undefined;
    return await run();
  } finally {
    (globalThis as any).ResizeObserver = originalResizeObserver;
  }
}

interface PagePreviewModalProps {
  isOpen: boolean;
  onClose: () => void;
  htmlContent: string;
  initialOrientation: 'portrait' | 'landscape';
  styleSettings?: StyleSettings;
  imageSources?: Record<string, string>;
  docTitle?: string;
}

export const PagePreviewModal: React.FC<PagePreviewModalProps> = ({
  isOpen,
  onClose,
  htmlContent,
  initialOrientation,
  styleSettings,
  imageSources = {},
  docTitle,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const previewerRef = useRef<Previewer | null>(null);
  const renderRunIdRef = useRef(0);
  
  const [isRendering, setIsRendering] = useState(false);
  const [orientation, setOrientation] = useState<'portrait' | 'landscape'>(initialOrientation);

  // Ref updated synchronously on every render so renderPreview always reads
  // the current orientation at call-time, not a stale closure value captured
  // when the setTimeout was created. This prevents the race where the sync
  // effect (setOrientation) and the render effect both fire on modal open:
  // the 50 ms timer would otherwise fire with the old orientation before
  // React's re-render can cancel it.
  const renderOrientationRef = useRef<'portrait' | 'landscape'>(initialOrientation);
  renderOrientationRef.current = orientation;  // inline — runs before any effect

  const settings = styleSettings || DEFAULT_STYLE_SETTINGS;

  const debugEnabled = (() => {
    try {
      return window.localStorage.getItem('MKTOPDF_EXPORT_DEBUG') === '1';
    } catch {
      return false;
    }
  })();

  const debugLog = (message: string, payload?: unknown) => {
    if (!debugEnabled) {
      return;
    }

    if (typeof payload === 'undefined') {
      console.debug(`[MKtoPDF preview] ${message}`);
      return;
    }

    console.debug(`[MKtoPDF preview] ${message}`, payload);
  };

  const destroyPreviewer = (reason: string) => {
    if (!previewerRef.current) {
      return;
    }

    debugLog('destroying previewer', { reason });

    try {
      (previewerRef.current as any).chunker?.destroy?.();
    } catch (err) {
      debugLog('chunker destroy warning', err);
    }

    try {
      (previewerRef.current as any).polisher?.destroy?.();
    } catch (err) {
      debugLog('polisher destroy warning', err);
    }

    previewerRef.current = null;
  };

  const patchPagedJSPreviewer = (previewer: any) => {
    try {
      const layoutMethod = previewer?.chunker?.layoutMethod;
      if (!layoutMethod || typeof layoutMethod.createBreakToken !== 'function') {
        return;
      }

      const originalCreateBreakToken = layoutMethod.createBreakToken.bind(layoutMethod);
      layoutMethod.createBreakToken = (overflow: unknown, rendered: unknown, source: unknown) => {
        try {
          return originalCreateBreakToken(overflow, rendered, source);
        } catch (err) {
          if (
            err instanceof TypeError &&
            typeof err.message === 'string' &&
            err.message.includes('getAttribute')
          ) {
            debugLog('PagedJS createBreakToken recovered from getAttribute TypeError', err);
            return;
          }
          throw err;
        }
      };
    } catch (err) {
      debugLog('Failed to patch PagedJS Previewer at runtime', err);
    }
  };

  const applyRetryPageBreaks = (container: HTMLElement) => {
    for (const heading of Array.from(container.querySelectorAll('h2:not([data-paged-retry-break])'))) {
      const element = heading as HTMLElement;
      element.setAttribute('data-paged-retry-break', '1');
      element.style.breakBefore = 'page';
      element.style.pageBreakBefore = 'always';
    }
  };

  // Sync orientation when modal opens
  useEffect(() => {
    if (isOpen) {
      setOrientation(initialOrientation);
    }
  }, [isOpen, initialOrientation]);

  useEffect(() => {
    if (!isOpen || !containerRef.current) return;

    // Small delay to ensure the DOM is mounted before rendering
    const timeoutId = setTimeout(() => {
      renderPreview();
    }, 50);

    return () => {
      clearTimeout(timeoutId);
    };
  }, [isOpen, htmlContent, orientation, settings]);

  useEffect(() => {
    if (isOpen) {
      return;
    }

    renderRunIdRef.current += 1;
    destroyPreviewer('modal-closed');
    if (containerRef.current) {
      containerRef.current.innerHTML = '';
    }
  }, [isOpen]);

  useEffect(() => {
    return () => {
      renderRunIdRef.current += 1;
      destroyPreviewer('component-unmount');
    };
  }, []);

  const renderPreview = async () => {
    if (!containerRef.current) return;

    const runId = ++renderRunIdRef.current;

    destroyPreviewer('before-new-render');

    await ensureTableHeaderRepeatHandlerRegistered();
    await ensureTableFillHandlerRegistered();

    setIsRendering(true);
    
    // Clear previous content
    containerRef.current.innerHTML = '';

    // Construct CSS variables and @page rules
    const cssVars = stylesToCSSVars(settings);
    const cssVarString = Object.entries(cssVars)
      .map(([key, val]) => `${key}: ${val};`)
      .join('\n');
    const hasHeaderOrFooter = hasCustomHeaderFooter(settings);
    const geometry = getPreviewPageGeometry(renderOrientationRef.current, hasHeaderOrFooter);
    debugLog('preview geometry', {
      runId,
      orientation: renderOrientationRef.current,
      hasHeaderOrFooter,
      marginMm: geometry.marginMm,
      contentWidthMm: geometry.contentWidthMm,
      maxContentWidthPx: settings.maxContentWidth,
    });

    const pageRules = `
      ${buildFontFaceRules(settings.customFonts)}

      ${buildPageRules(settings, renderOrientationRef.current, { marginMm: geometry.marginMm, docName: docTitle })}

      :root {
        --md-export-content-width: ${geometry.contentWidthMm}mm;
      }

      /* Essential PagedJS Styles */
      .pagedjs_page {
        background-color: ${settings.backgroundColor || '#ffffff'};
        box-shadow: 0 4px 6px -1px rgba(0, 0, 0, 0.1), 0 2px 4px -1px rgba(0, 0, 0, 0.06);
        margin-bottom: 2rem;
        flex: none;
      }

      .pagedjs_pages {
        display: flex;
        flex-direction: column;
        align-items: center;
        padding: 2rem;
        width: 100%;
      }

      /* Re-apply root variables to pagedjs pages */
      .pagedjs_page {
        ${cssVarString}
      }
      
      /* Ensure content uses variables and whitespace is preserved */
      .pagedjs_page .prose-preview {
         ${cssVarString}
        width: 100%;
        max-width: 100%;
        box-sizing: border-box;
         word-wrap: break-word;
      }
      
      /* Hide PagedJS UI elements we don't need */
      .pagedjs_margin-content { font-size: 9pt; }

      /* Inlined prose styles — exact match with index.html (PagedJS-safe: no color-mix, no transition) */
      /* :is() covers both: .prose-preview wrapper present AND absent (PagedJS places children directly into .pagedjs_page_content) */
      .prose-preview, .pagedjs_page_content {
        font-family: var(--md-font-family, 'Inter', ui-sans-serif, system-ui, sans-serif);
        font-size: var(--md-font-size, 16px);
        line-height: var(--md-line-height, 1.6);
        color: var(--md-text-color, #334155);
        background-color: var(--md-bg-color, #ffffff);
        width: 100%;
        max-width: min(var(--md-max-width, 900px), var(--md-export-content-width));
        box-sizing: border-box;
        margin: 0 auto;
      }
      :is(.prose-preview, .pagedjs_page_content) h1 {
        font-size: 2em; font-weight: 800;
        font-family: var(--md-heading-font-family, var(--md-font-family));
        margin-bottom: 0.5em; margin-top: 1.2em;
        color: var(--md-h1-color, var(--md-heading-color, #1e293b));
        letter-spacing: -0.02em;
        border-bottom: 2px solid var(--md-accent-color, #4f46e5);
        padding-bottom: 0.2em;
      }
      :is(.prose-preview, .pagedjs_page_content) h2 {
        font-size: 1.5em; font-weight: 700;
        font-family: var(--md-heading-font-family, var(--md-font-family));
        margin-bottom: 0.5em; margin-top: 1.5em;
        color: var(--md-h2-color, var(--md-heading-color, #1e293b));
        letter-spacing: -0.01em;
        border-bottom: 1px solid #e2e8f0;
        padding-bottom: 0.15em;
      }
      :is(.prose-preview, .pagedjs_page_content) h3 { font-size: 1.25em; font-weight: 600; font-family: var(--md-heading-font-family, var(--md-font-family)); margin-bottom: 0.4em; margin-top: 1.3em; color: var(--md-h3-color, var(--md-heading-color, #1e293b)); }
      :is(.prose-preview, .pagedjs_page_content) h4 { font-size: 1.1em; font-weight: 600; font-family: var(--md-heading-font-family, var(--md-font-family)); margin-bottom: 0.3em; margin-top: 1em; color: var(--md-h4-color, var(--md-heading-color, #1e293b)); }
      :is(.prose-preview, .pagedjs_page_content) p { margin-bottom: 1em; line-height: var(--md-line-height, 1.6); text-align: var(--md-p-align, left); }
      :is(.prose-preview, .pagedjs_page_content) a { color: var(--md-link-color, var(--md-accent-color, #4f46e5)); text-decoration: underline; text-underline-offset: 2px; }
      :is(.prose-preview, .pagedjs_page_content) strong { font-weight: 700; }
      :is(.prose-preview, .pagedjs_page_content) em { font-style: italic; }

      /* Lists */
      :is(.prose-preview, .pagedjs_page_content) ul { list-style-type: disc; margin-left: 1.5em; margin-bottom: 1em; }
      :is(.prose-preview, .pagedjs_page_content) ol { list-style-type: decimal; margin-left: 1.5em; margin-bottom: 1em; }
      :is(.prose-preview, .pagedjs_page_content) li { margin-bottom: 0.3em; }
      :is(.prose-preview, .pagedjs_page_content) li > ul, :is(.prose-preview, .pagedjs_page_content) li > ol { margin-top: 0.3em; margin-bottom: 0; }

      /* Task Lists */
      :is(.prose-preview, .pagedjs_page_content) input[type="checkbox"] { width: 1.15em; height: 1.15em; border: 2px solid #94a3b8; border-radius: 4px; margin-top: 0.2em; margin-right: 0.5em; }

      /* Blockquotes */
      :is(.prose-preview, .pagedjs_page_content) blockquote { border-left: 4px solid #cbd5e1; padding: 0.5em 1em; color: #64748b; font-style: italic; margin: 1em 0; background: #f8fafc; border-radius: 0 8px 8px 0; }
      :is(.prose-preview, .pagedjs_page_content) blockquote > p:last-child { margin-bottom: 0; }

      /* Code */
      :is(.prose-preview, .pagedjs_page_content) code { background-color: var(--md-code-bg, #f6f8fa); color: var(--md-code-color, inherit); padding: 0.15em 0.4em; border-radius: 5px; font-family: 'Fira Code', 'JetBrains Mono', ui-monospace, monospace; font-size: 0.875em; border: 1px solid #e2e8f0; }
      :is(.prose-preview, .pagedjs_page_content) pre { background-color: var(--md-code-bg, #f6f8fa); padding: 1em 1.25em; border-radius: 10px; overflow-x: auto; margin-bottom: 1.25em; border: 1px solid #e2e8f0; white-space: var(--md-code-white-space, pre-wrap); word-break: break-word; overflow-wrap: anywhere; }
      :is(.prose-preview, .pagedjs_page_content) pre code { background-color: transparent; padding: 0; border: none; font-size: 0.9em; white-space: inherit; }

      .code-block-wrapper { position: relative; margin-bottom: 1.25em; break-inside: auto; page-break-inside: auto; }
      .code-block-wrapper.has-line-numbers pre code { display: block; }
      .code-block-wrapper.has-line-numbers .code-line { display: block; position: relative; min-height: calc(1em * var(--md-line-height, 1.6)); padding-left: var(--code-gutter-width, 3ch); }
      .code-block-wrapper.has-line-numbers .code-line::before { content: attr(data-line); position: absolute; top: 0; left: 0; width: calc(var(--code-gutter-width, 3ch) - 0.75em); text-align: right; color: #94a3b8; user-select: none; }
      .code-block-wrapper.has-line-numbers .code-line::after { content: ''; position: absolute; top: 0; bottom: 0; left: calc(var(--code-gutter-width, 3ch) - 0.5em); width: 1px; background: #e2e8f0; }


      /* Tables */
      :is(.prose-preview, .pagedjs_page_content) table { border-collapse: separate; border-spacing: 0; width: 100%; margin: 1.25em 0; border-radius: 10px; border: 1px solid var(--md-table-border, #e2e8f0); break-inside: auto; page-break-inside: auto; }
      :is(.prose-preview, .pagedjs_page_content) th, :is(.prose-preview, .pagedjs_page_content) td { border-bottom: 1px solid var(--md-table-border, #e2e8f0); border-right: 1px solid var(--md-table-border, #e2e8f0); padding: 10px 14px; text-align: left; }
      :is(.prose-preview, .pagedjs_page_content) th:last-child, :is(.prose-preview, .pagedjs_page_content) td:last-child { border-right: none; }
      /* NOTE: PagedJS's NthOfType CSS handler naively splits selectors on ","
         without tracking parenthesis depth, so any selector combining :is(...)
         with :nth-of-type()/:last-of-type()/:first-of-type() crashes its CSS
         parser. These two rules must stay fully spelled out (no :is()). */
      .prose-preview tbody:last-of-type td, .pagedjs_page_content tbody:last-of-type td { border-bottom: none; }
      /* NOTE: break-inside: avoid is intentionally NOT set on tbody/thead here.
         Row cohesion (never splitting a row's cells mid-content) and table
         fill/threshold behavior are handled entirely by the custom PagedJS
         onOverflow hook in lib/pagedTableFillHandler.ts — PagedJS's native
         break-inside:avoid handling has a bug where its overflow walker
         skips past avoid-marked elements even when THEY are the ones
         overflowing, which caused whole tables to be pushed to the next
         page instead of splitting at the correct row. */
      :is(.prose-preview, .pagedjs_page_content) th { background: var(--md-table-header-bg, #f1f5f9); font-weight: 600; font-size: 0.9em; text-transform: uppercase; letter-spacing: 0.03em; color: var(--md-table-header-color, #475569); }
      .prose-preview tbody:nth-of-type(even) td, .pagedjs_page_content tbody:nth-of-type(even) td { background-color: var(--md-table-stripe-bg, #fafbfc); }
      :is(.prose-preview, .pagedjs_page_content) .md-table-cell-line { display: block; }
      :is(.prose-preview, .pagedjs_page_content) .md-table-cell-line:not(:last-child) { margin-bottom: 0.35em; }

      /* Horizontal Rule */
      :is(.prose-preview, .pagedjs_page_content) hr { border: none; height: 3px; background: var(--md-accent-color, #4f46e5); margin: 2em 0; border-radius: 2px; opacity: 0.5; }

      /* Images */
      :is(.prose-preview, .pagedjs_page_content) img { max-width: 100%; height: auto; border-radius: 10px; margin: 1.5em auto; display: block; }

      /* Page Break */
      .page-break, hr.print-page-break { break-before: page; page-break-before: always; height: 0; margin: 0; padding: 0; border: none; visibility: hidden; }

      /* Callout Styles */
      .callout { border: 1px solid rgba(68, 138, 255, 0.3); border-left: 4px solid #448aff; border-radius: 10px; margin: 1.25em 0; overflow: hidden; background: rgba(68, 138, 255, 0.05); }
      .callout-title { display: flex; align-items: center; gap: 0.5em; padding: 0.65em 1em; font-weight: 700; font-size: 0.95em; color: #448aff; background: rgba(68, 138, 255, 0.1); border-bottom: 1px solid rgba(68, 138, 255, 0.15); }
      .callout-icon { font-size: 1.1em; flex-shrink: 0; }
      .callout-title-text { flex: 1; }
      .callout-content { padding: 0.75em 1em; font-size: 0.95em; color: var(--md-callout-text-color, #475569); }
      .callout-content > p:last-child { margin-bottom: 0; }
      .callout-content > p:first-child { margin-top: 0; }
      .callout-content ul, .callout-content ol { margin-left: 1.2em; margin-bottom: 0.5em; }

      /* Code Language Label */
      .code-block-wrapper { position: relative; margin-bottom: 1.25em; }
      .code-block-wrapper > pre { margin-bottom: 0; border-top-left-radius: 0; border-top-right-radius: 0; margin-top: 0; }
      .code-language-label { display: block; font-size: 0.7em; color: #94a3b8; text-transform: uppercase; letter-spacing: 0.08em; padding: 0.35em 1em; font-family: 'Fira Code', 'JetBrains Mono', ui-monospace, monospace; background: var(--md-code-bg, #f6f8fa); border: 1px solid #e2e8f0; border-bottom: none; border-radius: 10px 10px 0 0; }

      /* Mermaid */
      .mermaid-diagram { display: flex; justify-content: center; margin: 1.5em 0; }

      /* Mark / Highlight */
      mark { background: linear-gradient(120deg, #fef08a 0%, #fde047 100%); padding: 0.1em 0.3em; border-radius: 4px; color: inherit; }

      /* KaTeX */
      .katex-display { overflow-x: auto; overflow-y: hidden; padding: 0.5em 0; }

      /* Print avoidance. Note: pre is intentionally NOT included here —
         forcing "avoid" on a code block taller than one page causes
         PagedJS to hang retrying an impossible layout constraint. */
      blockquote { page-break-inside: avoid; }
      h1, h2, h3 { page-break-after: avoid; }
    `;

    // Use Blob URL for cleaner CSS injection
    const stylesBlob = new Blob([pageRules], { type: 'text/css' });
    const stylesUrl = URL.createObjectURL(stylesBlob);
    
    // Build the content wrapper and run post-processing BEFORE passing to PagedJS
    const contentWrapper = document.createElement('div');
    contentWrapper.className = 'prose-preview';
    contentWrapper.innerHTML = htmlContent;
    contentWrapper.style.cssText = Object.entries(cssVars)
      .map(([key, val]) => `${key}: ${val}`)
      .join('; ');
    contentWrapper.style.width = '100%';
    contentWrapper.style.maxWidth = `${geometry.contentWidthMm}mm`;

    // Run post-processing (callouts, mermaid, code labels, math) before PagedJS
    try {
      await postProcessHtml(contentWrapper, settings);
      replaceInternalImageSources(contentWrapper, imageSources);
    } catch (err) {
      console.warn('Post-processing error in preview:', err);
    }

    // Create a fresh Previewer each time
    try {
      const previewer = new Previewer();
      patchPagedJSPreviewer(previewer);
      previewerRef.current = previewer;

      let flow;
      try {
        flow = await runPagedPreviewWithoutResizeObserver(() =>
          previewer.preview(
            contentWrapper,
            [stylesUrl],
            containerRef.current!
          )
        );
      } catch (previewError) {
        if (
          previewError instanceof TypeError &&
          typeof previewError.message === 'string' &&
          previewError.message.includes('getAttribute')
        ) {
          debugLog('PagedJS getAttribute failure during preview; retrying with forced page breaks', {
            message: previewError.message,
          });

          destroyPreviewer('preview-retry-getattribute');
          if (containerRef.current) {
            containerRef.current.innerHTML = '';
          }

          const retryWrapper = contentWrapper.cloneNode(true) as HTMLElement;
          applyRetryPageBreaks(retryWrapper);
          const retryPreviewer = new Previewer();
          patchPagedJSPreviewer(retryPreviewer);
          previewerRef.current = retryPreviewer;
          flow = await runPagedPreviewWithoutResizeObserver(() =>
            retryPreviewer.preview(
              retryWrapper,
              [stylesUrl],
              containerRef.current!
            )
          );
        } else {
          throw previewError;
        }
      }

      if (runId !== renderRunIdRef.current) {
        URL.revokeObjectURL(stylesUrl);
        destroyPreviewer('stale-render-run');
        return;
      }

      debugLog('preview flow summary', {
        runId,
        pages: flow?.pages?.length,
        total: (flow as any)?.total,
        performanceMs: flow?.performance,
      });

      setIsRendering(false);
      URL.revokeObjectURL(stylesUrl);
    } catch (err) {
      console.error("PagedJS Preview Error:", err);
      setIsRendering(false);
      URL.revokeObjectURL(stylesUrl);
      destroyPreviewer('preview-error');
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center" onClick={onClose}>
      <div className="absolute inset-0 bg-black/50 backdrop-blur-sm" />
      <div
        className="relative bg-gray-100 rounded-2xl shadow-2xl w-full max-w-6xl h-[95vh] flex flex-col overflow-hidden border border-gray-200"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-gray-200 bg-white shadow-sm z-10">
          <div className="flex items-center gap-4">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-blue-500 to-indigo-600 flex items-center justify-center shadow-md">
              <FileText size={20} className="text-white" />
            </div>
            <div>
              <h2 className="text-xl font-bold text-gray-900">Print Preview</h2>
              <div className="flex items-center gap-2 mt-0.5">
                  <span className="text-xs font-medium px-2 py-0.5 bg-gray-100 rounded text-gray-600">A4</span>
                  <span className="text-xs text-gray-400">•</span>
                  <span className="text-xs text-gray-500">
                    {isRendering ? 'Rendering Layout...' : 'Ready to Print'}
                  </span>
              </div>
            </div>
          </div>
          
          <div className="flex items-center gap-3">
             {/* Orientation Toggle */}
             <div className="flex bg-gray-100 p-1 rounded-lg border border-gray-200">
                <button
                    onClick={() => setOrientation('portrait')}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-all ${orientation === 'portrait' ? 'bg-white shadow text-blue-600' : 'text-gray-500 hover:text-gray-700'}`}
                >
                    Portrait
                </button>
                <button
                    onClick={() => setOrientation('landscape')}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-all ${orientation === 'landscape' ? 'bg-white shadow text-blue-600' : 'text-gray-500 hover:text-gray-700'}`}
                >
                    Landscape
                </button>
             </div>

             <div className="h-8 w-px bg-gray-200 mx-2"></div>

             <button
                onClick={onClose}
                className="p-2 text-gray-400 hover:text-gray-600 hover:bg-gray-100 rounded-lg transition-colors"
                title="Close Preview"
             >
                <X size={20} />
             </button>
          </div>
        </div>

        {/* Content Area */}
        <div className="flex-1 overflow-auto bg-gray-200/50 p-8 relative scroll-smooth">
           {isRendering && (
             <div className="absolute inset-0 flex items-center justify-center bg-white/80 z-[60] backdrop-blur-sm transition-opacity duration-300">
               <div className="flex flex-col items-center gap-4">
                 <div className="w-10 h-10 border-[3px] border-blue-600 border-t-transparent rounded-full animate-spin"></div>
                 <span className="text-sm font-medium text-gray-600 animate-pulse">Calculating Pagination...</span>
               </div>
             </div>
           )}
           <div ref={containerRef} className="mx-auto min-h-full flex justify-center pb-20" />
        </div>
        
        {/* Footer */}
        <div className="px-6 py-4 border-t border-gray-200 bg-white flex justify-between items-center z-10">
            <span className="text-xs text-gray-400 flex items-center gap-1.5">
                <div className="w-1.5 h-1.5 rounded-full bg-green-500"></div>
                Powered by Paged.js
            </span>
            <div className="flex gap-3">
                <button
                    onClick={onClose}
                    className="px-6 py-2.5 text-sm font-medium text-gray-600 hover:bg-gray-50 border border-gray-200 rounded-xl transition-all hover:shadow-sm"
                >
                    Close
                </button>
                <button
                    onClick={onClose}
                    className="px-6 py-2.5 text-sm font-medium text-white bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 rounded-xl shadow-md hover:shadow-lg transition-all flex items-center gap-2 transform active:scale-95"
                >
                   <Check size={16} />
                   Done
                </button>
            </div>
        </div>
      </div>
    </div>
  );
};
