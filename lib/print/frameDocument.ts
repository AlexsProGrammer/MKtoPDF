/** The HTML page that holds finished pages, for printing and for Page Preview. */
import codeCss from 'highlight.js/styles/github.min.css?inline';
import printBaseCss from '../../styles/print-base.css?inline';
import { FONT_CSS } from '../fontFaces';
import { Orientation, PageSize, pageSizeCss, paperDimensions } from '../paper';

export interface FrameInput {
  pagesHtml: string;
  /** CSS created by Paged.js for these pages. */
  css: string;
  orientation: Orientation;
  pageSize: PageSize;
  background: string;
}

const PRINT_LAYOUT = (size: string, widthMm: number) => `
/* A page margin of 0 makes Chrome preselect "None" and drop its own headers and footers.
   Paged.js has already put the margins into the pages. */
@page { margin: 0; size: ${size}; }
.print-root { width: ${widthMm}mm; min-width: ${widthMm}mm; margin: 0 auto; }
.pagedjs_pages { display: block !important; padding: 0 !important; width: ${widthMm}mm !important; margin: 0 auto !important; }
.pagedjs_page { margin: 0 auto !important; box-shadow: none !important; break-after: page; page-break-after: always; }
.pagedjs_page:last-child { break-after: auto; page-break-after: auto; }
/* The pages are already split here. Breaking again would add empty pages. */
.page-break, hr.print-page-break { break-before: auto !important; page-break-before: auto !important; }
`;

// Pages out of view are not drawn. Set after pagination, which has to measure them.
const SCREEN_LAYOUT = (width: number, height: number) => `
.pagedjs_page { content-visibility: auto; contain-intrinsic-size: ${width}mm ${height}mm; }
html { overflow: hidden; }
body { background: #e9eaee; }
.print-root { width: max-content; min-width: 100%; padding: 1rem; box-sizing: border-box; }
.pagedjs_pages { display: flex; flex-direction: column; align-items: center; width: 100%; }
.pagedjs_page { flex: none; margin-bottom: 2rem; box-shadow: 0 4px 6px -1px rgba(0,0,0,0.1), 0 2px 4px -1px rgba(0,0,0,0.06); }
`;

export async function buildFrameDocument({ pagesHtml, css, orientation, pageSize, background }: FrameInput, purpose: 'print' | 'screen'): Promise<string> {
  // Only documents with formulas need the math styles.
  const katexCss = pagesHtml.includes('katex') ? (await import('katex/dist/katex.min.css?inline')).default : '';
  // The background comes from stored settings and must not end the style element.
  const bg = background.replace(/[<>{};]/g, '');
  const paper = paperDimensions(pageSize, orientation);
  const layout = purpose === 'print'
    ? `${PRINT_LAYOUT(pageSizeCss(pageSize, orientation), paper.width)} html, body, .print-root { background: ${bg}; }`
    : SCREEN_LAYOUT(paper.width, paper.height);

  return `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="referrer" content="no-referrer">
  <title></title>
  <style>${printBaseCss}</style>
  <style>${FONT_CSS}</style>
  <style>${katexCss}</style>
  <style>${codeCss}</style>
  <style data-pagedjs-inserted-styles>${css.replace(/<\/style/gi, '<\\/style')}</style>
  <style>${layout}</style>
</head>
<body><div class="print-root">${pagesHtml}</div></body>
</html>`;
}
