import { hasCustomHeaderFooter } from '../headerFooter';
import { evenMargins, PageMargins, paperDimensions, type Orientation } from '../paper';
import type { StyleSettings } from '../styleSettings';

export type { Orientation };

/** Below this a header or footer does not fit into the margin. */
const HEADER_MARGIN_MM = 12;

/** Without own margins, headers and footers get a little more room. */
export function getMargins(settings: StyleSettings): PageMargins {
  return settings.margins ?? evenMargins(hasCustomHeaderFooter(settings) ? 18 : 20);
}

export function getPageGeometry(settings: StyleSettings, orientation: Orientation = settings.orientation) {
  const margins = getMargins(settings);
  const { width, height } = paperDimensions(settings.pageSize, orientation);
  return {
    margins,
    pageWidthMm: width,
    pageHeightMm: height,
    contentWidthMm: width - margins.left - margins.right,
    contentHeightMm: height - margins.top - margins.bottom,
  };
}

/** A sentence to show if a header or footer does not fit into its margin. */
export function marginWarning(settings: StyleSettings): string | null {
  const { top, bottom } = getMargins(settings);
  const used = (...texts: string[]) => texts.some((text) => text.trim());
  const small = [
    top < HEADER_MARGIN_MM && used(settings.headerLeft, settings.headerCenter, settings.headerRight) && 'top',
    bottom < HEADER_MARGIN_MM && used(settings.footerLeft, settings.footerCenter, settings.footerRight) && 'bottom',
  ].filter(Boolean);
  if (!small.length) return null;
  return `The ${small.join(' and ')} margin is below ${HEADER_MARGIN_MM} mm, so the ${small.length > 1 ? 'header and footer' : small[0] === 'top' ? 'header' : 'footer'} may be cut off.`;
}
