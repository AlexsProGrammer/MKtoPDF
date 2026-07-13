import { useState, useCallback } from 'react';
import { toast } from 'sonner';
import { StyleSettings, stylesToCSSVars, resolveFontFamily, buildFontFaceRules } from '../lib/styleSettings';
import { buildPageRules, hasCustomHeaderFooter } from '../lib/headerFooter';
import { inlineImageSourcesForExport } from '../lib/sessionImages';

const A4_DIMENSIONS_MM = {
  portrait: { width: 210, height: 297 },
  landscape: { width: 297, height: 210 },
} as const;

function getExportPageGeometry(orientation: 'portrait' | 'landscape', hasHeaderOrFooter: boolean) {
  // Keep default spacing when no margin boxes are used.
  const marginMm = hasHeaderOrFooter ? 18 : 20;
  const page = A4_DIMENSIONS_MM[orientation];

  return {
    marginMm,
    pageWidthMm: page.width,
    pageHeightMm: page.height,
    contentWidthMm: page.width - marginMm * 2,
    contentHeightMm: page.height - marginMm * 2,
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

async function waitForNextFrame(targetWindow: Window): Promise<void> {
  await new Promise<void>((resolve) => targetWindow.requestAnimationFrame(() => resolve()));
}

async function waitForPrintDocumentReady(targetWindow: Window, doc: Document): Promise<void> {
  if ('fonts' in doc && (doc as any).fonts?.ready) {
    try {
      await (doc as any).fonts.ready;
    } catch {
      // Ignore font readiness failures and continue with layout flush.
    }
  }

  await waitForNextFrame(targetWindow);
  await waitForNextFrame(targetWindow);
}

function getPageDiagnostics(root: ParentNode) {
  const pageNodes = Array.from(root.querySelectorAll('.pagedjs_page'));
  const diagnostics = pageNodes.map((pageNode, index) => {
    const pageText = pageNode.textContent?.replace(/\s+/g, ' ').trim() ?? '';
    const contentNode = pageNode.querySelector('.pagedjs_page_content');
    const contentText = contentNode?.textContent?.replace(/\s+/g, ' ').trim() ?? '';

    return {
      page: index + 1,
      textLength: pageText.length,
      contentTextLength: contentText.length,
      childCount: pageNode.childElementCount,
      isBlank: pageText.length === 0,
      contentBlank: contentText.length === 0,
    };
  });

  return {
    pageCount: pageNodes.length,
    blankPages: diagnostics.filter((item) => item.isBlank).map((item) => item.page),
    contentBlankPages: diagnostics.filter((item) => item.contentBlank).map((item) => item.page),
    diagnostics,
  };
}

function appendPagedJSSentinel(container: HTMLElement) {
  const sentinel = document.createElement('div');
  sentinel.setAttribute('aria-hidden', 'true');
  sentinel.setAttribute('data-paged-sentinel', '1');
  sentinel.style.cssText = 'height:0; overflow:hidden; font-size:0; line-height:0; margin:0; padding:0; border:none;';
  container.appendChild(sentinel);
}

function replaceHrsForPagedJS(container: HTMLElement) {
  for (const hr of Array.from(container.querySelectorAll('hr:not(.print-page-break)'))) {
    const replacement = document.createElement('div');
    replacement.className = 'md-hr-block';
    replacement.setAttribute('aria-hidden', 'true');

    const inner = document.createElement('span');
    inner.className = 'md-hr-inner';
    inner.textContent = '\u00A0';
    replacement.appendChild(inner);

    hr.parentNode?.replaceChild(replacement, hr);
  }
}

function applyRetryPageBreaks(container: HTMLElement) {
  for (const heading of Array.from(container.querySelectorAll('h2:not([data-paged-retry-break])'))) {
    const element = heading as HTMLElement;
    element.setAttribute('data-paged-retry-break', '1');
    element.style.breakBefore = 'page';
    element.style.pageBreakBefore = 'always';
  }
}

export const useExport = () => {
  const [isExporting, setIsExporting] = useState(false);

  const printPdf = useCallback(async (
    contentHtml: string,
    orientation: 'portrait' | 'landscape' = 'portrait',
    settings: StyleSettings,
    title: string = 'Document',
    imageSources: Record<string, string> = {}
  ) => {
    setIsExporting(true);
    const toastId = toast.loading('Preparing PDF...');
    let hiddenRenderTarget: HTMLDivElement | null = null;
    let iframe: HTMLIFrameElement | null = null;
    let exportPreviewer: any = null;
    let exportPagedStyleElements: HTMLStyleElement[] = [];
    const exportDebugEnabled = (() => {
      try {
        return window.localStorage.getItem('MKTOPDF_EXPORT_DEBUG') === '1';
      } catch {
        return false;
      }
    })();

    const debugLog = (message: string, payload?: unknown) => {
      if (!exportDebugEnabled) {
        return;
      }

      if (typeof payload === 'undefined') {
        console.debug(`[MKtoPDF export] ${message}`);
        return;
      }

      console.debug(`[MKtoPDF export] ${message}`, payload);
    };

    const destroyExportPreviewer = () => {
      if (!exportPreviewer) {
        return;
      }

      try {
        exportPreviewer.chunker?.destroy?.();
      } catch (err) {
        debugLog('chunker destroy warning', err);
      }

      try {
        exportPreviewer.polisher?.destroy?.();
      } catch (err) {
        debugLog('polisher destroy warning', err);
      }

      exportPreviewer = null;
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

    const cleanup = () => {
      destroyExportPreviewer();

      for (const styleEl of exportPagedStyleElements) {
        if (styleEl.parentNode) {
          styleEl.parentNode.removeChild(styleEl);
        }
      }

      if (iframe?.parentNode) {
        iframe.parentNode.removeChild(iframe);
      }

      if (hiddenRenderTarget?.parentNode) {
        hiddenRenderTarget.parentNode.removeChild(hiddenRenderTarget);
      }
    };

    try {
      // Run post-processing on the main thread before building the print document
      // Dynamic import to avoid loading mermaid/katex at module init (breaks tests)
      const { postProcessHtml } = await import('../lib/markdownEngine');
      const { Previewer } = await import('pagedjs/dist/paged.js');
      const { ensureTableHeaderRepeatHandlerRegistered } = await import('../lib/pagedTableHeaderHandler');
      await ensureTableHeaderRepeatHandlerRegistered();
      const { ensureTableFillHandlerRegistered } = await import('../lib/pagedTableFillHandler');
      await ensureTableFillHandlerRegistered();
      const tempContainer = document.createElement('div');
      tempContainer.className = 'prose-preview';
      tempContainer.innerHTML = contentHtml;
      
      try {
        await postProcessHtml(tempContainer, settings);
        await inlineImageSourcesForExport(tempContainer, imageSources);
      } catch (err) {
        console.warn('Post-processing warning during export:', err);
      }

      const processedHtml = tempContainer.innerHTML;
      const cssVars = stylesToCSSVars(settings);
      const cssVarString = Object.entries(cssVars)
        .map(([key, val]) => `${key}: ${val};`)
        .join('\n');

      // Resolve CSS vars to literal values for the iframe (iframe can't inherit parent CSS vars)
      const fontFamily = resolveFontFamily(settings.fontFamily, settings.customFonts);
      const headingFontFamily = resolveFontFamily(settings.headingFontFamily, settings.customFonts);
      const fontSize = `${settings.fontSize}px`;
      const lineHeight = `${settings.lineHeight}`;
      const textColor = settings.textColor || '#334155';
      const headingColor = settings.headingColor || '#1e293b';
      const h1Color = settings.h1Color || headingColor;
      const h2Color = settings.h2Color || headingColor;
      const h3Color = settings.h3Color || headingColor;
      const h4Color = settings.h4Color || headingColor;
      const accentColor = settings.accentColor || '#4f46e5';
      const linkColor = settings.linkColor || accentColor;
      const codeBg = settings.codeBgColor || '#f6f8fa';
      const codeTextColor = settings.codeTextColor || 'inherit';
      const codeWhiteSpace = settings.codeBlockWrap ? 'pre-wrap' : 'pre';
      const codeGutterFontSize = `calc(${fontSize} * 0.9)`;
      const calloutTextColor = settings.calloutTextColor || '#475569';
      const pAlign = settings.paragraphAlign || 'left';
      const bgColor = settings.backgroundColor || '#ffffff';
      const tableBorder = settings.tableBorderColor || '#e2e8f0';
      const tableHeaderBg = settings.tableHeaderBg || '#f1f5f9';
      const tableHeaderColor = settings.tableHeaderColor || '#475569';
      const tableStripe = settings.tableStripeColor || '#fafbfc';
      const hasHeaderOrFooter = hasCustomHeaderFooter(settings);
      const geometry = getExportPageGeometry(orientation, hasHeaderOrFooter);
      debugLog('export geometry', {
        orientation,
        hasHeaderOrFooter,
        marginMm: geometry.marginMm,
        pageWidthMm: geometry.pageWidthMm,
        pageHeightMm: geometry.pageHeightMm,
        contentWidthMm: geometry.contentWidthMm,
        contentHeightMm: geometry.contentHeightMm,
        maxContentWidthPx: settings.maxContentWidth,
      });

      const wsGridSizeMm = settings.worksheetGridSizeMm ?? 5;
      const wsGridColor  = settings.worksheetGridColor  || '#cccccc';

      const pagedStyles = `
        ${buildFontFaceRules(settings.customFonts)}

        ${buildPageRules(settings, orientation, { marginMm: geometry.marginMm, docName: title })}

        :root {
          --md-export-content-width: ${geometry.contentWidthMm}mm;
          --md-export-content-height: ${geometry.contentHeightMm}mm;
          --ws-line-height: ${settings.worksheetLineHeightMm ?? 7}mm;
          --ws-grid-size: ${settings.worksheetGridSizeMm ?? 5}mm;
          --ws-line-color: ${settings.worksheetLineColor || '#aaaaaa'};
          --ws-grid-color: ${settings.worksheetGridColor || '#cccccc'};
          --ws-border-color: ${settings.worksheetBorderColor || '#bbbbbb'};
          --ws-space-border-style: ${settings.worksheetSpaceBorder || 'dashed'};
        }

        .md-ws-space, .md-ws-lines, .md-ws-grid { display: block; break-inside: avoid; page-break-inside: avoid; }

        /* Karo-Muster — column divs carry border-right for vertical lines. No
           background-image at all; borders always render correctly in PDF/print.
           Override CSS-variable widths with concrete mm values so the PDF renderer
           doesn't need to resolve any custom properties for layout. */
        .md-ws-grid-row { display: flex !important; overflow: hidden !important; }
        .md-ws-grid-row > div {
          width: ${wsGridSizeMm}mm !important;
          min-width: ${wsGridSizeMm}mm !important;
          flex: 0 0 ${wsGridSizeMm}mm !important;
          border-right-color: ${wsGridColor} !important;
        }

        .pagedjs_page {
          background-color: ${bgColor};
          box-shadow: none;
          margin-bottom: 0;
          flex: none;
        }

        .pagedjs_pages {
          display: flex;
          flex-direction: column;
          align-items: center;
          padding: 0;
          width: 100%;
        }

        .pagedjs_page {
          ${cssVarString}
        }

        .pagedjs_page_content, .pagedjs_page .prose-preview {
          ${cssVarString}
          width: 100%;
          max-width: 100%;
          box-sizing: border-box;
          word-wrap: break-word;
        }

        .pagedjs_margin-content { font-size: 9pt; }

        /* :is() covers both: .prose-preview wrapper present AND absent (PagedJS places children directly into .pagedjs_page_content) */
        .prose-preview, .pagedjs_page_content {
          font-family: ${fontFamily};
          font-size: ${fontSize};
          line-height: ${lineHeight};
          color: ${textColor};
          background-color: ${bgColor};
          width: 100%;
          max-width: min(var(--md-max-width, 900px), var(--md-export-content-width));
          box-sizing: border-box;
          margin: 0 auto;
          word-wrap: break-word;
        }

        :is(.prose-preview, .pagedjs_page_content) h1 {
          font-size: 2em; font-weight: 800;
          font-family: ${headingFontFamily};
          margin-bottom: 0.5em; margin-top: 1.2em;
          color: ${h1Color};
          letter-spacing: -0.02em;
          border-bottom: 2px solid ${accentColor};
          padding-bottom: 0.2em;
        }
        :is(.prose-preview, .pagedjs_page_content) h2 {
          font-size: 1.5em; font-weight: 700;
          font-family: ${headingFontFamily};
          margin-bottom: 0.5em; margin-top: 1.5em;
          color: ${h2Color};
          letter-spacing: -0.01em;
          border-bottom: 1px solid #e2e8f0;
          padding-bottom: 0.15em;
        }
        :is(.prose-preview, .pagedjs_page_content) h3 { font-size: 1.25em; font-weight: 600; font-family: ${headingFontFamily}; margin-bottom: 0.4em; margin-top: 1.3em; color: ${h3Color}; }
        :is(.prose-preview, .pagedjs_page_content) h4 { font-size: 1.1em; font-weight: 600; font-family: ${headingFontFamily}; margin-bottom: 0.3em; margin-top: 1em; color: ${h4Color}; }
        :is(.prose-preview, .pagedjs_page_content) p { margin-bottom: 1em; line-height: ${lineHeight}; text-align: ${pAlign}; }
        :is(.prose-preview, .pagedjs_page_content) a { color: ${linkColor}; text-decoration: underline; text-underline-offset: 2px; }
        :is(.prose-preview, .pagedjs_page_content) strong { font-weight: 700; }
        :is(.prose-preview, .pagedjs_page_content) em { font-style: italic; }

        /* Lists */
        :is(.prose-preview, .pagedjs_page_content) ul { list-style-type: disc; margin-left: 1.5em; margin-bottom: 1em; }
        :is(.prose-preview, .pagedjs_page_content) ol { list-style-type: decimal; margin-left: 1.5em; margin-bottom: 1em; }
        :is(.prose-preview, .pagedjs_page_content) li { margin-bottom: 0.3em; }
        :is(.prose-preview, .pagedjs_page_content) li > ul, :is(.prose-preview, .pagedjs_page_content) li > ol { margin-top: 0.3em; margin-bottom: 0; }

        /* Task Lists */
        :is(.prose-preview, .pagedjs_page_content) input[type="checkbox"] { width: 1.15em; height: 1.15em; border: 2px solid #94a3b8; border-radius: 4px; margin-top: 0.2em; margin-right: 0.5em; }
        :is(.prose-preview, .pagedjs_page_content) input[type="checkbox"]:checked { background-color: ${accentColor}; border-color: ${accentColor}; }

        /* Blockquotes */
        :is(.prose-preview, .pagedjs_page_content) blockquote { border-left: 4px solid #cbd5e1; padding: 0.5em 1em; color: #64748b; font-style: italic; margin: 1em 0; background: #f8fafc; border-radius: 0 8px 8px 0; }
        :is(.prose-preview, .pagedjs_page_content) blockquote > p:last-child { margin-bottom: 0; }

        /* Code */
        :is(.prose-preview, .pagedjs_page_content) code { background-color: ${codeBg}; color: ${codeTextColor}; padding: 0.15em 0.4em; border-radius: 5px; font-family: 'Fira Code', 'JetBrains Mono', ui-monospace, monospace; font-size: 0.875em; border: 1px solid #e2e8f0; }
        :is(.prose-preview, .pagedjs_page_content) pre { background-color: ${codeBg}; padding: 1em 1.25em; border-radius: 10px; overflow-x: auto; margin-bottom: 1.25em; border: 1px solid #e2e8f0; white-space: ${codeWhiteSpace}; word-break: break-word; overflow-wrap: anywhere; }
        :is(.prose-preview, .pagedjs_page_content) pre code { background-color: transparent; padding: 0; border: none; font-size: 0.9em; white-space: inherit; }

        .code-block-wrapper { position: relative; margin-bottom: 1.25em; break-inside: auto; page-break-inside: auto; }
        .code-block-wrapper.has-line-numbers pre code { display: block; }
        .code-block-wrapper.has-line-numbers .code-line { display: block; position: relative; min-height: calc(1em * ${lineHeight}); padding-left: var(--code-gutter-width, 3ch); }
        .code-block-wrapper.has-line-numbers .code-line::before { content: attr(data-line); position: absolute; top: 0; left: 0; width: calc(var(--code-gutter-width, 3ch) - 0.75em); text-align: right; color: #94a3b8; font-size: ${codeGutterFontSize}; user-select: none; }
        .code-block-wrapper.has-line-numbers .code-line::after { content: ''; position: absolute; top: 0; bottom: 0; left: calc(var(--code-gutter-width, 3ch) - 0.5em); width: 1px; background: #e2e8f0; }

        /* Tables */
        :is(.prose-preview, .pagedjs_page_content) table { border-collapse: separate; border-spacing: 0; width: 100%; margin: 1.25em 0; border-radius: 10px; border: 1px solid ${tableBorder}; break-inside: auto; page-break-inside: auto; }
        :is(.prose-preview, .pagedjs_page_content) th, :is(.prose-preview, .pagedjs_page_content) td { border-bottom: 1px solid ${tableBorder}; border-right: 1px solid ${tableBorder}; padding: 10px 14px; text-align: left; }
        :is(.prose-preview, .pagedjs_page_content) th:last-child, :is(.prose-preview, .pagedjs_page_content) td:last-child { border-right: none; }
        /* NOTE: PagedJS's NthOfType CSS handler naively splits selectors on "," without
           tracking parenthesis depth, so any selector combining :is(...) with
           :nth-of-type()/:last-of-type()/:first-of-type() crashes its CSS parser.
           These two rules must stay fully spelled out (no :is()). */
        .prose-preview tbody:last-of-type td, .pagedjs_page_content tbody:last-of-type td { border-bottom: none; }
        /* NOTE: break-inside: avoid is intentionally NOT set on tbody/thead here.
           Row cohesion (never splitting a row's cells mid-content) and table
           fill/threshold behavior are handled entirely by the custom PagedJS
           onOverflow hook in lib/pagedTableFillHandler.ts — PagedJS's native
           break-inside:avoid handling has a bug where its overflow walker
           skips past avoid-marked elements even when THEY are the ones
           overflowing, which caused whole tables to be pushed to the next
           page instead of splitting at the correct row. */
        :is(.prose-preview, .pagedjs_page_content) th { background: ${tableHeaderBg}; font-weight: 600; font-size: 0.9em; text-transform: uppercase; letter-spacing: 0.03em; color: ${tableHeaderColor}; }
        .prose-preview tbody:nth-of-type(even) td, .pagedjs_page_content tbody:nth-of-type(even) td { background-color: ${tableStripe}; }
        :is(.prose-preview, .pagedjs_page_content) .md-table-cell-line { display: block; }
        :is(.prose-preview, .pagedjs_page_content) .md-table-cell-line:not(:last-child) { margin-bottom: 0.35em; }

        /* Horizontal Rule */
        :is(.prose-preview, .pagedjs_page_content) hr,
        .md-hr-block {
          border: none;
          height: 3px;
          background: ${accentColor};
          margin: 2em 0;
          border-radius: 2px;
          opacity: 0.5;
        }

        .md-hr-block {
          break-inside: avoid;
        }

        .md-hr-inner {
          display: block;
          height: 0;
          overflow: hidden;
          font-size: 0;
          line-height: 0;
        }

        /* Images */
        :is(.prose-preview, .pagedjs_page_content) img { max-width: 100%; height: auto; border-radius: 10px; margin: 1.5em auto; display: block; }

        /* Page Break */
        .page-break, hr.print-page-break { break-before: page; page-break-before: always; height: 0; margin: 0; padding: 0; border: none; visibility: hidden; }

        /* Callout Styles */
        .callout { border: 1px solid rgba(68, 138, 255, 0.3); border-left: 4px solid #448aff; border-radius: 10px; margin: 1.25em 0; overflow: hidden; background: rgba(68, 138, 255, 0.05); }
        .callout-title { display: flex; align-items: center; gap: 0.5em; padding: 0.65em 1em; font-weight: 700; font-size: 0.95em; color: #448aff; background: rgba(68, 138, 255, 0.1); border-bottom: 1px solid rgba(68, 138, 255, 0.15); }
        .callout-icon { font-size: 1.1em; flex-shrink: 0; }
        .callout-title-text { flex: 1; }
        .callout-content { padding: 0.75em 1em; font-size: 0.95em; color: ${calloutTextColor}; }
        .callout-content > p:last-child { margin-bottom: 0; }
        .callout-content > p:first-child { margin-top: 0; }
        .callout-content ul, .callout-content ol { margin-left: 1.2em; margin-bottom: 0.5em; }

        /* Code Language Label */
        .code-block-wrapper { position: relative; margin-bottom: 1.25em; }
        .code-block-wrapper > pre { margin-bottom: 0; border-top-left-radius: 0; border-top-right-radius: 0; margin-top: 0; }
        .code-language-label { display: block; font-size: 0.7em; color: #94a3b8; text-transform: uppercase; letter-spacing: 0.08em; padding: 0.35em 1em; font-family: 'Fira Code', 'JetBrains Mono', ui-monospace, monospace; background: ${codeBg}; border: 1px solid #e2e8f0; border-bottom: none; border-radius: 10px 10px 0 0; }

        /* Mermaid */
        .mermaid-diagram { display: flex; justify-content: center; margin: 1.5em 0; }

        /* Mark / Highlight */
        mark { background: linear-gradient(120deg, #fef08a 0%, #fde047 100%); padding: 0.1em 0.3em; border-radius: 4px; color: inherit; }

        /* KaTeX */
        .katex-display { overflow-x: auto; overflow-y: hidden; padding: 0.5em 0; }

        /* Hide KaTeX MathML block to prevent duplication (HTML + MathML) */
        .katex-mathml {
          clip: rect(1px, 1px, 1px, 1px) !important;
          border: 0 !important;
          height: 1px !important;
          width: 1px !important;
          overflow: hidden !important;
          position: absolute !important;
          padding: 0 !important;
          margin: -1px !important;
        }

        /* Print avoidance. Note: pre is intentionally NOT included here —
           forcing "avoid" on a code block taller than one page causes
           PagedJS to hang retrying an impossible layout constraint. */
        blockquote { page-break-inside: avoid; }
        h1, h2, h3 { page-break-after: avoid; }
      `;

      const printFrameStyles = `
        /* Override @page margin to 0 so Chrome defaults to "None" margins in the
           print dialog and suppresses the browser's native headers/footers.
           PagedJS has already baked our margins into the .pagedjs_page layout,
           so the browser needs to add nothing extra. */
        @page {
          margin: 0;
          size: A4 ${orientation};
        }

        html, body {
          margin: 0;
          padding: 0;
          background: ${bgColor};
        }

        .print-root {
          width: ${geometry.pageWidthMm}mm;
          min-width: ${geometry.pageWidthMm}mm;
          margin: 0 auto;
          background: ${bgColor};
        }

        .pagedjs_pages {
          display: block !important;
          padding: 0 !important;
          width: ${geometry.pageWidthMm}mm !important;
          margin: 0 auto !important;
        }

        .pagedjs_page {
          margin: 0 auto !important;
          box-shadow: none !important;
          break-after: page;
          page-break-after: always;
        }

        .pagedjs_page:last-child {
          break-after: auto;
          page-break-after: auto;
        }

        /* PagedJS has already split content at .page-break elements into separate
           .pagedjs_page containers. Neutralize their break-before hint here so the
           browser print engine does not fire a second break, which produces a blank page. */
        .page-break, hr.print-page-break {
          break-before: auto !important;
          page-break-before: auto !important;
        }
      `;

      hiddenRenderTarget = document.createElement('div');
      hiddenRenderTarget.setAttribute('aria-hidden', 'true');
      hiddenRenderTarget.style.position = 'fixed';
      hiddenRenderTarget.style.left = '-10000px';
      hiddenRenderTarget.style.top = '0';
      hiddenRenderTarget.style.width = `${geometry.contentWidthMm}mm`;
      hiddenRenderTarget.style.minHeight = `${geometry.contentHeightMm}mm`;
      hiddenRenderTarget.style.pointerEvents = 'none';
      hiddenRenderTarget.style.opacity = '0';
      document.body.appendChild(hiddenRenderTarget);

      const preExistingPagedStyles = new Set(
        Array.from(document.querySelectorAll('style[data-pagedjs-inserted-styles]'))
      );

      const stylesBlob = new Blob([pagedStyles], { type: 'text/css' });
      const stylesUrl = URL.createObjectURL(stylesBlob);

      try {
        const createContentWrapper = () => {
          const wrapper = document.createElement('div');
          wrapper.className = 'prose-preview';
          wrapper.innerHTML = processedHtml;
          wrapper.style.cssText = Object.entries(cssVars)
            .map(([key, val]) => `${key}: ${val}`)
            .join('; ');
          wrapper.style.width = '100%';
          wrapper.style.maxWidth = `${geometry.contentWidthMm}mm`;
          replaceHrsForPagedJS(wrapper);
          appendPagedJSSentinel(wrapper);
          return wrapper;
        };

        const previewContent = async (previewer: any, wrapper: HTMLElement) =>
          runPagedPreviewWithoutResizeObserver(() =>
            previewer.preview(wrapper, [stylesUrl], hiddenRenderTarget)
          );

        let contentWrapper = createContentWrapper();
        let flow: any;

        try {
          const previewer = new Previewer();
          patchPagedJSPreviewer(previewer);
          exportPreviewer = previewer;
          flow = await previewContent(previewer, contentWrapper);
        } catch (error) {
          if (
            error instanceof TypeError &&
            typeof error.message === 'string' &&
            error.message.includes('getAttribute')
          ) {
            debugLog('PagedJS getAttribute failure during export; retrying with forced page breaks', {
              message: error.message,
            });
            destroyExportPreviewer();
            if (hiddenRenderTarget) {
              hiddenRenderTarget.innerHTML = '';
            }

            contentWrapper = createContentWrapper();
            applyRetryPageBreaks(contentWrapper);
            const retryPreviewer = new Previewer();
            patchPagedJSPreviewer(retryPreviewer);
            exportPreviewer = retryPreviewer;
            flow = await previewContent(retryPreviewer, contentWrapper);
          } else {
            throw error;
          }
        }

        exportPagedStyleElements = Array.from(document.querySelectorAll('style[data-pagedjs-inserted-styles]'))
          .filter((styleEl): styleEl is HTMLStyleElement => !preExistingPagedStyles.has(styleEl));
      } finally {
        URL.revokeObjectURL(stylesUrl);
      }

      const renderedPages = hiddenRenderTarget.innerHTML;
      if (!renderedPages.trim()) {
        throw new Error('Paged export did not generate any printable pages');
      }

      if (exportDebugEnabled) {
        const debugContainer = document.createElement('div');
        debugContainer.innerHTML = renderedPages;
        debugLog('rendered page diagnostics', getPageDiagnostics(debugContainer));
      }

      // Create iframe for printing
      iframe = document.createElement('iframe');
      iframe.style.position = 'fixed';
      iframe.style.width = '1280px';
      iframe.style.height = '900px';
      iframe.style.border = 'none';
      iframe.style.right = '0';
      iframe.style.bottom = '0';
      iframe.style.opacity = '0';
      iframe.style.pointerEvents = 'none';
      iframe.style.visibility = 'hidden';
      document.body.appendChild(iframe);

      const iframeWindow = iframe.contentWindow;
      const doc = iframeWindow?.document;
      if (!doc || !iframeWindow) throw new Error('Could not access iframe document');

      // Exclude stale pagedjs-generated styles from previous runs; we add only current export styles below.
      const existingStyles = Array.from(document.querySelectorAll('style:not([data-pagedjs-inserted-styles]), link[rel="stylesheet"]'))
        .map(el => el.outerHTML)
        .join('');
      const currentPagedStyles = exportPagedStyleElements
        .map((el) => `<style data-pagedjs-inserted-styles>${el.textContent ?? ''}</style>`)
        .join('');

      doc.open();
      doc.write(`<!DOCTYPE html>
<html>
<head>
  <title>${title}</title>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  ${existingStyles}
  ${currentPagedStyles}
  <style>${pagedStyles}</style>
  <style>${printFrameStyles}</style>
</head>
<body>
  <div class="print-root">
    ${renderedPages}
  </div>
</body>
</html>`);
      doc.close();

      // Wait for content to render, then trigger print
      await new Promise<void>((resolve) => {
        const onLoad = async () => {
          await waitForPrintDocumentReady(iframeWindow, doc);

          if (exportDebugEnabled) {
            debugLog('iframe page diagnostics', getPageDiagnostics(doc));
          }

          setTimeout(() => {
            try {
              iframeWindow.focus();
              iframeWindow.print();
            } catch (e) {
              console.warn('Print failed:', e);
              // Fallback: open in new window
              const printWindow = window.open('', '_blank');
              if (printWindow) {
                printWindow.document.write(doc.documentElement.outerHTML);
                printWindow.document.close();
                printWindow.print();
              }
            }
            resolve();
          }, 300);
        };

        if (doc.readyState === 'complete') {
          onLoad();
        } else {
          iframe.addEventListener('load', onLoad);
        }
      });

      // Cleanup
      setTimeout(() => {
        cleanup();
      }, 3000);

      setIsExporting(false);
      toast.dismiss(toastId);
      toast.success('Export completed');

    } catch (error) {
      cleanup();
      console.error('Export error:', error);
      toast.error('Failed to export PDF');
      setIsExporting(false);
      toast.dismiss(toastId);
    }
  }, []);

  return { printPdf, isExporting };
};
