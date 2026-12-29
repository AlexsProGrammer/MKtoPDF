import documentCss from '../../styles/document.css?inline';
import { buildPageRules } from '../headerFooter';
import { PAGED_TABLE_CSS } from '../pagedDocument';
import { buildFontFaceRules, StyleSettings, stylesToCSSVars } from '../styleSettings';
import { plainCss } from '../plainCss';
import { worksheetVars } from '../worksheetCss';
import { getPageGeometry, Orientation } from './geometry';

/** The complete stylesheet that Paged.js lays the pages out with. */
export function buildDocumentCss(settings: StyleSettings, orientation: Orientation, title: string): string {
  const geometry = getPageGeometry(settings, orientation);
  const cssVars = Object.entries(stylesToCSSVars(settings))
    .map(([key, value]) => `${key}: ${value};`)
    .join('\n');

  return `
${buildFontFaceRules(settings.customFonts)}
${buildPageRules(settings, orientation, { marginMm: geometry.margins, docName: title })}
:root {
  --md-export-content-width: ${geometry.contentWidthMm}mm;
  --md-export-content-height: ${geometry.contentHeightMm}mm;
  ${worksheetVars(settings)}
}
.pagedjs_page {
  ${cssVars}
  background-color: var(--md-bg-color);
  flex: none;
}
.pagedjs_margin-content { font-size: 9pt; }
${documentCss}
${PAGED_TABLE_CSS}
.pagedjs_page_content {
  width: 100%;
  max-width: min(var(--md-max-width, 900px), var(--md-export-content-width));
}
${settings.plainBackgrounds ? plainCss('.pagedjs_page_content') : ''}
`;
}
