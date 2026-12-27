/**
 * Pre-processes raw markdown to handle ==highlight==, prices and worksheet syntax.
 * - ==text== becomes <mark>text</mark>.
 * - `$` that does not belong to math is escaped, so prices stay plain text.
 * - :::space[N]:::, :::lines[N]:::, :::grid[N]::: become empty placeholder divs,
 *   which renderWorksheets() fills on the main thread. Consecutive lines of the
 *   same type (no blank line between) are merged.
 *
 * This file is intentionally kept free of DOM dependencies (no mermaid, katex, DOMPurify)
 * so it can safely be imported in Web Worker environments.
 *
 * @param markdown Raw markdown string
 * @returns Preprocessed markdown
 */
type WsType = 'space' | 'lines' | 'grid';

export function preprocessMarkdown(markdown: string): string {
  const lines = markdown.split('\n');
  const isCodeLine = createCodeLineDetector();
  const isHtmlBlockLine = createHtmlBlockDetector();
  let inMath = false;

  const output: string[] = [];
  let pendingWs: { type: WsType; n: number } | null = null;

  const flushPending = () => {
    if (!pendingWs) return;
    // Blank lines keep the placeholder an HTML block of its own, apart from the text around it.
    output.push('', buildWorksheetHtml(pendingWs.type, pendingWs.n), '');
    pendingWs = null;
  };

  lines.forEach((line, index) => {
    // Code blocks stay unchanged.
    if (isCodeLine(line)) {
      flushPending();
      output.push(line);
      return;
    }

    // Display math ($$ on its own line) passes through unchanged.
    if (togglesMath(line) && (inMath || opensMath(lines, index))) {
      inMath = !inMath;
      flushPending();
      output.push(line);
      return;
    }
    if (inMath) {
      output.push(line);
      return;
    }

    // Worksheet elements: :::space[N]:::, :::lines[N]:::, :::grid[N]:::
    const wsMatch = line.match(/^:::(space|lines|grid)\[(\d+)\]:::$/);
    if (wsMatch) {
      const type = wsMatch[1] as WsType;
      const n = Math.max(1, Math.min(200, parseInt(wsMatch[2], 10)));

      if (pendingWs && pendingWs.type === type) {
        // Same type, no blank line between → merge
        pendingWs.n += n;
      } else {
        flushPending();
        pendingWs = { type, n };
      }
      return;
    }

    const inHtmlBlock = isHtmlBlockLine(line);

    // Blank line: flush pending (creates separation), then pass through
    if (line.trim() === '') {
      flushPending();
      output.push(line);
      return;
    }

    // Regular line: flush any pending worksheet element, then process highlights.
    // Markdown escapes are not read inside raw HTML blocks, so `$` stays as it is there.
    flushPending();
    output.push(transformInline(line, !inHtmlBlock));
  });

  flushPending();

  return output.join('\n');
}

const QUOTE_PREFIX = /^(?:\s{0,3}>[ \t]?)*/;
const LIST_MARKER = /^\s*(?:[-*+]|\d{1,9}[.)])(?:\s|$)/;

/**
 * Tells for each line, fed in order, whether it belongs to a fenced or indented code block.
 * Also sees code inside quotes and callouts. Indented list items are not code.
 */
function createCodeLineDetector(): (line: string) => boolean {
  let fence: { char: string; length: number; depth: number } | null = null;
  let inList = false;
  let afterBlank = true;

  return (line) => {
    const quotes = line.match(QUOTE_PREFIX)![0];
    const depth = quotes.split('>').length - 1;
    // A fence inside a quote ends with the quote.
    if (fence && depth < fence.depth) fence = null;
    // Inside a fence, further `>` characters are part of the code.
    const stripped = fence ? fence.depth : depth;
    const text = line.replace(new RegExp(`^(?:\\s{0,3}>[ \\t]?){0,${stripped}}`), '');

    const marker = text.match(inList ? /^\s*(`{3,}|~{3,})/ : /^\s{0,3}(`{3,}|~{3,})/)?.[1];
    if (marker && !fence) {
      fence = { char: marker[0], length: marker.length, depth };
      return true;
    }
    if (marker && fence && marker[0] === fence.char && marker.length >= fence.length) {
      fence = null;
      afterBlank = false;
      return true;
    }
    if (fence) return true;

    if (text.trim() === '') {
      afterBlank = true;
      return false;
    }

    if ((inList ? /^(?:\t\t| {8})/ : /^(?:\t| {4})/).test(text)) {
      afterBlank = false;
      return true;
    }

    if (LIST_MARKER.test(text)) inList = true;
    else if (/^#{1,6}\s/.test(text) || (afterBlank && /^\S/.test(text))) inList = false;

    afterBlank = false;
    return false;
  };
}

// Raw HTML blocks whose tags are not extracted, so Markdown is not read inside them.
const VERBATIM_BLOCK_START = /^\s{0,3}<(pre|script|style|textarea)(?=[\s/>]|$)/i;
const HTML_BLOCK_START =
  /^\s{0,3}<\/?(?:table|thead|tbody|tfoot|tr|td|th|caption|ul|ol|li|dl|dt|dd|p|h[1-6]|blockquote|details|summary|figure|figcaption|section|article|aside|header|footer|nav|main|center|address|form|fieldset)(?=[\s/>]|$)/i;

/** Tells for each line, fed in order, whether it is inside a raw HTML block. */
function createHtmlBlockDetector(): (line: string) => boolean {
  let end: RegExp | null = null;
  return (line) => {
    const text = line.replace(QUOTE_PREFIX, '');
    if (!end) {
      const tag = text.match(VERBATIM_BLOCK_START)?.[1];
      if (tag) end = new RegExp(`</${tag}>`, 'i');
      // A blank line ends the other blocks. A <div> that closes on its own line is extracted.
      else if (HTML_BLOCK_START.test(text) || (/^\s{0,3}<div(?=[\s>]|$)/i.test(text) && !/<\/div>/i.test(text))) end = /^\s*$/;
      else return false;
    }
    if (end.test(text)) end = null;
    return true;
  };
}

/** True if the line has an odd number of `$$`, not counting inline code and escapes. */
function togglesMath(line: string): boolean {
  const text = line.replace(/(?<!`)(`+)(?!`)[\s\S]*?(?<!`)\1(?!`)/g, '').replace(/\\./g, '');
  return (text.match(/\$\$/g) ?? []).length % 2 === 1;
}

/** `$$` at the start of a line opens a math block; elsewhere only if it is closed in the same paragraph. */
function opensMath(lines: string[], index: number): boolean {
  if (/^\s*(?:(?:[-*+]|\d{1,9}[.)])\s+)?\$\$/.test(lines[index].replace(QUOTE_PREFIX, ''))) return true;
  for (let i = index + 1; i < lines.length && lines[i].trim() !== ''; i++) {
    if (togglesMath(lines[i])) return true;
  }
  return false;
}

/**
 * Extracts inline HTML tags from markdown and replaces them with simple text markers.
 * This allows markdown syntax (like **bold**) inside HTML tags to be properly processed.
 *
 * - Every tag is replaced on its own, so nesting cannot shift positions
 * - Table rows are split on unescaped `|`, so tag pairs cannot cross cells
 * - Tags in code blocks, inline code and worksheet placeholders stay as they are
 *
 * @param markdown Raw markdown string
 * @returns Object with cleaned markdown (with tag boundaries marked) and map of restorations
 */
export function extractAndProtectHtml(
  markdown: string
): { markdown: string; htmlMap: Map<string, string> } {
  const htmlMap = new Map<string, string>();
  const isCodeLine = createCodeLineDetector();
  let counter = 0;
  const nextId = () => String(counter++).padStart(6, '0');
  const out = markdown.split('\n').map((line) =>
    isCodeLine(line) || WORKSHEET_PLACEHOLDER.test(line)
      ? line
      : splitTableCells(line).map((cell) => markTags(cell, htmlMap, nextId)).join('|')
  );
  return { markdown: out.join('\n'), htmlMap };
}

const TAG_REGEX =
  /<(\/?)(font|br|span|div|b|i|u|sub|sup|mark|s|strong|em)(?=[\s/>])(?:"[^"]*"|'[^']*'|[^'"<>])*>/gi;

/** Splits on `|` that is not escaped. A line without pipes stays one cell. */
function splitTableCells(line: string): string[] {
  const cells = [''];
  for (let i = 0; i < line.length; i++) {
    if (line[i] === '\\' && line[i + 1] === '|') { cells[cells.length - 1] += '\\|'; i++; }
    else if (line[i] === '|') cells.push('');
    else cells[cells.length - 1] += line[i];
  }
  return cells;
}

/** Start/end positions of `inline code`, which must stay untouched. */
function inlineCodeRanges(text: string): Array<[number, number]> {
  const ranges: Array<[number, number]> = [];
  for (const m of text.matchAll(/(?<!`)(`+)(?!`)[\s\S]*?(?<!`)\1(?!`)/g)) ranges.push([m.index!, m.index! + m[0].length]);
  return ranges;
}

// A bare link directly before a tag would take the tag's marker into its address.
const URL_BEFORE_TAG =
  /(?<![<("'=[])https?:\/\/[^\s<>"')\]]*[^\s<>"')\].,;:!?](?=<\/?(?:font|br|span|div|b|i|u|sub|sup|mark|s|strong|em)[\s/>])/g;

/** Writes such links as <link>, which has a clear end. */
function delimitUrls(text: string): string {
  const code = inlineCodeRanges(text);
  return text.replace(URL_BEFORE_TAG, (url, offset: number) =>
    code.some(([from, to]) => offset >= from && offset < to) ? url : `<${url}>`
  );
}

/** Replaces every tag on its own, left to right, so nesting cannot shift positions. */
function markTags(source: string, htmlMap: Map<string, string>, nextId: () => string): string {
  const text = delimitUrls(source);
  const code = inlineCodeRanges(text);
  const edits: Array<{ start: number; end: number; marker: string }> = [];
  const open: Array<{ name: string; start: number; full: string }> = [];
  const add = (kind: string, id: string, start: number, full: string) => {
    const marker = `HTML${kind}${id}`;
    htmlMap.set(marker, full);
    edits.push({ start, end: start + full.length, marker });
  };

  for (const m of text.matchAll(TAG_REGEX)) {
    const start = m.index!;
    const full = m[0];
    const name = m[2].toLowerCase();
    if (code.some(([from, to]) => start >= from && start < to)) continue;
    if (name === 'br') { add('TAG', nextId(), start, full); continue; }
    if (!m[1]) { open.push({ name, start, full }); continue; }
    // Nearest matching opening tag; unclosed tags in between stay as they are.
    let i = open.length - 1;
    while (i >= 0 && open[i].name !== name) i--;
    if (i < 0) continue;
    const id = nextId();
    add('OPEN', id, open[i].start, open[i].full);
    add('CLOSE', id, start, full);
    open.length = i;
  }

  edits.sort((x, y) => x.start - y.start);
  let result = '';
  let cursor = 0;
  for (const e of edits) { result += text.slice(cursor, e.start) + e.marker; cursor = e.end; }
  return result + text.slice(cursor);
}

/** Puts the original tags back into the rendered HTML in one pass. */
export function restoreHtml(html: string, htmlMap: Map<string, string>): string {
  // Exactly six digits: the text after a marker may start with a digit.
  return html.replace(/HTML(?:OPEN|CLOSE|TAG)\d{6}/g, (marker) => htmlMap.get(marker) ?? marker);
}

const WORKSHEET_PLACEHOLDER = /^<div class="md-ws-(?:space|lines|grid)" data-ws-rows="\d+"><\/div>$/;

function buildWorksheetHtml(type: WsType, n: number): string {
  return `<div class="md-ws-${type}" data-ws-rows="${n}"></div>`;
}

// Text that must never be changed: `code`, $$math$$, <tags ...>, URLs, and escaped characters.
const VERBATIM = /(?<!`)(`+)(?!`)[\s\S]*?(?<!`)\1(?!`)|\$\$[\s\S]*?\$\$|<\/?[a-z][^<>]*>|https?:\/\/[^\s)>]+|\\./gi;
// Pandoc rule: no space just inside the dollars, no digit after the closing one.
const INLINE_MATH = /\$(?![\s$])(?:\\.|[^$\\])*?(?<!\s)\$(?![\d$])/g;

/** Highlights ==text== and escapes `$` that is not math, leaving code, math, tags and URLs alone. */
function transformInline(line: string, escapeDollars: boolean): string {
  const keep: string[] = [];
  const hide = (s: string) => `\u0000${keep.push(s) - 1}\u0000`;
  /* eslint-disable no-control-regex -- NUL characters mark placeholders, so they cannot clash with real text */
  const text = line
    .replace(/\u0000/g, '')
    .replace(VERBATIM, (match: string, _ticks: string, offset: number, whole: string) => {
      // In "==see https://x.y==" the last "==" closes the highlight and is not part of the link.
      const closesHighlight = /^http/i.test(match) && match.endsWith('==') && whole.slice(0, offset).includes('==');
      return closesHighlight ? `${hide(match.slice(0, -2))}==` : hide(match);
    })
    .replace(INLINE_MATH, hide);

  return (escapeDollars ? text.replace(/\$/g, '\\$$') : text)
    .replace(/==((?:[^=]|=[^=])+?)==/g, '<mark>$1</mark>')
    .replace(/\u0000(\d+)\u0000/g, function restore(_m, i): string {
      return keep[Number(i)].replace(/\u0000(\d+)\u0000/g, restore);
    });
  /* eslint-enable no-control-regex */
}
