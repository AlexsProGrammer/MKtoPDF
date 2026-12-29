import type { StyleSettings } from './styleSettings';

/** Worksheet settings as CSS variable declarations. */
export function worksheetVars(settings: StyleSettings): string {
  return `
  --ws-line-height: ${settings.worksheetLineHeightMm ?? 7}mm;
  --ws-grid-size: ${settings.worksheetGridSizeMm ?? 5}mm;
  --ws-line-color: ${settings.worksheetLineColor || '#aaaaaa'};
  --ws-grid-color: ${settings.worksheetGridColor || '#cccccc'};
  --ws-border-color: ${settings.worksheetBorderColor || '#bbbbbb'};
  --ws-space-border-style: ${settings.worksheetSpaceBorder || 'dashed'};
`;
}
