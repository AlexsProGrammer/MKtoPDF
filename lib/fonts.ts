/** The built-in fonts, in the order of the menus. */
export type FontKey = 'sans' | 'serif' | 'mono' | 'arial' | 'times-new-roman' | 'courier-new' | 'verdana';

interface BuiltInFont {
  name: string;
  /** Shown after the name in the style settings. */
  kind?: string;
  /** Used for document styles. */
  stack: string;
  /** Written into the text by the toolbar, and used to show the font in menus. */
  inline: string;
  /** Comes with the app. The others come with the device and can differ, or be missing. */
  included?: boolean;
}

export const FONT_FAMILIES: Record<FontKey, BuiltInFont> = {
  sans: {
    name: 'Inter', kind: 'Sans Serif', included: true,
    stack: "'Inter Variable', 'Inter', ui-sans-serif, system-ui, -apple-system, sans-serif",
    inline: "'Inter Variable', Inter, sans-serif",
  },
  serif: { name: 'Georgia', kind: 'Serif', stack: "'Georgia', 'Times New Roman', serif", inline: 'Georgia, serif' },
  mono: {
    name: 'Fira Code', kind: 'Mono', included: true,
    stack: "'Fira Code', 'JetBrains Mono', ui-monospace, monospace",
    inline: "'Fira Code', monospace",
  },
  arial: { name: 'Arial', stack: 'Arial, Helvetica, sans-serif', inline: 'Arial, Helvetica, sans-serif' },
  'times-new-roman': { name: 'Times New Roman', stack: "'Times New Roman', Times, serif", inline: "'Times New Roman', Times, serif" },
  'courier-new': { name: 'Courier New', stack: "'Courier New', Courier, monospace", inline: "'Courier New', Courier, monospace" },
  verdana: { name: 'Verdana', stack: 'Verdana, Geneva, sans-serif', inline: 'Verdana, Geneva, sans-serif' },
};

export const BUILT_IN_FONTS = Object.entries(FONT_FAMILIES).map(([key, font]) => {
  const menuLabel = font.included ? font.name : `${font.name} (depends on device)`;
  return { ...font, key, menuLabel, longLabel: font.kind && font.included ? `${font.name} (${font.kind})` : menuLabel };
});
