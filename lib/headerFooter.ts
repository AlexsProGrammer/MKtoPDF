import { escapeCssString } from './cssText';
import { DateFormat, formatDate, formatPattern, formatTime } from './dates';
import { pageSizeCss, type Orientation, type PageMargins } from './paper';
import { StyleSettings } from './styleSettings';

export const HEADER_FOOTER_COLOR = '#64748b';

interface PageRuleOptions {
  marginMm?: number | PageMargins;
  marginFontSizePt?: number;
  docName?: string;
}

/** What commands are filled in with. `now` is read once, so that all places match. */
export interface CommandOptions {
  now?: Date;
  dateFormat?: DateFormat;
  /** For tests. Without it the browser language is used. */
  locale?: string;
}

const SUPPORTED_COMMANDS = 'date|currentDate|page|pages|currentPage|totalPages|maxPages|time|year|doc_name|docName';

// Matches both {{ command }} and { command } syntax (whitespace-tolerant).
// A date may name its own format: {date:DD.MM.YYYY}.
const COMMAND = `(?:(?:date|currentDate)\\s*:[^{}]*|(?:${SUPPORTED_COMMANDS})\\s*)`;
const COMMAND_REGEX = new RegExp(`\\{\\{\\s*${COMMAND}\\}\\}|\\{\\s*${COMMAND}\\}`, 'gi');

type ContentToken =
  | { type: 'text'; value: string }
  | { type: 'page' }
  | { type: 'pages' };

function normalizeCommand(raw: string, docName: string | undefined, { now = new Date(), dateFormat, locale }: CommandOptions): ContentToken {
  const [name, ...format] = raw.replace(/^[{\s]+|[}\s]+$/g, '').split(':');
  const keyword = name.trim().toLowerCase();
  const text = (value: string): ContentToken => ({ type: 'text', value });

  if (keyword === 'page' || keyword === 'currentpage') return { type: 'page' };
  if (keyword === 'pages' || keyword === 'totalpages' || keyword === 'maxpages') return { type: 'pages' };
  if (keyword === 'time') return text(formatTime(now, locale));
  if (keyword === 'year') return text(String(now.getFullYear()));
  if (keyword === 'doc_name' || keyword === 'docname') return text(docName ?? '');
  // date / currentDate
  if (!format.length) return text(formatDate(now, dateFormat, locale));
  return text(formatPattern(now, format.join(':').trim(), locale) ?? raw);
}

function mergeTextTokens(tokens: ContentToken[]): ContentToken[] {
  return tokens.reduce<ContentToken[]>((merged, token) => {
    if (token.type !== 'text') {
      merged.push(token);
      return merged;
    }

    const previous = merged[merged.length - 1];
    if (previous?.type === 'text') {
      previous.value += token.value;
      return merged;
    }

    merged.push({ ...token });
    return merged;
  }, []);
}

export function formatMarginContent(input: string, docName?: string, options: CommandOptions = {}): string {
  if (!input.trim()) {
    return '""';
  }

  const tokens: ContentToken[] = [];
  let cursor = 0;

  for (const match of input.matchAll(COMMAND_REGEX)) {
    const [raw] = match;
    const start = match.index ?? 0;

    if (start > cursor) {
      tokens.push({ type: 'text', value: input.slice(cursor, start) });
    }

    tokens.push(normalizeCommand(raw, docName, options));
    cursor = start + raw.length;
  }

  if (cursor < input.length) {
    tokens.push({ type: 'text', value: input.slice(cursor) });
  }

  return mergeTextTokens(tokens)
    .map((token) => {
      if (token.type === 'page') return 'counter(page)';
      if (token.type === 'pages') return 'counter(pages)';
      return `"${escapeCssString(token.value)}"`;
    })
    .join(' ');
}

export function hasCustomHeaderFooter(settings: StyleSettings): boolean {
  return [
    settings.headerLeft,
    settings.headerCenter,
    settings.headerRight,
    settings.footerLeft,
    settings.footerCenter,
    settings.footerRight,
  ].some((value) => value.trim().length > 0);
}

export function buildPageRules(
  settings: StyleSettings,
  orientation: Orientation,
  options: PageRuleOptions = {}
): string {
  const margin = options.marginMm ?? 20;
  const marginCss = typeof margin === 'number'
    ? `${margin}mm`
    : `${margin.top}mm ${margin.right}mm ${margin.bottom}mm ${margin.left}mm`;
  const marginFontSizePt = options.marginFontSizePt ?? 9;
  const color = settings.headerFooterColor || HEADER_FOOTER_COLOR;
  const { docName } = options;
  const commands: CommandOptions = { now: new Date(), dateFormat: settings.dateFormat };

  const headerLeft   = formatMarginContent(settings.headerLeft, docName, commands);
  const headerCenter = formatMarginContent(settings.headerCenter, docName, commands);
  const headerRight  = formatMarginContent(settings.headerRight, docName, commands);
  const footerLeft   = formatMarginContent(settings.footerLeft, docName, commands);
  const footerCenter = formatMarginContent(settings.footerCenter, docName, commands);
  const footerRight  = formatMarginContent(settings.footerRight, docName, commands);

  return `
    @page {
      size: ${pageSizeCss(settings.pageSize, orientation)};
      margin: ${marginCss};

      @top-left { content: ${headerLeft}; font-family: var(--md-font-family); font-size: ${marginFontSizePt}pt; color: ${color}; }
      @top-center { content: ${headerCenter}; font-family: var(--md-font-family); font-size: ${marginFontSizePt}pt; color: ${color}; }
      @top-right { content: ${headerRight}; font-family: var(--md-font-family); font-size: ${marginFontSizePt}pt; color: ${color}; }

      @bottom-left { content: ${footerLeft}; font-family: var(--md-font-family); font-size: ${marginFontSizePt}pt; color: ${color}; }
      @bottom-center { content: ${footerCenter}; font-family: var(--md-font-family); font-size: ${marginFontSizePt}pt; color: ${color}; }
      @bottom-right { content: ${footerRight}; font-family: var(--md-font-family); font-size: ${marginFontSizePt}pt; color: ${color}; }
    }
  `;
}