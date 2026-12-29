import { describe, expect, it } from 'vitest';
import { formatDate, formatPattern, formatTime } from '../lib/dates';
import { formatMarginContent } from '../lib/headerFooter';
import { loadStyleSettings } from '../lib/styleSettings';

const now = new Date(2026, 2, 5, 9, 7);

describe('formatDate', () => {
  it.each([
    ['iso', '2026-03-05'],
    ['dmy', '05.03.2026'],
    ['mdy', '03/05/2026'],
  ] as const)('%s', (format, expected) => {
    expect(formatDate(now, format, 'de-DE')).toBe(expected);
  });

  it('follows the language when automatic', () => {
    expect(formatDate(now, 'auto', 'en-US')).toBe('Mar 5, 2026');
    expect(formatDate(now, 'auto', 'de-DE')).toBe('5. März 2026');
  });

  it('writes the month out when long', () => {
    expect(formatDate(now, 'long', 'en-GB')).toBe('5 March 2026');
  });

  it('uses the digits of the language, except in the fixed formats', () => {
    expect(formatDate(now, 'auto', 'ar-EG')).toContain('٢٠٢٦');
    expect(formatDate(now, 'iso', 'ar-EG')).toBe('2026-03-05');
  });
});

describe('formatPattern', () => {
  it.each([
    ['DD.MM.YYYY', '05.03.2026'],
    ['D/M/YY', '5/3/26'],
    ['D MMMM YYYY', '5 March 2026'],
    ['MMM YYYY', 'Mar 2026'],
    ['iso', '2026-03-05'],
    ['long', 'March 5, 2026'],
  ])('%s', (pattern, expected) => {
    expect(formatPattern(now, pattern, 'en-US')).toBe(expected);
  });

  it.each(['', 'nonsense', 'DD.QQ.YYYY', '---', 'DDD'])('rejects %j', (pattern) => {
    expect(formatPattern(now, pattern, 'en-US')).toBeNull();
  });
});

it('writes the time with 24 hours', () => {
  expect(formatTime(new Date(2026, 0, 1, 0, 5), 'en-US')).toBe('00:05');
});

describe('commands', () => {
  const options = { now, locale: 'en-US' };

  it('uses the chosen format', () => {
    expect(formatMarginContent('{date}', '', { ...options, dateFormat: 'dmy' })).toBe('"05.03.2026"');
  });

  it('accepts a format for a single place', () => {
    expect(formatMarginContent('{date:DD.MM.YYYY} {{ date : YYYY }}', '', options)).toBe('"05.03.2026 2026"');
  });

  it('leaves a format that is not understood as it was typed', () => {
    expect(formatMarginContent('{date:soon}', '', options)).toBe('"{date:soon}"');
  });

  it('reads one time for everything', () => {
    expect(formatMarginContent('{date:YYYY} {year} {time}', '', options)).toBe('"2026 2026 09:07"');
  });
});

it('keeps only known date formats', () => {
  expect(loadStyleSettings({ dateFormat: 'iso' }).dateFormat).toBe('iso');
  expect(loadStyleSettings({ dateFormat: 'DD' }).dateFormat).toBe('auto');
  expect(loadStyleSettings({}).dateFormat).toBe('auto');
});
