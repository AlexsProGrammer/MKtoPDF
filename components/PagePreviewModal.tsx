import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { X, FileText, Printer } from 'lucide-react';
import { brokenDiagramsTitle, createRenderTarget, isIncomplete, paginate, StaleRenderError, TINY_DIAGRAM_MESSAGE } from '../lib/print/paginate';
import { buildFrameDocument } from '../lib/print/frameDocument';
import type { Orientation } from '../lib/print/geometry';
import { PageSize, paperDimensions } from '../lib/paper';
import type { StyleSettings } from '../lib/styleSettings';
import { ScaledPages } from './ScaledPages';
import { Dialog } from './ui/Dialog';

interface PagePreviewModalProps {
  isOpen: boolean;
  onClose: () => void;
  onExport: () => void;
  isExporting: boolean;
  htmlContent: string;
  orientation: Orientation;
  onOrientationChange: (orientation: Orientation) => void;
  styleSettings: StyleSettings;
  imageSources: Record<string, string>;
  docTitle: string;
  /** Reports the number of pages of a finished render. */
  onPageCount?: (count: number, html: string, settings: StyleSettings) => void;
}

interface Rendered {
  /** The request these pages belong to. */
  request: object;
  /** Missing after a failed render. */
  frame?: string;
  orientation: Orientation;
  pageSize: PageSize;
  pageCount: number;
  incomplete: boolean;
  missingImages: string[];
  tinyDiagrams: boolean;
  brokenDiagrams: number;
}

export const PagePreviewModal: React.FC<PagePreviewModalProps> = ({
  isOpen,
  onClose,
  onExport,
  isExporting,
  htmlContent,
  orientation,
  onOrientationChange,
  styleSettings,
  imageSources,
  docTitle,
  onPageCount,
}) => {
  const titleId = useId();
  const latestRequest = useRef<object | null>(null);
  const [rendered, setRendered] = useState<Rendered | null>(null);
  const [retryCount, setRetryCount] = useState(0);

  // A new object whenever the pages have to be made again. Comparing it with the
  // rendered one shows "rendering" from the first moment.
  const request = useMemo(
    () => ({ htmlContent, orientation, styleSettings, imageSources, docTitle, retryCount }),
    [htmlContent, orientation, styleSettings, imageSources, docTitle, retryCount]
  );

  useEffect(() => {
    if (!isOpen) {
      setRendered(null);
      return;
    }
    latestRequest.current = request;
    const isStale = () => latestRequest.current !== request;

    const renderPages = async () => {
      if (isStale()) return;
      const target = createRenderTarget(styleSettings, orientation);
      try {
        const result = await paginate({
          html: htmlContent, settings: styleSettings, orientation, title: docTitle, images: imageSources, target, isStale,
        });
        const frame = await buildFrameDocument(
          { pagesHtml: target.innerHTML, css: result.css, orientation, pageSize: styleSettings.pageSize, background: styleSettings.backgroundColor || '#ffffff' },
          'screen'
        );
        result.destroy();
        if (isStale()) return;
        onPageCount?.(result.pageCount, htmlContent, styleSettings);
        setRendered({
          request, frame, orientation, pageSize: styleSettings.pageSize, pageCount: result.pageCount,
          incomplete: isIncomplete(result.report), missingImages: result.missingImages,
          tinyDiagrams: result.tinyDiagrams,
          brokenDiagrams: result.brokenDiagrams,
        });
      } catch (error) {
        if (error instanceof StaleRenderError || isStale()) return;
        console.error('Preview error:', error);
        setRendered({ request, orientation, pageSize: styleSettings.pageSize, pageCount: 0, incomplete: false, missingImages: [], tinyDiagrams: false, brokenDiagrams: 0 });
      } finally {
        target.remove();
      }
    };

    // Several changes in a row start only one render.
    const timer = setTimeout(renderPages, 150);
    return () => {
      clearTimeout(timer);
      latestRequest.current = null;
    };
  }, [isOpen, request, htmlContent, orientation, styleSettings, imageSources, docTitle, onPageCount]);

  if (!isOpen) return null;

  const isRendering = rendered?.request !== request;
  const failed = !isRendering && !rendered?.frame;
  const status = isRendering ? 'Rendering Layout...' : failed ? 'Preview failed' : rendered!.incomplete ? 'Check layout' : 'Ready to Print';
  const missing = isRendering ? [] : rendered!.missingImages;

  return (
    <Dialog labelledBy={titleId} onClose={onClose} allowsExport className="z-[100] items-center justify-center backdrop-blur-sm">
      <div className="flex h-full w-full flex-col overflow-hidden bg-sunken pb-[env(safe-area-inset-bottom)] md:h-[95dvh] md:max-w-6xl md:rounded-2xl md:border md:border-line md:shadow-2xl">
        {/* Header */}
        <div className="flex flex-wrap md:flex-nowrap items-center justify-between gap-2 px-3 py-3 md:px-6 md:py-4 border-b border-line bg-surface shadow-sm z-10">
          <div className="flex min-w-0 items-center gap-4">
            <div className="hidden md:flex w-10 h-10 rounded-xl bg-gradient-to-br from-blue-500 to-indigo-600 items-center justify-center shadow-md">
              <FileText size={20} className="text-white" />
            </div>
            <div className="min-w-0">
              <h2 id={titleId} className="truncate text-base md:text-xl font-bold text-ink">Page Preview</h2>
              <div className="flex items-center gap-2 mt-0.5 whitespace-nowrap overflow-hidden">
                <span className="hidden md:inline text-xs font-medium px-2 py-0.5 bg-sunken rounded text-muted">{styleSettings.pageSize}</span>
                {!!rendered?.pageCount && (
                  <span className="text-xs text-subtle">{rendered.pageCount} {rendered.pageCount === 1 ? 'page' : 'pages'}</span>
                )}
                <span aria-hidden="true" className="text-xs text-subtle">•</span>
                <span role="status" className="truncate text-xs text-subtle">{status}</span>
              </div>
            </div>
          </div>

          {!isRendering && rendered!.incomplete && (
            <div
              role="alert"
              className="order-last w-full md:order-none md:w-auto md:ml-auto md:mr-1 md:max-w-md rounded-lg border border-warn-line bg-warn-soft px-3 py-1.5 text-xs leading-snug text-warn-ink"
            >
              Some content may not fit on the page. Please check the pages before exporting.
            </div>
          )}

          <div className="flex flex-shrink-0 items-center gap-1 md:gap-3">
            {/* Orientation Toggle */}
            <div className="flex bg-sunken p-1 rounded-lg border border-line">
              {(['portrait', 'landscape'] as const).map((value) => (
                <button
                  key={value}
                  onClick={() => onOrientationChange(value)}
                  aria-pressed={orientation === value}
                  className={`px-2 md:px-3 py-1.5 text-xs font-medium rounded-md transition-all capitalize ${orientation === value ? 'bg-surface shadow text-accent-ink' : 'text-muted hover:text-ink'}`}
                >
                  {value}
                </button>
              ))}
            </div>

            <div className="hidden md:block h-8 w-px bg-line mx-2"></div>

            <button
              onClick={onClose}
              className="p-2 text-subtle hover:text-ink-soft hover:bg-sunken rounded-lg transition-colors"
              title="Close Preview"
              aria-label="Close Preview"
            >
              <X size={20} />
            </button>
          </div>
        </div>

        {/* Messages */}
        {!isRendering && rendered!.tinyDiagrams && (
          <div role="alert" className="mt-4 mx-auto max-w-xl rounded-xl border border-warn-line bg-warn-soft px-4 py-3 text-sm text-warn-ink">
            {TINY_DIAGRAM_MESSAGE}
          </div>
        )}
        {!isRendering && rendered!.brokenDiagrams > 0 && (
          <div role="alert" className="mt-4 mx-auto max-w-xl rounded-xl border border-warn-line bg-warn-soft px-4 py-3 text-sm text-warn-ink">
            {brokenDiagramsTitle(rendered!.brokenDiagrams)}. The pages show the diagram text instead.
          </div>
        )}
        {missing.length > 0 && (
          <div role="alert" className="mt-4 mx-auto max-w-xl max-h-32 overflow-auto rounded-xl border border-warn-line bg-warn-soft px-4 py-3 text-sm text-warn-ink">
            {missing.length === 1 ? '1 image is missing' : `${missing.length} images are missing`}: {missing.join(', ')}
          </div>
        )}
        {failed && (
          <div role="alert" className="mt-4 mx-auto max-w-xl rounded-xl border border-danger-line bg-danger-soft px-4 py-3 text-sm text-danger-ink flex items-center justify-between gap-4">
            <span>The preview could not be rendered.</span>
            <button onClick={() => setRetryCount((n) => n + 1)} className="rounded-lg bg-red-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-red-700">
              Retry
            </button>
          </div>
        )}

        {/* Content Area */}
        <div className="flex-1 relative min-h-0 bg-line/50">
          {rendered?.frame && <ScaledPages html={rendered.frame} paper={paperDimensions(rendered.pageSize, rendered.orientation)} dimmed={isRendering} />}
          {isRendering && (
            <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
              <div className="flex flex-col items-center gap-4 rounded-xl bg-surface/90 px-6 py-4 shadow">
                <div className="w-10 h-10 border-[3px] border-blue-600 border-t-transparent rounded-full animate-spin"></div>
                <span className="text-sm font-medium text-muted animate-pulse">Calculating Pagination...</span>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-3 py-3 md:px-6 md:py-4 border-t border-line bg-surface flex justify-end md:justify-between items-center z-10">
          <span className="hidden md:flex text-xs text-subtle items-center gap-1.5">
            <div className="w-1.5 h-1.5 rounded-full bg-green-500"></div>
            Powered by Paged.js
          </span>
          <div className="flex gap-3">
            <button
              onClick={onClose}
              className="px-6 py-2.5 text-sm font-medium text-muted hover:bg-canvas border border-line rounded-xl transition-all hover:shadow-sm"
            >
              Close
            </button>
            <button
              onClick={onExport}
              disabled={isExporting}
              className="px-6 py-2.5 text-sm font-medium text-white bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 rounded-xl shadow-md hover:shadow-lg transition-all flex items-center gap-2 transform active:scale-95 disabled:opacity-50"
            >
              <Printer size={16} />
              Export PDF
            </button>
          </div>
        </div>
      </div>
    </Dialog>
  );
};
