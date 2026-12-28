export type Orientation = 'portrait' | 'landscape';

const A4_MM = {
  portrait: { width: 210, height: 297 },
  landscape: { width: 297, height: 210 },
} as const;

export function getPageGeometry(orientation: Orientation, hasHeaderOrFooter: boolean) {
  // Keep default spacing when no margin boxes are used.
  const marginMm = hasHeaderOrFooter ? 18 : 20;
  const { width, height } = A4_MM[orientation];
  return {
    marginMm,
    pageWidthMm: width,
    pageHeightMm: height,
    contentWidthMm: width - marginMm * 2,
    contentHeightMm: height - marginMm * 2,
  };
}
