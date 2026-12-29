/** Zoom and page position of Page Preview. */

/** `auto` fits the width but never enlarges. Numbers are percent. */
export type Zoom = 'auto' | 'width' | 'page' | number;

export const ZOOM_STEPS = [50, 75, 100, 125, 150, 200];
const [MIN, MAX] = [ZOOM_STEPS[0], ZOOM_STEPS[ZOOM_STEPS.length - 1]];

interface Size { width: number; height: number }

/** The factor the pages are shown at. `page` is one page with the space around it. */
export function fitScale(zoom: Zoom, available: Size, page: Size): number {
  if (typeof zoom === 'number') return zoom / 100;
  if (!available.width) return 1;
  const width = available.width / page.width;
  if (zoom === 'auto') return Math.min(1, width);
  const fit = zoom === 'page' && available.height ? Math.min(width, available.height / page.height) : width;
  return Math.min(MAX / 100, Math.max(0.1, fit));
}

/** The zoom after a pinch or wheel step, in percent. */
export function nextZoom(scale: number, factor: number): number {
  return Math.round(Math.min(MAX, Math.max(MIN, scale * factor * 100)));
}

/** The page that fills most of the window. */
export function currentPage(tops: number[], pageHeight: number, scrollTop: number, viewHeight: number): number {
  let best = 0;
  let most = 0;
  tops.forEach((top, i) => {
    const visible = Math.min(top + pageHeight, scrollTop + viewHeight) - Math.max(top, scrollTop);
    if (visible > most + 1) {
      best = i;
      most = visible;
    }
  });
  return best;
}
