/** Dates and times as they appear in headers and footers. */

export const DATE_FORMATS = ['auto', 'iso', 'dmy', 'mdy', 'long'] as const;
export type DateFormat = (typeof DATE_FORMATS)[number];

export const DATE_FORMAT_LABELS: Record<DateFormat, string> = {
  auto: 'Automatic (browser language)',
  iso: 'YYYY-MM-DD',
  dmy: 'DD.MM.YYYY',
  mdy: 'MM/DD/YYYY',
  long: 'Long',
};

const FIXED: Partial<Record<DateFormat, string>> = { iso: 'YYYY-MM-DD', dmy: 'DD.MM.YYYY', mdy: 'MM/DD/YYYY' };

/** `locale` is for tests. Without it the browser language is used. */
export function formatDate(date: Date, format: DateFormat = 'auto', locale?: string): string {
  const pattern = FIXED[format];
  if (pattern) return formatPattern(date, pattern, locale)!;
  const style: Intl.DateTimeFormatOptions = format === 'long'
    ? { dateStyle: 'long' }
    : { year: 'numeric', month: 'short', day: 'numeric' };
  return new Intl.DateTimeFormat(locale, style).format(date);
}

const pad = (n: number) => String(n).padStart(2, '0');

const TOKENS: Record<string, (date: Date, locale?: string) => string> = {
  YYYY: (d) => String(d.getFullYear()),
  YY: (d) => pad(d.getFullYear() % 100),
  MMMM: (d, locale) => new Intl.DateTimeFormat(locale, { month: 'long' }).format(d),
  MMM: (d, locale) => new Intl.DateTimeFormat(locale, { month: 'short' }).format(d),
  MM: (d) => pad(d.getMonth() + 1),
  M: (d) => String(d.getMonth() + 1),
  DD: (d) => pad(d.getDate()),
  D: (d) => String(d.getDate()),
};

/**
 * A format written into a command, such as `DD.MM.YYYY` or `long`. Null if it is not
 * understood, so that a typing mistake stays visible.
 */
export function formatPattern(date: Date, pattern: string, locale?: string): string | null {
  const name = pattern.toLowerCase();
  if ((DATE_FORMATS as readonly string[]).includes(name)) return formatDate(date, name as DateFormat, locale);

  let known = false;
  let unknown = false;
  // Runs of the same letter are one token. Everything that is not a letter stays as it is.
  const text = pattern.replace(/([A-Za-z])\1*/g, (run) => {
    if (!Object.hasOwn(TOKENS, run)) {
      unknown = true;
      return run;
    }
    known = true;
    return TOKENS[run](date, locale);
  });
  return known && !unknown ? text : null;
}

export const formatTime = (date: Date, locale?: string) =>
  new Intl.DateTimeFormat(locale, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(date);
