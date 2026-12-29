import { escapeCssString } from './cssText';
import { DATE_FORMATS, type DateFormat } from './dates';
import { FONT_FAMILIES, type FontKey } from './fonts';
import { MARGIN_RANGE, MARGIN_SIDES, PAGE_SIZES, type PageMargins, type PageSize } from './paper';

/** An uploaded font. The file is in the database; `url` points to it while the app is open. */
export interface CustomFont {
    name: string;
    url: string;
}

/**
 * Style settings interface for the MKtoPDF preview customization.
 * All values map to CSS custom properties (--md-*).
 */
export interface StyleSettings {
    // Typography
    fontFamily: string; // 'sans' | 'serif' | 'mono' or a custom font name
    headingFontFamily: string; // 'sans' | 'serif' | 'mono' or a custom font name
    fontSize: number; // in px (14-22)
    lineHeight: number; // 1.4 - 2.0

    // Colors
    accentColor: string;
    headingColor: string;
    h1Color: string;
    h2Color: string;
    h3Color: string;
    h4Color: string;
    textColor: string;
    paragraphColor: string;
    backgroundColor: string;
    codeBgColor: string;
    codeTextColor: string;
    codeBlockWrap: boolean;
    codeBlockLineNumbers: boolean;

    // Table colors
    tableBorderColor: string;
    tableHeaderBg: string;
    tableHeaderColor: string;
    tableStripeColor: string;
    tableRowBg: string;                                     // empty means no fill
    tableRepeatHeader: boolean;
    tableSplitShort: 'always' | 'half' | 'never';           // when a table that fits on a page may be split
    tableFitWidth: boolean;                                 // make wide tables smaller until they fit
    tableScale: number;                                     // text and padding of tables, in percent

    // Layout
    maxContentWidth: number; // in px (600-1200)
    paragraphAlign: 'left' | 'justify';
    orientation: 'portrait' | 'landscape';
    pageSize: PageSize;
    margins: PageMargins | null;                            // in mm; null means automatic

    // Header & Footer
    headerLeft: string;
    headerCenter: string;
    headerRight: string;
    footerLeft: string;
    footerCenter: string;
    footerRight: string;
    headerFooterColor: string;
    dateFormat: DateFormat;                                 // how {date} is written

    // Custom uploaded fonts. Filled in at runtime and never stored with the settings.
    customFonts: CustomFont[];

    // Text extras
    linkColor: string;
    calloutTextColor: string;
    plainBackgrounds: boolean;                              // no colored backgrounds, to save ink

    // Callout overrides (optional per-type color overrides)
    calloutColors: Partial<Record<string, string>>;

    // Worksheet fill-in elements
    worksheetLineHeightMm: number;                          // height per ruled line in mm
    worksheetGridSizeMm: number;                            // grid cell size in mm
    worksheetSpaceBorder: 'none' | 'dashed' | 'solid';     // empty-space border style
    worksheetLineColor: string;                             // color for ruled lines
    worksheetGridColor: string;                             // color for grid (graph paper) lines
    worksheetBorderColor: string;                           // color for outer border
}

export const DEFAULT_STYLE_SETTINGS: StyleSettings = {
    fontFamily: 'sans',
    headingFontFamily: 'sans',
    fontSize: 16,
    lineHeight: 1.6,
    accentColor: '#4f46e5',
    headingColor: '#1e293b',
    h1Color: '',
    h2Color: '',
    h3Color: '',
    h4Color: '',
    textColor: '#334155',
    paragraphColor: '',
    backgroundColor: '#ffffff',
    codeBgColor: '#f6f8fa',
    codeTextColor: '',
    codeBlockWrap: true,
    codeBlockLineNumbers: false,
    tableBorderColor: '#e2e8f0',
    tableHeaderBg: '#f1f5f9',
    tableHeaderColor: '#475569',
    tableStripeColor: '#fafbfc',
    tableRowBg: '',
    tableRepeatHeader: true,
    tableSplitShort: 'half',
    tableFitWidth: true,
    tableScale: 100,
    maxContentWidth: 900,
    paragraphAlign: 'left',
    orientation: 'portrait',
    pageSize: 'A4',
    margins: null,
    headerLeft: '',
    headerCenter: '',
    headerRight: '',
    footerLeft: '',
    footerCenter: '',
    footerRight: '',
    headerFooterColor: '#64748b',
    dateFormat: 'auto',
    linkColor: '',
    calloutTextColor: '#475569',
    plainBackgrounds: false,
    customFonts: [],
    calloutColors: {},
    worksheetLineHeightMm: 7,
    worksheetGridSizeMm: 5,
    worksheetSpaceBorder: 'dashed',
    worksheetLineColor: '#aaaaaa',
    worksheetGridColor: '#cccccc',
    worksheetBorderColor: '#bbbbbb',
};

/**
 * Resolve a font key ('sans', 'serif', 'mono', or a custom font name) to a CSS font-family value.
 */
export function resolveFontFamily(key: string, customFonts: CustomFont[] = []): string {
    if (Object.hasOwn(FONT_FAMILIES, key)) return FONT_FAMILIES[key as FontKey].stack;
    // Custom font — the @font-face name is the font name itself
    const custom = customFonts.find((f) => f.name === key);
    if (custom) return `"${escapeCssString(custom.name)}", sans-serif`;
    return FONT_FAMILIES.sans.stack;
}

/** Font names are written into CSS and style attributes. */
export function sanitizeFontName(name: string): string {
    return name.replace(/["'\\\r\n<>]/g, '').trim();
}

// The same limits as the sliders in the style settings.
const NUMBER_RANGES: Partial<Record<keyof StyleSettings, [number, number]>> = {
    fontSize: [12, 24],
    lineHeight: [1.2, 2.2],
    maxContentWidth: [500, 1400],
    tableScale: [50, 120],
    worksheetLineHeightMm: [4, 15],
    worksheetGridSizeMm: [3, 15],
};

const CHOICES: Partial<Record<keyof StyleSettings, string[]>> = {
    orientation: ['portrait', 'landscape'],
    dateFormat: [...DATE_FORMATS],
    pageSize: [...PAGE_SIZES],
    paragraphAlign: ['left', 'justify'],
    worksheetSpaceBorder: ['none', 'dashed', 'solid'],
    tableSplitShort: ['always', 'half', 'never'],
};

// Colors are written into CSS, where url(...) would load a file.
const isColorKey = (key: string) => /(Color|Bg)$/.test(key);
const loadsFile = (value: unknown) => typeof value === 'string' && /url\s*\(|image-set|\\/i.test(value);

const isObject = (value: unknown): value is Record<string, unknown> =>
    typeof value === 'object' && value !== null && !Array.isArray(value);

function loadMargins(value: unknown): PageMargins | null {
    if (!isObject(value) || !MARGIN_SIDES.every((side) => Number.isFinite(value[side]))) return null;
    const [min, max] = MARGIN_RANGE;
    return Object.fromEntries(MARGIN_SIDES.map((side) => [side, Math.min(max, Math.max(min, value[side] as number))])) as unknown as PageMargins;
}

/**
 * Turn whatever was stored into complete, usable settings.
 * `fallback` replaces defaults for values that are not stored.
 */
export function loadStyleSettings(raw: unknown, fallback: Partial<StyleSettings> = {}): StyleSettings {
    const result: any = { ...DEFAULT_STYLE_SETTINGS, ...fallback, customFonts: [], calloutColors: {} };
    if (!isObject(raw)) return result;

    for (const key of Object.keys(DEFAULT_STYLE_SETTINGS) as (keyof StyleSettings)[]) {
        const value = raw[key];
        if (key === 'customFonts') continue;
        if (key === 'margins') {
            result[key] = loadMargins(value);
            continue;
        }
        if (key === 'calloutColors') {
            if (isObject(value)) {
                result[key] = Object.fromEntries(Object.entries(value).filter(([, color]) => typeof color === 'string' && !loadsFile(color)));
            }
            continue;
        }
        if (typeof value !== typeof DEFAULT_STYLE_SETTINGS[key]) continue;
        if (isColorKey(key) && loadsFile(value)) continue;
        if (CHOICES[key] && !CHOICES[key]!.includes(value as string)) continue;
        const range = NUMBER_RANGES[key];
        if (range) {
            if (!Number.isFinite(value)) continue;
            result[key] = Math.min(range[1], Math.max(range[0], value as number));
        } else {
            result[key] = value;
        }
    }
    result.fontFamily = sanitizeFontName(result.fontFamily);
    result.headingFontFamily = sanitizeFontName(result.headingFontFamily);
    return result;
}

/**
 * Build @font-face CSS rules for all custom fonts.
 */
export function buildFontFaceRules(customFonts: CustomFont[] | undefined): string {
    if (!customFonts?.length) return '';
    return customFonts
        .map(
            (f) =>
                `@font-face { font-family: "${escapeCssString(f.name)}"; src: url("${escapeCssString(f.url)}"); font-weight: normal; font-style: normal; }`
        )
        .join('\n');
}

/**
 * Convert StyleSettings to a record of CSS custom properties.
 */
export function stylesToCSSVars(settings: StyleSettings): Record<string, string> {
    return {
        '--md-font-family': resolveFontFamily(settings.fontFamily, settings.customFonts),
        '--md-heading-font-family': resolveFontFamily(settings.headingFontFamily, settings.customFonts),
        '--md-font-size': `${settings.fontSize}px`,
        '--md-line-height': `${settings.lineHeight}`,
        '--md-accent-color': settings.accentColor || '#4f46e5',
        '--md-heading-color': settings.headingColor || '#1e293b',
        '--md-h1-color': settings.h1Color || settings.headingColor || '#1e293b',
        '--md-h2-color': settings.h2Color || settings.headingColor || '#1e293b',
        '--md-h3-color': settings.h3Color || settings.headingColor || '#1e293b',
        '--md-h4-color': settings.h4Color || settings.headingColor || '#1e293b',
        '--md-text-color': settings.textColor || '#334155',
        '--md-p-color': settings.paragraphColor || settings.textColor || '#334155',
        '--md-bg-color': settings.backgroundColor || '#ffffff',
        '--md-code-bg': settings.codeBgColor || '#f6f8fa',
        '--md-code-color': settings.codeTextColor || 'inherit',
        '--md-code-white-space': settings.codeBlockWrap ? 'pre-wrap' : 'pre',
        '--md-link-color': settings.linkColor || settings.accentColor || '#4f46e5',
        '--md-callout-text-color': settings.calloutTextColor || '#475569',
        '--md-table-border': settings.tableBorderColor || '#e2e8f0',
        '--md-table-header-bg': settings.tableHeaderBg || '#f1f5f9',
        '--md-table-header-color': settings.tableHeaderColor || '#475569',
        '--md-table-stripe-bg': settings.tableStripeColor || '#fafbfc',
        '--md-table-row-bg': settings.tableRowBg || 'transparent',
        '--md-table-scale': `${settings.tableScale / 100}`,
        '--md-max-width': `${settings.maxContentWidth}px`,
        '--md-p-align': settings.paragraphAlign,
    };
}

/**
 * Callout type definitions with default colors and icons.
 */
export const CALLOUT_TYPES: Record<string, { color: string; icon: string; aliases: string[] }> = {
    note: { color: '#448aff', icon: 'ℹ️', aliases: ['info'] },
    tip: { color: '#00bfa5', icon: '💡', aliases: ['hint'] },
    important: { color: '#7c4dff', icon: '❗', aliases: [] },
    warning: { color: '#ff9100', icon: '⚠️', aliases: ['caution', 'attention'] },
    danger: { color: '#ff1744', icon: '⛔', aliases: ['error'] },
    example: { color: '#7c4dff', icon: '📋', aliases: [] },
    quote: { color: '#9e9e9e', icon: '💬', aliases: ['cite'] },
    success: { color: '#00c853', icon: '✅', aliases: ['check', 'done'] },
    question: { color: '#ffab00', icon: '❓', aliases: ['faq', 'help'] },
    bug: { color: '#ff1744', icon: '🐛', aliases: [] },
    abstract: { color: '#00bcd4', icon: '📝', aliases: ['summary', 'tldr'] },
    todo: { color: '#448aff', icon: '📌', aliases: [] },
};

/**
 * Resolve a callout type string (including aliases) to the canonical type.
 */
export function resolveCalloutType(raw: string): string {
    const lower = raw.toLowerCase().trim();
    if (CALLOUT_TYPES[lower]) return lower;
    for (const [key, def] of Object.entries(CALLOUT_TYPES)) {
        if (def.aliases.includes(lower)) return key;
    }
    return 'note'; // fallback
}
