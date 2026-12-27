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

/**
 * Shared by the live preview, Page Preview and PDF export. Lines are borders, not
 * background images, because the print renderer does not tile backgrounds reliably.
 */
export const WORKSHEET_CSS = `
.md-ws-space, .md-ws-lines, .md-ws-grid { display: block; box-sizing: border-box; width: 100%; background: #fff; border: 1px solid var(--ws-border-color, #bbbbbb); }
.md-ws-space { height: calc(var(--ws-rows, 1) * var(--ws-line-height, 7mm)); border-style: var(--ws-space-border-style, dashed); break-inside: avoid; }
.md-ws-row { box-sizing: border-box; break-inside: avoid; border-bottom: 1px solid var(--ws-line-color, #aaaaaa); height: var(--ws-line-height, 7mm); }
.md-ws-grid .md-ws-row { height: var(--ws-grid-size, 5mm); border-bottom-color: var(--ws-grid-color, #cccccc); overflow: hidden; }
.md-ws-row:last-child { border-bottom: none; }
.md-ws-row svg { display: block; width: 100%; height: var(--ws-grid-size, 5mm); }
.md-ws-row path { fill: none; stroke: var(--ws-grid-color, #cccccc); stroke-width: 1px; vector-effect: non-scaling-stroke; }
`;
