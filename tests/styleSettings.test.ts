import { describe, expect, it } from 'vitest';
import { DEFAULT_STYLE_SETTINGS, loadStyleSettings } from '../lib/styleSettings';

describe('loadStyleSettings', () => {
  it.each([null, undefined, 'text', 42, []])('returns the defaults for %j', (raw) => {
    expect(loadStyleSettings(raw)).toEqual(DEFAULT_STYLE_SETTINGS);
  });

  it('keeps valid values', () => {
    const stored = { fontSize: 18, orientation: 'landscape', paragraphAlign: 'justify', headerLeft: 'x', codeBlockWrap: false, calloutColors: { note: '#000000' } };
    expect(loadStyleSettings(stored)).toEqual({ ...DEFAULT_STYLE_SETTINGS, ...stored });
  });

  it('ignores values of the wrong type and unknown choices', () => {
    const result = loadStyleSettings({ fontSize: '18', codeBlockWrap: 'no', headerLeft: null, orientation: 'diagonal', paragraphAlign: 'right', worksheetSpaceBorder: 'wavy', calloutColors: 'red' });
    expect(result).toEqual(DEFAULT_STYLE_SETTINGS);
  });

  it('limits numbers to the slider range', () => {
    const result = loadStyleSettings({ fontSize: 900, lineHeight: 0, maxContentWidth: -5, worksheetLineHeightMm: 100, worksheetGridSizeMm: NaN });
    expect(result).toMatchObject({ fontSize: 24, lineHeight: 1.2, maxContentWidth: 500, worksheetLineHeightMm: 15, worksheetGridSizeMm: 5 });
  });

  it('drops unknown keys, stored fonts and non-text callout colors', () => {
    const result = loadStyleSettings({ evil: 1, customFonts: [{ name: 'a', dataUrl: 'data:,' }], calloutColors: { tip: 3, bug: '#111111' } });
    expect('evil' in result).toBe(false);
    expect(result.customFonts).toEqual([]);
    expect(result.calloutColors).toEqual({ bug: '#111111' });
  });

  it('removes characters that would break CSS from font names', () => {
    expect(loadStyleSettings({ fontFamily: 'My "Font"\n\\' }).fontFamily).toBe('My Font');
  });
});
