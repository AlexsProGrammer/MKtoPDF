/** Paper sizes and margins. The only place that knows the measurements. */

export const PAGE_SIZES = ['A4', 'A5', 'Letter', 'Legal'] as const;
export type PageSize = (typeof PAGE_SIZES)[number];
export type Orientation = 'portrait' | 'landscape';

/** Upright, in mm. */
const PAPER_MM: Record<PageSize, { width: number; height: number }> = {
  A4: { width: 210, height: 297 },
  A5: { width: 148, height: 210 },
  Letter: { width: 215.9, height: 279.4 },
  Legal: { width: 215.9, height: 355.6 },
};

export function paperDimensions(size: PageSize, orientation: Orientation) {
  const { width, height } = PAPER_MM[size];
  return orientation === 'landscape' ? { width: height, height: width } : { width, height };
}

/** For the `size` property of an `@page` rule. */
export function pageSizeCss(size: PageSize, orientation: Orientation): string {
  const { width, height } = paperDimensions(size, orientation);
  return `${width}mm ${height}mm`;
}

export interface PageMargins { top: number; right: number; bottom: number; left: number }

export const MARGIN_SIDES = ['top', 'right', 'bottom', 'left'] as const;
export const MARGIN_RANGE = [5, 50] as const;
/** "Normal" is no own margins at all, so that the automatic ones apply. */
export const MARGIN_PRESETS = { narrow: 12, wide: 30 } as const;

export const evenMargins = (mm: number): PageMargins => ({ top: mm, right: mm, bottom: mm, left: mm });

/** Set on the first start and never changed, so that the paper does not change later. */
export const PAPER_KEY = 'MD_PAPER_DEFAULT';

/** Letter is the usual paper in the United States and Canada. */
export const paperForLanguage = (language: string): PageSize => (/-(US|CA)$/i.test(language) ? 'Letter' : 'A4');

/** The paper size for settings that do not name one. */
export function paperDefault(): PageSize {
  try {
    return localStorage.getItem(PAPER_KEY) === 'Letter' ? 'Letter' : 'A4';
  } catch {
    return 'A4';
  }
}

/**
 * Decides once which paper a new user starts with. Anyone who has used the app before keeps
 * A4: they have something stored, either a setting or a document.
 */
export async function choosePaperDefault(countDocuments: () => Promise<number>, language = navigator.language): Promise<void> {
  if (localStorage.getItem(PAPER_KEY) !== null) return;
  const used = Object.keys(localStorage).some((key) => key.startsWith('MD_')) || (await countDocuments()) > 0;
  localStorage.setItem(PAPER_KEY, used ? 'A4' : paperForLanguage(language));
}
