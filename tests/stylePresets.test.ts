import { describe, expect, it } from 'vitest';
import { SettingsHistory } from '../lib/settingsHistory';
import { applyPreset, BUILT_IN_PRESETS, loadPresets, missingFonts, parsePresetFile, toPresetFile, uniqueName } from '../lib/stylePresets';
import { DEFAULT_STYLE_SETTINGS, StyleSettings } from '../lib/styleSettings';

// Stands in for CSS.supports, which Node does not have.
const isColor = (value: string) => /^#[0-9a-f]{3,8}$/i.test(value);
const settings = (patch: Partial<StyleSettings> = {}): StyleSettings => ({ ...DEFAULT_STYLE_SETTINGS, ...patch });
const parse = (value: unknown) => parsePresetFile(typeof value === 'string' ? value : JSON.stringify(value), isColor);

describe('preset files', () => {
  it('give the same settings after saving and loading', () => {
    const own = settings({
      fontSize: 18, fontFamily: 'My Font', margins: { top: 10, right: 11, bottom: 12, left: 13 }, pageSize: 'A5',
      headerLeft: 'x {date}', calloutColors: { note: '#000000' }, plainBackgrounds: true, dateFormat: 'iso',
    });
    expect(parse(toPresetFile('Mine', { ...own, customFonts: [{ name: 'My Font', url: 'blob:x' }] }))).toEqual({ name: 'Mine', settings: own });
  });

  it.each([
    'not json', '[]', '{}', '{"type":"mktopdf-style-preset"}', '{"type":"mktopdf-style-preset","name":"a","settings":3}',
    '{"type":"mktopdf-style-preset","name":"  ","settings":{}}',
  ])('rejects %s', (text) => {
    expect(() => parse(text)).toThrow();
  });

  it('rejects a huge file', () => {
    expect(() => parse(' '.repeat(2_000_000))).toThrow();
  });

  it('replaces colors that are not colors', () => {
    const result = parse({ type: 'mktopdf-style-preset', name: 'a', settings: {
      textColor: 'red; } body { display: none', headerFooterColor: 'url(x)', accentColor: '#123456', h1Color: '',
      calloutColors: { note: 'nope', tip: '#111' },
    } }).settings;
    expect(result).toMatchObject({ textColor: DEFAULT_STYLE_SETTINGS.textColor, headerFooterColor: '#64748b', accentColor: '#123456', h1Color: '', calloutColors: { tip: '#111' } });
  });

  it('loads an old preset without the newer settings', () => {
    const result = parse({ type: 'mktopdf-style-preset', name: 'Old', settings: { fontSize: 14 } }).settings;
    expect(result).toMatchObject({ fontSize: 14, pageSize: 'A4', margins: null, dateFormat: 'auto', plainBackgrounds: false });
  });

  it('keeps only usable stored presets', () => {
    expect(loadPresets('text', isColor)).toEqual([]);
    expect(loadPresets([null, { name: 'ok', settings: {} }, { name: 3 }], isColor).map((p) => p.name)).toEqual(['ok']);
  });
});

describe('applying', () => {
  const current = settings({ pageSize: 'Letter', orientation: 'landscape', footerCenter: '{page}', dateFormat: 'dmy', fontSize: 22 });

  it('keeps paper, header and footer with an included preset', () => {
    const academic = BUILT_IN_PRESETS.find((p) => p.name === 'Academic')!;
    expect(applyPreset(current, academic)).toMatchObject({
      pageSize: 'Letter', orientation: 'landscape', footerCenter: '{page}', dateFormat: 'dmy',
      fontFamily: 'serif', paragraphAlign: 'justify', fontSize: 15,
    });
  });

  it('takes everything from an own preset, but keeps the uploaded fonts', () => {
    const fonts = [{ name: 'F', url: 'blob:x' }];
    const result = applyPreset({ ...current, customFonts: fonts }, { name: 'a', settings: settings() });
    expect(result).toEqual({ ...settings(), customFonts: fonts });
  });

  it('includes the five presets', () => {
    expect(BUILT_IN_PRESETS.map((p) => p.name)).toEqual(['Default', 'Academic', 'Compact', 'Print friendly', 'Worksheet']);
  });

  it('names fonts that are missing', () => {
    const used = settings({ fontFamily: 'Gone', headingFontFamily: 'Here' });
    expect(missingFonts(used, [{ name: 'Here', url: 'blob:x' }])).toEqual(['Gone']);
    expect(missingFonts(settings({ fontFamily: 'serif' }), [])).toEqual([]);
  });

  it('gives a taken name a number', () => {
    expect(uniqueName('A', ['B'])).toBe('A');
    expect(uniqueName('A', ['A', 'A 2'])).toBe('A 3');
  });
});

describe('SettingsHistory', () => {
  it('goes back one step at a time', () => {
    const history = new SettingsHistory<number>();
    history.record(1, 'a', 0);
    history.record(2, 'b', 10);
    expect([history.undo(), history.undo(), history.undo()]).toEqual([2, 1, undefined]);
  });

  it('counts a dragged slider as one step', () => {
    const history = new SettingsHistory<number>();
    history.record(1, 'fontSize', 0);
    history.record(2, 'fontSize', 500);
    history.record(3, 'fontSize', 900);
    history.record(4, 'fontSize', 5000);
    expect([history.undo(), history.undo(), history.size]).toEqual([4, 1, 0]);
  });

  it('keeps the last 20', () => {
    const history = new SettingsHistory<number>();
    for (let i = 0; i < 30; i++) history.record(i, `k${i}`, i);
    expect(history.size).toBe(20);
    expect(history.undo()).toBe(29);
  });
});
