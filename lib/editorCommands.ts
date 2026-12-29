/**
 * The text changes behind the toolbar and the shortcuts. The functions only calculate a
 * change, so they need no editor and are easy to test.
 */
import { markdownLanguage } from '@codemirror/lang-markdown';
import { EditorSelection, type ChangeSpec, type EditorState, type SelectionRange, type TransactionSpec } from '@codemirror/state';

export type BlockKind = 'paragraph' | 'h1' | 'h2' | 'h3' | 'h4' | 'bullet' | 'numbered' | 'task' | 'quote';
export type InlineFormat = 'bold' | 'italic' | 'strike' | 'code' | 'underline' | 'sup' | 'sub';
export type Alignment = 'left' | 'center' | 'right' | 'justify';

export interface ActiveFormats {
  block: BlockKind;
  inline: InlineFormat[];
  align: Alignment | null;
}

const finish = (spec: TransactionSpec): TransactionSpec => ({ ...spec, scrollIntoView: true, userEvent: 'input.format' });

/* ---------------------------------------------------------------- block formats */

const PREFIX: Record<BlockKind, (n: number) => string> = {
  paragraph: () => '', h1: () => '# ', h2: () => '## ', h3: () => '### ', h4: () => '#### ',
  bullet: () => '- ', numbered: (n) => `${n}. `, task: () => '- [ ] ', quote: () => '> ',
};
const ANY_PREFIX = /^(?:#{1,6}\s+|[-*+]\s+\[[ xX]\]\s+|[-*+]\s+|\d+[.)]\s+|>\s?)/;
const KIND_TEST: Record<Exclude<BlockKind, 'paragraph'>, RegExp> = {
  h1: /^#\s/, h2: /^##\s/, h3: /^###\s/, h4: /^####\s/,
  bullet: /^[-*+]\s+(?!\[[ xX]\]\s)/, numbered: /^\d+[.)]\s/, task: /^[-*+]\s+\[[ xX]\]\s/, quote: /^>/,
};

/** The first and last line of a selection. A line only touched at its start does not count. */
function selectedLines(state: EditorState, { from, to }: { from: number; to: number }) {
  const first = state.doc.lineAt(from).number;
  let last = state.doc.lineAt(to).number;
  if (last > first && state.doc.line(last).from === to) last -= 1;
  return Array.from({ length: last - first + 1 }, (_, i) => state.doc.line(first + i));
}

/** Applies a block format to every selected line. Applying the same format again removes it. */
export function setBlock(state: EditorState, kind: BlockKind): TransactionSpec {
  const lines = selectedLines(state, state.selection.main);
  const targets = lines.length === 1 ? lines : lines.filter((line) => line.text.trim());
  const body = (text: string) => text.trimStart();
  const remove = kind !== 'paragraph' && targets.every((line) => KIND_TEST[kind].test(body(line.text)));

  const changes = targets.map((line, i) => {
    const start = line.from + line.text.length - body(line.text).length;
    const old = body(line.text).match(ANY_PREFIX)?.[0] ?? '';
    return { from: start, to: start + old.length, insert: remove ? '' : PREFIX[kind](i + 1) };
  });
  const set = state.changes(changes);
  return finish({ changes: set, selection: state.selection.map(set, 1) });
}

/* ---------------------------------------------------------------- inline formats */

type Kind = InlineFormat | 'span' | 'link';

/** One formatted stretch of a line: its markers are the first `open` and last `close` characters. */
interface Format {
  kind: Kind;
  from: number;
  to: number;
  open: number;
  close: number;
}

const MARKERS: Record<InlineFormat, [string, string]> = {
  bold: ['**', '**'], italic: ['*', '*'], strike: ['~~', '~~'], code: ['`', '`'],
  underline: ['<u>', '</u>'], sup: ['<sup>', '</sup>'], sub: ['<sub>', '</sub>'],
};
const NODE_KINDS: Record<string, Kind> = {
  StrongEmphasis: 'bold', Emphasis: 'italic', Strikethrough: 'strike', InlineCode: 'code',
};
const TAG_KINDS: Record<string, Kind> = { u: 'underline', sup: 'sup', sub: 'sub', span: 'span' };
const TAG = /<(\/?)(u|sup|sub|span)\b(?:"[^"]*"|'[^']*'|[^'"<>])*>/gi;

/** Every formatted stretch of one line, with document positions. */
function lineFormats(state: EditorState, pos: number): Format[] {
  const line = state.doc.lineAt(pos);
  // Without the indentation, a nested list item is not read as a code block.
  const indent = line.text.length - line.text.trimStart().length;
  const text = line.text.slice(indent);
  const start = line.from + indent;
  const formats: Format[] = [];

  markdownLanguage.parser.parse(text).iterate({
    enter: ({ name, from, to, node }) => {
      const kind = NODE_KINDS[name];
      if (kind) {
        formats.push({
          kind, from: start + from, to: start + to,
          open: node.firstChild!.to - from, close: to - node.lastChild!.from,
        });
      } else if (name === 'Link') {
        const label = node.getChildren('LinkMark');
        if (label.length >= 2) {
          formats.push({ kind: 'link', from: start + from, to: start + to, open: label[0].to - from, close: to - label[1].from });
        }
      }
    },
  });

  const code = formats.filter((f) => f.kind === 'code');
  const open: { name: string; from: number; length: number }[] = [];
  for (const match of text.matchAll(TAG)) {
    const from = start + match.index!;
    if (code.some((c) => from >= c.from && from < c.to)) continue;
    const name = match[2].toLowerCase();
    if (!match[1]) {
      open.push({ name, from, length: match[0].length });
      continue;
    }
    let i = open.length - 1;
    while (i >= 0 && open[i].name !== name) i--;
    if (i < 0) continue;
    formats.push({ kind: TAG_KINDS[name], from: open[i].from, to: from + match[0].length, open: open[i].length, close: match[0].length });
    open.length = i;
  }
  return formats;
}

/** The innermost stretch of this kind that contains the selection. A cursor must be inside it. */
function enclosing(formats: Format[], kind: Kind, from: number, to: number): Format | undefined {
  return formats
    .filter((f) => f.kind === kind && (from === to ? f.from < from && to < f.to : f.from <= from && to <= f.to))
    .sort((a, b) => a.to - a.from - (b.to - b.from))[0];
}

// Markers at the start of a line that formatting must stay behind.
const LINE_PREFIX = /^\s*(?:(?:>\s?|#{1,6}\s+|[-*+]\s+(?:\[[ xX]\]\s+)?|\d+[.)]\s+)\s*)*/;
// Lines without text to format: code fences, table rules, rulers and lone HTML tags.
const NO_TEXT = /^\s*(?:(?:```|~~~).*|[\s|:-]*|<\/?[a-z][^<>]*>\s*)$/i;

/**
 * The parts of a selection that can each be formatted: inline formats do not work
 * across lines, list markers or table cells. A selection without any text has no parts.
 */
function segments(state: EditorState, range: SelectionRange): { from: number; to: number }[] {
  if (range.empty) return [{ from: range.from, to: range.to }];
  const result: { from: number; to: number }[] = [];
  for (const line of selectedLines(state, range)) {
    if (NO_TEXT.test(line.text)) continue;
    const prefix = line.text.match(LINE_PREFIX)![0].length;
    const isRow = line.text.trimStart().startsWith('|');
    const cells: [number, number][] = [];
    let start = prefix;
    for (let i = prefix; i <= line.text.length; i++) {
      if (i === line.text.length || (isRow && line.text[i] === '|' && line.text[i - 1] !== '\\')) {
        cells.push([start, i]);
        start = i + 1;
      }
    }
    for (const [a, b] of cells) {
      let from = Math.max(range.from, line.from + a);
      let to = Math.min(range.to, line.from + b);
      // Markers next to a space are not read as formatting.
      while (from < to && /\s/.test(state.sliceDoc(from, from + 1))) from++;
      while (to > from && /\s/.test(state.sliceDoc(to - 1, to))) to--;
      if (from < to) result.push({ from, to });
    }
  }
  return result;
}

/**
 * Widens a part so that new markers cannot cross existing ones. Stretches of `same` kind
 * that overlap or touch it are included, to be merged with it.
 */
function expand(formats: Format[], part: { from: number; to: number }, same: Kind) {
  let { from, to } = part;
  for (let changed = true; changed;) {
    changed = false;
    for (const f of formats) {
      // Code keeps what is inside it as text, and styles are nested.
      const merge = f.kind === same && same !== 'span' && same !== 'code' && f.from <= to && f.to >= from;
      const contentFrom = f.from + f.open;
      const contentTo = f.to - f.close;
      // Inside a code span nothing is formatted.
      const inCode = f.kind === 'code' && same !== 'code' && from < f.to && to > f.from;
      const overlaps = from < f.to && to > f.from;
      const wholeContent = from >= contentFrom && to <= contentTo;
      const surrounds = from <= f.from && to >= f.to;
      if (merge || inCode || (overlaps && !wholeContent && !surrounds)) {
        if (f.from < from) { from = f.from; changed = true; }
        if (f.to > to) { to = f.to; changed = true; }
      }
    }
  }
  return { from, to };
}

/** The text of a part without the markers of one kind. */
function without(state: EditorState, formats: Format[], kind: Kind, from: number, to: number): string {
  const cuts = formats
    .filter((f) => f.kind === kind && f.from >= from && f.to <= to)
    .flatMap((f) => [[f.from, f.from + f.open], [f.to - f.close, f.to]])
    .sort((a, b) => a[0] - b[0]);
  let text = '';
  let cursor = from;
  for (const [a, b] of cuts) {
    text += state.sliceDoc(cursor, Math.max(cursor, a));
    cursor = Math.max(cursor, b);
  }
  return text + state.sliceDoc(cursor, to);
}

function markersFor(format: InlineFormat, text: string): [string, string] {
  if (format !== 'code' || !text.includes('`')) return MARKERS[format];
  const longest = Math.max(...text.match(/`+/g)!.map((run) => run.length));
  const fence = '`'.repeat(longest + 1);
  const pad = text.startsWith('`') || text.endsWith('`') ? ' ' : '';
  return [fence + pad, pad + fence];
}

/** The changes that remove the markers of one stretch. */
function unwrap(state: EditorState, f: Format): ChangeSpec[] {
  let open = f.open;
  let close = f.close;
  // The spaces that keep backticks inside code apart from the fence go with it.
  const inner = state.sliceDoc(f.from + open, f.to - close);
  if (f.kind === 'code' && inner.includes('`') && inner.startsWith(' ') && inner.endsWith(' ')) {
    open += 1;
    close += 1;
  }
  return [{ from: f.from, to: f.from + open }, { from: f.to - close, to: f.to }];
}

/** Changes one selection range, given the new positions of its ends. */
function rangeResult(
  state: EditorState, changes: ChangeSpec[], select: (map: (pos: number, assoc: number) => number) => SelectionRange,
) {
  const set = state.changes(changes);
  return { changes: set, range: select((pos, assoc) => set.mapPos(pos, assoc)) };
}

/**
 * Adds an inline format to the selection, or removes it when the whole selection already has it.
 * A selection over several lines is formatted line by line.
 */
export function toggleInline(state: EditorState, format: InlineFormat): TransactionSpec {
  const spec = state.changeByRange((range) => {
    const parts = segments(state, range).map((part) => {
      const formats = lineFormats(state, part.from);
      return { ...part, formats, found: enclosing(formats, format, part.from, part.to) };
    });

    if (parts.every((part) => part.found)) {
      const found = new Map(parts.map((part) => [part.found!.from, part.found!]));
      const changes = Array.from(found.values()).flatMap((f) => unwrap(state, f));
      return rangeResult(state, changes, (map) => {
        const from = map(range.from, 1);
        return EditorSelection.range(from, range.empty ? from : Math.max(from, map(range.to, -1)));
      });
    }

    const changes: ChangeSpec[] = [];
    let selection: [number, number] | null = null;
    let offset = 0;
    let done = 0;
    for (const part of parts) {
      if (part.found) continue;
      const { from, to } = expand(part.formats, part, format);
      if (from < done) continue;
      done = to;
      const inner = (format === 'code' ? state.sliceDoc(from, to) : without(state, part.formats, format, from, to)) || 'text';
      const [open, close] = markersFor(format, inner);
      changes.push({ from, to, insert: open + inner + close });
      const start = from + offset + open.length;
      selection = [selection?.[0] ?? start, start + inner.length];
      offset += open.length + inner.length + close.length - (to - from);
    }
    const [anchor, head] = selection ?? [range.from, range.to];
    return rangeResult(state, changes, () => EditorSelection.range(anchor, head));
  });
  return finish(spec);
}

/* ---------------------------------------------------------------- color, size and font */

// A declaration ends at a `;` that is not inside quotes.
const DECLARATION = /(?:"[^"]*"|'[^']*'|[^;"'])+/g;

function editStyle(style: string, changes: Record<string, string>): string {
  const result = new Map<string, string>();
  for (const declaration of style.match(DECLARATION) ?? []) {
    const colon = declaration.indexOf(':');
    if (colon > 0) result.set(declaration.slice(0, colon).trim().toLowerCase(), declaration.slice(colon + 1).trim());
  }
  for (const [property, value] of Object.entries(changes)) {
    if (value) result.set(property, value);
    else result.delete(property);
  }
  return Array.from(result, ([property, value]) => `${property}:${value}`).join(';');
}

/**
 * Sets CSS properties on the selection; an empty value removes one. A selection that is
 * exactly one `<span style>` changes that span instead of getting another one.
 */
export function setStyle(state: EditorState, style: Record<string, string>): TransactionSpec {
  const removing = Object.values(style).every((value) => !value);
  const spec = state.changeByRange((range) => {
    const changes: ChangeSpec[] = [];
    let selection: [number, number] | null = null;
    let offset = 0;
    let done = 0;
    for (const part of segments(state, range)) {
      const formats = lineFormats(state, part.from);
      const span = formats.find((f) => f.kind === 'span' && (
        (f.from === part.from && f.to === part.to) || (f.from + f.open === part.from && f.to - f.close === part.to)
      )) ?? (removing ? enclosing(formats, 'span', part.from, part.to) : undefined);

      const { from, to } = span ?? expand(formats, part, 'span');
      let inner: string;
      let next: string;
      if (span) {
        const tag = state.sliceDoc(span.from, span.from + span.open);
        const old = tag.match(/\sstyle="([^"]*)"/i)?.[1] ?? '';
        next = editStyle(old, style);
        inner = state.sliceDoc(span.from + span.open, span.to - span.close);
      } else {
        if (removing) continue;
        next = editStyle('', style);
        inner = state.sliceDoc(from, to) || 'text';
      }
      if (from < done) continue;
      done = to;
      const open = next ? `<span style="${next}">` : '';
      const insert = next ? `${open}${inner}</span>` : inner;
      changes.push({ from, to, insert });
      const start = from + offset + open.length;
      selection = [selection?.[0] ?? start, start + inner.length];
      offset += insert.length - (to - from);
    }
    if (!selection) return { range };
    const [anchor, head] = selection;
    return rangeResult(state, changes, () => EditorSelection.range(anchor, head));
  });
  return finish(spec);
}

/* ---------------------------------------------------------------- blocks of their own */

/** The top-level Markdown blocks, such as a paragraph, list, table or code block. */
function topBlocks(state: EditorState) {
  const blocks: { name: string; from: number; to: number }[] = [];
  const cursor = markdownLanguage.parser.parse(state.doc.toString()).cursor();
  if (cursor.firstChild()) {
    do blocks.push({ name: cursor.name, from: cursor.from, to: cursor.to });
    while (cursor.nextSibling());
  }
  return blocks;
}

/** Replaces `from`–`to` with `block`, keeping one empty line before and after it. */
function placeBlock(state: EditorState, from: number, to: number, block: string, atEnd = '') {
  const before = state.sliceDoc(0, from).replace(/\s+$/, '');
  const rest = state.sliceDoc(to).replace(/^(?:[ \t]*\n)+/, '');
  const lead = before ? '\n\n' : '';
  const trail = rest.trim() ? '\n\n' : atEnd;
  return {
    change: { from: before.length, to: state.doc.length - rest.length, insert: lead + block + trail },
    start: before.length + lead.length,
  };
}

/**
 * Inserts a block, such as a table, after the current line. Nothing is deleted.
 * `select` is a part of the block to select; without it the cursor goes behind the block.
 */
export function insertBlock(state: EditorState, block: string, select?: string): TransactionSpec {
  const lines = selectedLines(state, state.selection.main);
  const line = lines[lines.length - 1];
  // Code, tables and HTML must not be split.
  const whole = topBlocks(state).find(
    (b) => b.from <= line.to && b.to >= line.from && ['FencedCode', 'Table', 'HTMLBlock'].includes(b.name),
  );
  const end = whole ? state.doc.lineAt(whole.to).to : line.to;
  const from = !whole && !line.text.trim() ? line.from : end;
  // At the very start of a document, `---` would open front matter.
  const text = block === '---' && !state.sliceDoc(0, from).trim() ? '***' : block;
  const { change, start } = placeBlock(state, from, end, text, '\n');
  const at = select ? text.indexOf(select) : -1;
  return finish({
    changes: change,
    selection: at >= 0
      ? { anchor: start + at, head: start + at + select!.length }
      : { anchor: start + text.length + 1 },
  });
}

/* ---------------------------------------------------------------- alignment */

const DIV = /<div\b[^>]*>|<\/div>/gi;
const ALIGN_OPEN = /^<div style="text-align:\s*(left|center|right|justify);?">$/i;

interface AlignedDiv {
  align: Alignment;
  from: number;
  openTo: number;
  closeFrom: number;
  to: number;
}

function alignedDivs(text: string): AlignedDiv[] {
  const found: AlignedDiv[] = [];
  const open: { tag: string; from: number }[] = [];
  for (const match of text.matchAll(DIV)) {
    if (match[0][1] !== '/') {
      open.push({ tag: match[0], from: match.index! });
      continue;
    }
    const start = open.pop();
    const align = start?.tag.match(ALIGN_OPEN)?.[1].toLowerCase() as Alignment | undefined;
    if (start && align) {
      found.push({ align, from: start.from, openTo: start.from + start.tag.length, closeFrom: match.index!, to: match.index! + match[0].length });
    }
  }
  return found;
}

/** The innermost aligned block around the selection, or the one that the selection consists of. */
function alignedDivAt(state: EditorState, from: number, to: number): AlignedDiv | undefined {
  const divs = alignedDivs(state.doc.toString());
  const around = divs.filter((d) => d.from <= from && to <= d.to).sort((a, b) => a.to - a.from - (b.to - b.from))[0];
  return around ?? divs.find(
    (d) => from <= d.from && d.to <= to && !state.sliceDoc(from, d.from).trim() && !state.sliceDoc(d.to, to).trim(),
  );
}

/** Aligns the selected blocks. The same alignment again removes it. */
export function setAlignment(state: EditorState, align: Alignment): TransactionSpec {
  const { from, to, head } = state.selection.main;
  const div = alignedDivAt(state, from, to);
  if (div) {
    if (div.align !== align) {
      const insert = `<div style="text-align:${align}">`;
      const set = state.changes({ from: div.from, to: div.openTo, insert });
      return finish({ changes: set, selection: state.selection.map(set, 1) });
    }
    const content = state.sliceDoc(div.openTo, div.closeFrom);
    const lead = content.length - content.replace(/^\s+/, '').length;
    const inner = content.trim();
    const cursor = Math.max(0, Math.min(inner.length, head - div.openTo - lead));
    return finish({ changes: { from: div.from, to: div.to, insert: inner }, selection: { anchor: div.from + cursor } });
  }

  const lines = selectedLines(state, state.selection.main);
  let start = lines[0].from;
  let end = lines[lines.length - 1].to;
  // A list, table or code block is aligned as a whole.
  for (const block of topBlocks(state)) {
    if (block.from <= end && block.to >= start) {
      start = Math.min(start, state.doc.lineAt(block.from).from);
      end = Math.max(end, state.doc.lineAt(block.to).to);
    }
  }
  const content = state.sliceDoc(start, end).trim() ? state.sliceDoc(start, end) : 'text';
  const open = `<div style="text-align:${align}">\n\n`;
  const placed = placeBlock(state, start, end, `${open}${content}\n\n</div>`);
  const contentStart = placed.start + open.length;
  return finish({
    changes: placed.change,
    selection: { anchor: contentStart, head: contentStart + content.length },
  });
}

/* ---------------------------------------------------------------- links, images, breaks */

const WEB_ADDRESS = /^(?:https?:\/\/|www\.|mailto:)\S+$/i;

/** Square brackets without a partner would end the link text too early. */
function linkLabel(text: string): string {
  let depth = 0;
  for (const char of text.replace(/\\./g, '')) {
    if (char === '[') depth++;
    else if (char === ']' && --depth < 0) break;
  }
  return depth === 0 ? text : text.replace(/(?<!\\)[[\]]/g, '\\$&');
}

/** Makes a link of the selection, or removes the link around it. */
export function toggleLink(state: EditorState): TransactionSpec {
  const { from, to, empty } = state.selection.main;
  const found = enclosing(lineFormats(state, from), 'link', from, to);
  if (found) {
    const label = state.sliceDoc(found.from + found.open, found.to - found.close);
    return finish({
      changes: { from: found.from, to: found.to, insert: label },
      selection: { anchor: found.from, head: found.from + label.length },
    });
  }

  const parts = segments(state, state.selection.main);
  if (!parts.length) return {};
  const text = state.sliceDoc(parts[0].from, parts[0].to);
  if (parts.length === 1 && WEB_ADDRESS.test(text)) {
    return finish({
      changes: { ...parts[0], insert: `[link](${text})` },
      selection: { anchor: parts[0].from + 1, head: parts[0].from + 5 },
    });
  }

  let address = 0;
  const changes = parts.map((part, i) => {
    const label = empty ? 'link' : linkLabel(state.sliceDoc(part.from, part.to)) || 'link';
    const insert = `[${label}](url)`;
    if (i === 0) address = part.from + label.length + 3;
    return { ...part, insert };
  });
  return finish({ changes, selection: { anchor: address, head: address + 3 } });
}

/** An image from a web address. A selected address is used; other text becomes the description. */
export function insertImageLink(state: EditorState): TransactionSpec {
  const { from, to } = state.selection.main;
  const text = state.sliceDoc(from, to).replace(/\s+/g, ' ').trim();
  const isAddress = WEB_ADDRESS.test(text);
  const alt = !isAddress && text ? linkLabel(text) : 'alt text';
  const url = isAddress ? text : 'image-url';
  const start = isAddress ? from + 2 : from + alt.length + 4;
  return finish({
    changes: { from, to, insert: `![${alt}](${url})` },
    selection: { anchor: start, head: start + (isAddress ? alt : url).length },
  });
}

/** A line break at the end of the selection, which stays. */
export function insertLineBreak(state: EditorState): TransactionSpec {
  const { to } = state.selection.main;
  return finish({ changes: { from: to, insert: '<br>' }, selection: { anchor: to + 4 } });
}

/* ---------------------------------------------------------------- what is on */

const INLINE_ORDER: InlineFormat[] = ['bold', 'italic', 'strike', 'code', 'underline', 'sup', 'sub'];
/** How far above the cursor an alignment is looked for. This runs on every cursor move. */
const ALIGN_SEARCH_LINES = 200;

/** The formats at the selection, shown on the toolbar buttons. */
export function activeFormats(state: EditorState): ActiveFormats {
  const { from, to } = state.selection.main;
  const line = state.doc.lineAt(from);
  const text = line.text.trimStart();
  const block = (['quote', 'task', 'bullet', 'numbered', 'h1', 'h2', 'h3', 'h4'] as const)
    .find((kind) => KIND_TEST[kind].test(text)) ?? 'paragraph';

  const formats = lineFormats(state, from);
  const inline = INLINE_ORDER.filter((kind) => enclosing(formats, kind, from, Math.min(to, line.to)));

  let align: Alignment | null = null;
  for (let n = line.number; n >= Math.max(1, line.number - ALIGN_SEARCH_LINES); n--) {
    const above = state.doc.line(n).text;
    const open = above.match(/<div style="text-align:\s*(left|center|right|justify);?">/i);
    if (n < line.number && /<\/div>/i.test(above)) break;
    if (open) {
      align = open[1].toLowerCase() as Alignment;
      break;
    }
  }
  return { block, inline, align };
}
