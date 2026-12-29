/**
 * @vitest-environment jsdom
 */
import { describe, expect, it } from 'vitest';
import { escapeCssString } from '../lib/cssText';
import { getPageGeometry, marginWarning } from '../lib/print/geometry';
import { paperForLanguage } from '../lib/paper';
import { buildFontFaceRules, DEFAULT_STYLE_SETTINGS, loadStyleSettings, resolveFontFamily, StyleSettings, stylesToCSSVars } from '../lib/styleSettings';
import { findMissingImages } from '../lib/sessionImages';
import { markCheckedTasks } from '../lib/markdownEngine';

describe('CSS text', () => {
  it('keeps header and footer text out of the CSS variables', () => {
    const vars = stylesToCSSVars({ ...DEFAULT_STYLE_SETTINGS, headerLeft: 'a}b;"{c', footerRight: 'secret' });
    expect(Object.keys(vars).filter((key) => /^--md-(header|footer)-/.test(key))).toEqual([]);
    expect(Object.values(vars).join()).not.toContain('a}b');
  });

  it('falls back to a color when a color field was emptied', () => {
    const vars = stylesToCSSVars({ ...DEFAULT_STYLE_SETTINGS, textColor: '', headingColor: '', accentColor: '', backgroundColor: '', codeBgColor: '' });
    expect(Object.entries(vars).filter(([, value]) => value === '')).toEqual([]);
  });

  it('escapes quotes, backslashes, line breaks and closing tags', () => {
    expect(escapeCssString('a"b\\c\nd</style>')).toBe('a\\"b\\\\c\\A d\\3C /style>');
  });

  it('escapes font names and addresses', () => {
    const fonts = [{ name: 'My "Bold" \\ Font', url: 'blob:a"b' }];
    const rules = buildFontFaceRules(fonts);
    expect(rules).toContain('font-family: "My \\"Bold\\" \\\\ Font"');
    expect(rules).toContain('url("blob:a\\"b")');
    expect(resolveFontFamily(fonts[0].name, fonts)).toBe('"My \\"Bold\\" \\\\ Font", sans-serif');
  });
});

describe('page geometry', () => {
  const settings = (patch: Partial<StyleSettings> = {}) => ({ ...DEFAULT_STYLE_SETTINGS, ...patch });
  const even = (mm: number) => ({ top: mm, right: mm, bottom: mm, left: mm });

  it.each([
    ['portrait', '', 20, 210, 297, 170, 257],
    ['portrait', 'x', 18, 210, 297, 174, 261],
    ['landscape', '', 20, 297, 210, 257, 170],
    ['landscape', 'x', 18, 297, 210, 261, 174],
  ] as const)('%s, header: "%s"', (orientation, headerLeft, margin, pageWidthMm, pageHeightMm, contentWidthMm, contentHeightMm) => {
    expect(getPageGeometry(settings({ headerLeft }), orientation)).toEqual({ margins: even(margin), pageWidthMm, pageHeightMm, contentWidthMm, contentHeightMm });
  });

  it.each([
    ['A4', 210, 297],
    ['A5', 148, 210],
    ['Letter', 215.9, 279.4],
    ['Legal', 215.9, 355.6],
  ] as const)('%s', (pageSize, width, height) => {
    expect(getPageGeometry(settings({ pageSize }))).toMatchObject({ pageWidthMm: width, pageHeightMm: height });
    expect(getPageGeometry(settings({ pageSize }), 'landscape')).toMatchObject({ pageWidthMm: height, pageHeightMm: width });
  });

  it('uses own margins, also with a header', () => {
    const margins = { top: 10, right: 15, bottom: 25, left: 35 };
    expect(getPageGeometry(settings({ margins, headerLeft: 'x' }))).toMatchObject({ margins, contentWidthMm: 160, contentHeightMm: 262 });
  });

  it('warns about margins that are too small for a header or footer', () => {
    const margins = { top: 10, right: 20, bottom: 10, left: 20 };
    expect(marginWarning(settings({ margins }))).toBeNull();
    expect(marginWarning(settings({ margins, headerLeft: 'x' }))).toContain('top');
    expect(marginWarning(settings({ margins, footerRight: 'x' }))).toContain('bottom');
    expect(marginWarning(settings({ footerRight: 'x' }))).toBeNull();
  });
});

describe('paper settings', () => {
  it('keeps A4 and automatic margins for settings saved earlier', () => {
    expect(loadStyleSettings({ fontSize: 18 })).toMatchObject({ pageSize: 'A4', margins: null });
  });

  it('uses the given paper size only where none is stored', () => {
    expect(loadStyleSettings(null, { pageSize: 'Letter' }).pageSize).toBe('Letter');
    expect(loadStyleSettings({ pageSize: 'A5' }, { pageSize: 'Letter' }).pageSize).toBe('A5');
    expect(loadStyleSettings({ pageSize: 'B9' }).pageSize).toBe('A4');
  });

  it('limits margins and drops incomplete ones', () => {
    expect(loadStyleSettings({ margins: { top: 1, right: 99, bottom: 20, left: 7.5 } }).margins).toEqual({ top: 5, right: 50, bottom: 20, left: 7.5 });
    expect(loadStyleSettings({ margins: { top: 10 } }).margins).toBeNull();
    expect(loadStyleSettings({ margins: 'wide' }).margins).toBeNull();
  });

  it.each([['en-US', 'Letter'], ['en-CA', 'Letter'], ['fr-CA', 'Letter'], ['es-US', 'Letter'], ['en-GB', 'A4'], ['de-DE', 'A4'], ['en', 'A4'], ['ca', 'A4']])('%s gets %s', (language, size) => {
    expect(paperForLanguage(language)).toBe(size);
  });
});

describe('document helpers', () => {
  const container = (html: string) => Object.assign(document.createElement('div'), { innerHTML: html });

  it('names stored images that are missing', () => {
    const root = container('<img src="mkimg://gone" alt="Chart"><img src="mkimg://here"><img src="mkimg://unnamed"><img src="https://example.com/a.png">');
    expect(findMissingImages(root, { here: 'blob:x' })).toEqual(['Chart', 'mkimg://unnamed']);
  });

  it('marks checked task list items', () => {
    const root = container('<ul class="contains-task-list"><li class="task-list-item"><input type="checkbox" checked> a</li><li class="task-list-item"><input type="checkbox"> b</li></ul>');
    markCheckedTasks(root);
    expect(Array.from(root.querySelectorAll('li'), (li) => li.classList.contains('task-checked'))).toEqual([true, false]);
  });
});
