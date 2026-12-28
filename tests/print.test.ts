/**
 * @vitest-environment jsdom
 */
import { describe, expect, it } from 'vitest';
import { escapeCssString } from '../lib/cssText';
import { getPageGeometry } from '../lib/print/geometry';
import { buildFontFaceRules, DEFAULT_STYLE_SETTINGS, resolveFontFamily, stylesToCSSVars } from '../lib/styleSettings';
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
  it.each([
    ['portrait', false, 20, 210, 297, 170, 257],
    ['portrait', true, 18, 210, 297, 174, 261],
    ['landscape', false, 20, 297, 210, 257, 170],
    ['landscape', true, 18, 297, 210, 261, 174],
  ] as const)('%s, header or footer: %s', (orientation, hasHeader, marginMm, pageWidthMm, pageHeightMm, contentWidthMm, contentHeightMm) => {
    expect(getPageGeometry(orientation, hasHeader)).toEqual({ marginMm, pageWidthMm, pageHeightMm, contentWidthMm, contentHeightMm });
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
