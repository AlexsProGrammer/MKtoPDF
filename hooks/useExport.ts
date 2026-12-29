import { useCallback, useRef, useState } from 'react';
import { toast } from 'sonner';
import { brokenDiagramsTitle, createRenderTarget, isIncomplete, paginate, PaginateResult, TINY_DIAGRAM_MESSAGE } from '../lib/print/paginate';
import { isLoadError } from '../lib/lazyModules';
import { printPages } from '../lib/print/printPages';
import type { Orientation } from '../lib/print/geometry';
import type { StyleSettings } from '../lib/styleSettings';
import type { PageSize } from '../lib/paper';

/** A question the export waits for. */
export type ExportPrompt =
  | { type: 'missing-images'; names: string[]; answer: (choice: 'export' | 'open' | 'cancel') => void }
  | { type: 'broken-diagrams'; title: string; answer: (proceed: boolean) => void }
  | { type: 'print-help'; pageSize: PageSize; answer: (proceed: boolean) => void };

interface Options {
  /** True while the print settings should be explained before printing. */
  needsPrintHelp?: boolean;
  onOpenImages?: () => void;
}

export const useExport = ({ needsPrintHelp = false, onOpenImages }: Options = {}) => {
  const [isExporting, setIsExporting] = useState(false);
  const [prompt, setPrompt] = useState<ExportPrompt | null>(null);
  const busy = useRef(false);

  const retry = useRef(() => {});

  const printPdf = useCallback(async (
    html: string,
    orientation: Orientation,
    settings: StyleSettings,
    title: string = 'Document',
    images: Record<string, string> = {}
  ) => {
    if (busy.current) return;
    busy.current = true;
    retry.current = () => printPdf(html, orientation, settings, title, images);
    setIsExporting(true);
    const toastId = toast.loading('Preparing PDF...');

    const ask = <T,>(build: (answer: (value: T) => void) => ExportPrompt) =>
      new Promise<T>((resolve) => {
        toast.dismiss(toastId);
        setPrompt(build((value) => {
          setPrompt(null);
          resolve(value);
        }));
      });

    let target: HTMLElement | undefined;
    let result: PaginateResult | undefined;
    try {
      target = createRenderTarget(settings, orientation);
      result = await paginate({ html, settings, orientation, title, images, target });
      const { css, missingImages, report, tinyDiagrams, brokenDiagrams } = result;
      const pagesHtml = target.innerHTML;
      // The pages are copied, so nothing has to stay in the app while the user answers.
      result.destroy();
      result = undefined;
      target.remove();

      if (missingImages.length) {
        const choice = await ask<'export' | 'open' | 'cancel'>((answer) => ({ type: 'missing-images', names: missingImages, answer }));
        if (choice === 'open') onOpenImages?.();
        if (choice !== 'export') return;
      }
      if (brokenDiagrams) {
        const title = brokenDiagramsTitle(brokenDiagrams);
        if (!(await ask<boolean>((answer) => ({ type: 'broken-diagrams', title, answer })))) return;
      }
      if (needsPrintHelp && !(await ask<boolean>((answer) => ({ type: 'print-help', pageSize: settings.pageSize, answer })))) return;

      const { printed, openInNewTab } = await printPages({
        pagesHtml, css, title, orientation, pageSize: settings.pageSize, background: settings.backgroundColor || '#ffffff',
      });
      if (!printed) {
        toast.error('The print dialog could not be opened.', {
          duration: Infinity,
          action: { label: 'Open in a new tab', onClick: openInNewTab },
        });
      } else if (isIncomplete(report)) {
        toast.warning('Some content may not fit on the page. Please check the PDF.', { duration: 10000 });
      } else {
        toast.success("Print dialog opened. Choose 'Save as PDF'.");
      }
      if (printed && tinyDiagrams) toast.warning(TINY_DIAGRAM_MESSAGE, { duration: 10000 });
    } catch (error) {
      console.error('Export error:', error);
      if (isLoadError(error)) {
        toast.error('A part of the app could not be loaded. Check your connection.', {
          action: { label: 'Try again', onClick: () => retry.current() },
        });
      } else {
        toast.error('Failed to export PDF');
      }
    } finally {
      result?.destroy();
      target?.remove();
      toast.dismiss(toastId);
      busy.current = false;
      setIsExporting(false);
    }
  }, [needsPrintHelp, onOpenImages]);

  return { printPdf, isExporting, prompt };
};
