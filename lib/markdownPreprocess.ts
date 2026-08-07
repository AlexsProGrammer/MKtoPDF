/**
 * Pre-processes raw markdown to handle ==highlight== and worksheet syntax.
 * Converts ==text== to <mark>text</mark> before parsing.
 * Converts :::space[N]:::, :::lines[N]:::, :::grid[N]::: to HTML divs.
 * Consecutive same-type worksheet lines (no blank line between) are merged.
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
  let inFence = false;
  let fenceChar: '`' | '~' | null = null;
  let fenceLen = 0;

  const output: string[] = [];
  let pendingWs: { type: WsType; n: number } | null = null;

  const flushPending = () => {
    if (!pendingWs) return;
    output.push(buildWorksheetHtml(pendingWs.type, pendingWs.n));
    pendingWs = null;
  };

  for (const line of lines) {
    // Fenced code blocks: ``` or ~~~ (up to 3 leading spaces)
    const fenceMatch = line.match(/^\s{0,3}(`{3,}|~{3,})/);
    if (fenceMatch) {
      const marker = fenceMatch[1];
      const markerChar = marker[0] as '`' | '~';

      if (!inFence) {
        inFence = true;
        fenceChar = markerChar;
        fenceLen = marker.length;
      } else if (markerChar === fenceChar && marker.length >= fenceLen) {
        inFence = false;
        fenceChar = null;
        fenceLen = 0;
      }

      flushPending();
      output.push(line);
      continue;
    }

    // Keep everything inside fenced blocks unchanged.
    if (inFence) {
      output.push(line);
      continue;
    }

    // Indented code blocks (4 spaces or a tab).
    if (/^(?:\t| {4})/.test(line)) {
      flushPending();
      output.push(line);
      continue;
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
      continue;
    }

    // Blank line: flush pending (creates separation), then pass through
    if (line.trim() === '') {
      flushPending();
      output.push(line);
      continue;
    }

    // Regular line: flush any pending worksheet element, then process highlights
    flushPending();
    output.push(replaceHighlightsOutsideInlineCode(line));
  }

  flushPending();

  return output.join('\n');
}

/**
 * Extracts inline HTML tags from markdown and replaces them with simple text markers.
 * This allows markdown syntax (like **bold**) inside HTML tags to be properly processed.
 * 
 * Strategy:
 * - For table rows: split on unescaped `|` into cells, then extract tags per-cell
 *   This prevents tag pairs from crossing cell boundaries and corrupting cells
 * - For paired tags: use stack-based pairing to handle nesting and malformed HTML robustly
 * - For self-closing tags: replace with inline marker
 * - Use zero-padded counter (6 digits) to prevent marker prefix collisions
 * - Preserves code blocks — HTML inside ``` or indented code is not extracted
 * 
 * @param markdown Raw markdown string
 * @returns Object with cleaned markdown (with tag boundaries marked) and map of restorations
 */
export function extractAndProtectHtml(
  markdown: string
): { markdown: string; htmlMap: Map<string, string> } {
  const htmlMap = new Map<string, string>();
  let counter = 0;
  const lines = markdown.split('\n');
  let inFence = false;
  let fenceChar: '`' | '~' | null = null;
  let fenceLen = 0;

  const allowedTags = ['font', 'br', 'span', 'div', 'b', 'i', 'u', 'sub', 'sup', 'mark', 's', 'strong', 'em'];

  const shouldSkipLine = (line: string): boolean => {
    const fenceMatch = line.match(/^\s{0,3}(`{3,}|~{3,})/);
    if (fenceMatch) {
      const marker = fenceMatch[1];
      const markerChar = marker[0] as '`' | '~';

      if (!inFence) {
        inFence = true;
        fenceChar = markerChar;
        fenceLen = marker.length;
        return true;
      } else if (markerChar === fenceChar && marker.length >= fenceLen) {
        inFence = false;
        fenceChar = null;
        fenceLen = 0;
        return true;
      }
    }
    return inFence || /^(?:\t| {4})/.test(line);
  };

  // Stack-based tag pairing: maintains tag nesting correctly and doesn't get fooled by
  // malformed/unmatched tags. Returns array of {openMarker, closeMarker, full, content, opening, closing}
  const pairedTagsViaStack = (text: string): Array<{
    openMarker: string; closeMarker: string; full: string; start: number; end: number;
    opening: string; content: string; closing: string;
  }> => {
    const results: Array<any> = [];
    const stack: Array<{ tagName: string; pos: number }> = [];
    const tagOpenPattern = new RegExp(`<(${allowedTags.join('|')})(?:\\s[^>]*)?>`, 'g');
    const tagClosePattern = new RegExp(`</(${allowedTags.join('|')})>`, 'g');

    let pos = 0;
    let openMatch;
    let closeMatch;

    // Scan the text for all opening and closing tags in order
    const events: Array<{ type: 'open' | 'close'; tagName: string; pos: number; full: string }> = [];

    tagOpenPattern.lastIndex = 0;
    while ((openMatch = tagOpenPattern.exec(text))) {
      events.push({ type: 'open', tagName: openMatch[1], pos: openMatch.index, full: openMatch[0] });
    }

    tagClosePattern.lastIndex = 0;
    while ((closeMatch = tagClosePattern.exec(text))) {
      events.push({ type: 'close', tagName: closeMatch[1], pos: closeMatch.index, full: closeMatch[0] });
    }

    // Sort by position to process in order
    events.sort((a, b) => a.pos - b.pos);

    // Process events and build matched pairs
    for (const evt of events) {
      if (evt.type === 'open') {
        stack.push({ tagName: evt.tagName, pos: evt.pos });
      } else if (evt.type === 'close') {
        // Find matching opening tag on the stack (nearest matching tagName)
        const idx = stack.findIndex(s => s.tagName === evt.tagName);
        if (idx >= 0) {
          const open = stack[idx];
          const openTag = text.slice(open.pos, text.indexOf('>', open.pos) + 1);
          const closeTag = evt.full;
          const contentStart = text.indexOf('>', open.pos) + 1;
          const contentEnd = evt.pos;
          const content = text.slice(contentStart, contentEnd);
          const full = text.slice(open.pos, contentEnd + closeTag.length);

          const padId = String(counter).padStart(6, '0');
          results.push({
            openMarker: `HTMLOPEN${padId}`,
            closeMarker: `HTMLCLOSE${padId}`,
            full,
            start: open.pos,
            end: contentEnd + closeTag.length,
            opening: openTag,
            content,
            closing: closeTag,
          });
          counter++;

          // Remove this opening tag from the stack (can't pair again)
          stack.splice(idx, 1);
        }
        // If no matching opening tag, treat the close tag as an orphan (will be left as-is)
      }
    }

    return results;
  };

  const processCellOrSegment = (text: string): string => {
    let result = text;

    // Extract self-closing tags first
    const selfClosingPattern = /(<br\s*\/?>)/gi;
    let offset = 0;
    const selfClosing: Array<{ full: string; pos: number }> = [];

    let match;
    selfClosingPattern.lastIndex = 0;
    while ((match = selfClosingPattern.exec(text))) {
      selfClosing.push({ full: match[0], pos: match.index });
    }

    // Replace self-closing tags in reverse order to maintain positions
    for (let i = selfClosing.length - 1; i >= 0; i--) {
      const m = selfClosing[i];
      const padId = String(counter).padStart(6, '0');
      const marker = `HTMLTAG${padId}`;
      htmlMap.set(marker, m.full);
      result = result.slice(0, m.pos) + marker + result.slice(m.pos + m.full.length);
      counter++;
    }

    // Extract paired tags using stack-based matching
    const paired = pairedTagsViaStack(result);

    // Replace paired tags in reverse order of position
    paired.sort((a, b) => b.start - a.start);
    for (const p of paired) {
      htmlMap.set(p.openMarker, p.opening);
      htmlMap.set(p.closeMarker, p.closing);

      const replacement = `${p.openMarker}${p.content}${p.closeMarker}`;
      result = result.slice(0, p.start) + replacement + result.slice(p.end);
    }

    return result;
  };

  const processLine = (line: string): string => {
    if (shouldSkipLine(line)) {
      return line;
    }

    // Check if this is a table row (contains pipe characters not in code)
    if (line.includes('|')) {
      // Split on unescaped pipes into cells
      const cells: string[] = [];
      let current = '';
      let i = 0;
      while (i < line.length) {
        if (line[i] === '\\' && i + 1 < line.length && line[i + 1] === '|') {
          // Escaped pipe: treat as literal
          current += '\\|';
          i += 2;
        } else if (line[i] === '|') {
          // Unescaped pipe: cell boundary
          cells.push(current);
          current = '';
          i++;
        } else {
          current += line[i];
          i++;
        }
      }
      cells.push(current);

      // Process each cell independently
      const processedCells = cells.map(cell => processCellOrSegment(cell));
      return processedCells.join('|');
    } else {
      // Non-table line: process as a single segment
      return processCellOrSegment(line);
    }
  };

  const result: string[] = [];
  for (const line of lines) {
    result.push(processLine(line));
  }

  return { markdown: result.join('\n'), htmlMap };
}


function buildWorksheetHtml(type: WsType, n: number): string {
  const shared = 'width:100%; box-sizing:border-box; display:block; break-inside:avoid; page-break-inside:avoid;';

  if (type === 'space') {
    return (
      `<div class="md-ws-space" style="${shared} ` +
      `height:calc(${n} * var(--ws-line-height, 7mm)); ` +
      `border-width:1px; ` +
      `border-color:var(--ws-border-color, #bbbbbb); ` +
      `border-style:var(--ws-space-border-style, dashed);"></div>`
    );
  }

  if (type === 'lines') {
    // Use N stacked border-bottom divs instead of background-image gradients.
    // Borders always print reliably; background gradients can be dropped by the
    // browser's print renderer due to mm/px DPI scaling and "print backgrounds"
    // settings. Each row gets border-bottom except the last (avoids double border
    // with the outer container).
    const lineStyle = `height:var(--ws-line-height, 7mm); box-sizing:border-box; border-bottom:1px solid var(--ws-line-color, #aaaaaa);`;
    const lastStyle = `height:var(--ws-line-height, 7mm); box-sizing:border-box;`;
    const rows = Array.from({ length: n }, (_, i) =>
      `<div style="${i === n - 1 ? lastStyle : lineStyle}"></div>`
    ).join('');
    return (
      `<div class="md-ws-lines" style="${shared} ` +
      `border:1px solid var(--ws-border-color, #bbbbbb); ` +
      `background-color:#ffffff;">${rows}</div>`
    );
  }

  // grid (Karo-Muster): 100% border-based rendering — no background-image at all.
  // Chromium's PDF/print renderer fails to correctly tile background gradients
  // regardless of the technique (background-size, repeating-linear-gradient, px values).
  // Borders are part of the box model and always render correctly in every context.
  //
  // Structure: each row is a flex container.
  //   border-bottom on rows → horizontal lines (last row skipped, avoids double border)
  //   border-right on cols  → vertical lines
  //   overflow:hidden       → clips the 100 pre-generated columns to the visible width
  //
  // 100 cols × var(--ws-grid-size, 5mm) ≥ 500mm; covers any standard paper size.
  const COL = `<div style="width:var(--ws-grid-size, 5mm); flex-shrink:0; height:100%; border-right:1px solid var(--ws-grid-color, #cccccc);"></div>`;
  const COLS = COL.repeat(100);
  const rowBase = `display:flex; overflow:hidden; box-sizing:border-box; height:var(--ws-grid-size, 5mm);`;
  const gridRows = Array.from({ length: n }, (_, i) =>
    `<div class="md-ws-grid-row" style="${rowBase}${i === n - 1 ? '' : ' border-bottom:1px solid var(--ws-grid-color, #cccccc);'}">${COLS}</div>`
  ).join('');
  return (
    `<div class="md-ws-grid" style="${shared} ` +
    `border:1px solid var(--ws-border-color, #bbbbbb); ` +
    `background-color:#ffffff;">${gridRows}</div>`
  );
}


function replaceHighlightsOutsideInlineCode(line: string): string {
  const transformHighlights = (text: string) => text.replace(/==((?:[^=]|=[^=])+?)==/g, '<mark>$1</mark>');

  let result = '';
  let textSegment = '';
  let i = 0;

  while (i < line.length) {
    if (line[i] !== '`') {
      textSegment += line[i];
      i += 1;
      continue;
    }

    // Flush plain text and transform highlights there only.
    result += transformHighlights(textSegment);
    textSegment = '';

    const start = i;
    let ticks = 0;
    while (i < line.length && line[i] === '`') {
      ticks += 1;
      i += 1;
    }

    const fence = '`'.repeat(ticks);
    const closeIdx = line.indexOf(fence, i);

    if (closeIdx === -1) {
      // Unclosed backticks: keep as-is and stop processing this line.
      result += line.slice(start);
      return result;
    }

    result += line.slice(start, closeIdx + ticks);
    i = closeIdx + ticks;
  }

  result += transformHighlights(textSegment);
  return result;
}
