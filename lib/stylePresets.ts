/** Sets of style settings, included ones and the user's own. A preset file is untrusted input. */
import { FONT_FAMILIES } from './fonts';
import { evenMargins, MARGIN_PRESETS } from './paper';
import { CustomFont, DEFAULT_STYLE_SETTINGS, loadStyleSettings, StyleSettings } from './styleSettings';

export interface StylePreset {
  name: string;
  /** Without the uploaded fonts: a preset names fonts but does not contain them. */
  settings: StyleSettings;
}

export interface IncludedPreset {
  name: string;
  description: string;
  /** What differs from the defaults. */
  changes: Partial<StyleSettings>;
}

export const BUILT_IN_PRESETS: IncludedPreset[] = [
  { name: 'Default', description: 'The look the app starts with', changes: {} },
  {
    name: 'Academic',
    description: 'Serif fonts and justified text',
    changes: {
      fontFamily: 'serif', headingFontFamily: 'serif', fontSize: 15, paragraphAlign: 'justify',
      accentColor: '#1e293b', headingColor: '#111827', textColor: '#1f2937', linkColor: '#1d4ed8',
    },
  },
  {
    name: 'Compact',
    description: 'Small text and narrow margins, for fewer pages',
    changes: { fontSize: 13, lineHeight: 1.4, margins: evenMargins(MARGIN_PRESETS.narrow) },
  },
  {
    name: 'Print friendly',
    description: 'Black text and no colored backgrounds, to save ink',
    changes: {
      plainBackgrounds: true, accentColor: '#374151', headingColor: '#000000', textColor: '#000000',
      calloutTextColor: '#111827', codeBgColor: '#ffffff', tableHeaderBg: '#ffffff', tableHeaderColor: '#000000',
      tableStripeColor: '#ffffff', tableBorderColor: '#9ca3af',
    },
  },
  {
    name: 'Worksheet',
    description: 'Open line spacing and wider writing lines',
    changes: { lineHeight: 1.8, worksheetLineHeightMm: 9, worksheetSpaceBorder: 'solid', worksheetLineColor: '#888888' },
  },
];

/** An included preset changes the look. These belong to the document and stay. */
const KEPT = [
  'orientation', 'pageSize', 'dateFormat', 'headerFooterColor', 'customFonts',
  'headerLeft', 'headerCenter', 'headerRight', 'footerLeft', 'footerCenter', 'footerRight',
] as const;

export function applyPreset(current: StyleSettings, preset: StylePreset | IncludedPreset): StyleSettings {
  if ('settings' in preset) return { ...preset.settings, customFonts: current.customFonts };
  const kept = Object.fromEntries(KEPT.map((key) => [key, current[key]]));
  return { ...DEFAULT_STYLE_SETTINGS, calloutColors: {}, ...kept, ...preset.changes };
}

const FILE_TYPE = 'mktopdf-style-preset';
const MAX_FILE_LENGTH = 1_000_000;
const MAX_NAME_LENGTH = 80;

type ColorCheck = (value: string) => boolean;
const supportsColor: ColorCheck = (value) => CSS.supports('color', value);

/** Colors are written into CSS, so anything that is not one is replaced with the default. */
function checkedSettings(raw: unknown, isColor: ColorCheck): StyleSettings {
  const settings = loadStyleSettings(raw);
  for (const key of Object.keys(settings) as (keyof StyleSettings)[]) {
    const value = settings[key];
    if (/(Color|Bg)$/.test(key) && typeof value === 'string' && value && !isColor(value)) {
      (settings as unknown as Record<string, unknown>)[key] = DEFAULT_STYLE_SETTINGS[key];
    }
  }
  settings.calloutColors = Object.fromEntries(
    Object.entries(settings.calloutColors).filter(([, color]) => isColor(color!)),
  );
  return settings;
}

function toPreset(value: unknown, isColor: ColorCheck): StylePreset | null {
  const { name, settings } = (value ?? {}) as { name?: unknown; settings?: unknown };
  if (typeof name !== 'string' || !name.trim()) return null;
  if (typeof settings !== 'object' || settings === null || Array.isArray(settings)) return null;
  return { name: name.trim().slice(0, MAX_NAME_LENGTH), settings: checkedSettings(settings, isColor) };
}

export function toPresetFile(name: string, settings: StyleSettings): string {
  const { customFonts: _runtimeOnly, ...stored } = settings;
  return JSON.stringify({ type: FILE_TYPE, version: 1, name, settings: stored }, null, 2);
}

export function parsePresetFile(text: string, isColor = supportsColor): StylePreset {
  if (text.length > MAX_FILE_LENGTH) throw new Error('The file is too large for a style preset.');
  let file: unknown;
  try {
    file = JSON.parse(text);
  } catch {
    throw new Error('The file is not a style preset.');
  }
  const preset = (file as { type?: unknown } | null)?.type === FILE_TYPE ? toPreset(file, isColor) : null;
  if (!preset) throw new Error('The file is not a style preset.');
  return preset;
}

/** The stored presets, without any that cannot be used. */
export function loadPresets(raw: unknown, isColor = supportsColor): StylePreset[] {
  return Array.isArray(raw) ? raw.flatMap((entry) => toPreset(entry, isColor) ?? []) : [];
}

export function missingFonts(settings: StyleSettings, customFonts: CustomFont[]): string[] {
  const names = [settings.fontFamily, settings.headingFontFamily];
  return [...new Set(names)].filter((name) => !Object.hasOwn(FONT_FAMILIES, name) && !customFonts.some((f) => f.name === name));
}

export function uniqueName(name: string, taken: string[]): string {
  let result = name;
  for (let n = 2; taken.includes(result); n++) result = `${name} ${n}`;
  return result;
}
