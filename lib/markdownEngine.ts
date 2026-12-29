import DOMPurify from 'dompurify';
import { cachedDiagram, rememberDiagram } from './diagramCache';
import { isLoadError, loadKatex, loadMermaid } from './lazyModules';
import { CALLOUT_TYPES, resolveCalloutType, StyleSettings, DEFAULT_STYLE_SETTINGS } from './styleSettings';
import { preprocessMarkdown as preprocessMarkdownCore } from './markdownPreprocess';
import { loadDocumentFonts } from './fontFaces';
import { blockElement, diagramLoadsRemote, hideReferrer, showBlockedImages, stripRemote } from './remoteContent';

// KaTeX-specific tags and attributes that DOMPurify must allow
const KATEX_TAGS = [
  'math', 'annotation', 'semantics',
  'mrow', 'mi', 'mo', 'mn', 'msup', 'msub', 'msubsup',
  'mfrac', 'munder', 'mover', 'munderover', 'msqrt', 'mroot',
  'mtable', 'mtr', 'mtd', 'mtext', 'mspace', 'mpadded',
  'menclose', 'mglyph', 'mmultiscripts', 'mprescripts', 'none',
  'span', // KaTeX uses many nested spans
  'mark', // Highlight syntax ==text==
  // Rich text HTML tags
  'u', 'sub', 'sup', 'font', 'br',
  'div', 'p',
  // Callout structure tags
  'section',
];
const ALLOWED_ATTR = [
  'encoding', 'xmlns', 'mathvariant', 'stretchy', 'fence', 'separator',
  'accent', 'lspace', 'rspace', 'depth', 'height', 'width',
  'columnalign', 'rowalign', 'columnspacing', 'rowspacing',
  'displaystyle', 'scriptlevel', 'minsize', 'maxsize', 'movablelimits',
  'columnlines', 'rowlines', 'frame', 'framespacing',
  'equalrows', 'equalcolumns', 'side',
  'style', 'class', 'id', 'aria-hidden',
  'data-callout', 'data-callout-type',
  'color', // for <font color>
  'size',  // for <font size>
  'face',  // for <font face>
];

// Keep DOMPurify's safe defaults while explicitly allowing mkimg: internal URLs.
const ALLOWED_URI_REGEXP = /^(?:(?:(?:f|ht)tps?|mailto|tel|callto|sms|cid|xmpp|matrix|mkimg):|[^a-z]|[a-z+.-]+(?:[^a-z+.-:]|$))/i;

/**
 * Pre-processes raw markdown to handle ==highlight== syntax.
 * Converts ==text== to <mark>text</mark> before parsing.
 * 
 * @param markdown Raw markdown string
 * @returns Preprocessed markdown
 */
export function preprocessMarkdown(markdown: string): string {
  return preprocessMarkdownCore(markdown);
}

// An instance of its own: Mermaid also uses DOMPurify, and its calls must not be changed.
let purifier: ReturnType<typeof DOMPurify> | undefined;
let blocking = false;

function getPurifier() {
  if (purifier) return purifier;
  purifier = DOMPurify(window);
  purifier.addHook('afterSanitizeAttributes', (node) => {
    if (!blocking) return hideReferrer(node);
    blockElement(node);
    // Checked when the diagram is drawn, on the exact text that is drawn.
    if (node.localName === 'code' && node.classList.contains('language-mermaid')) {
      node.setAttribute('data-block-remote', '');
    }
  });
  return purifier;
}

/**
 * Sanitizes raw HTML string using DOMPurify.
 * This MUST run in a browser environment (Main Thread) where DOM is available.
 *
 * Everything is sanitized, without exceptions: diagram and math sources are
 * escaped text, so syntax such as --> survives. Style elements are removed: they
 * can load files and would restyle the app itself.
 *
 * @param rawHtml Unsafe HTML string
 * @param blockRemote Set to load nothing from other servers
 * @returns Sanitized HTML string
 */
export function sanitizeHtml(rawHtml: string, blockRemote = false): string {
  if (typeof window === 'undefined') return rawHtml; // Safety for SSR/Node
  blocking = blockRemote;
  return getPurifier().sanitize(rawHtml, {
    ADD_TAGS: KATEX_TAGS, ADD_ATTR: ALLOWED_ATTR, ALLOWED_URI_REGEXP, FORBID_TAGS: ['style'],
  });
}

function hexToRgba(hex: string, alpha: number): string | null {
  const cleaned = hex.trim().replace('#', '');
  if (!/^[\da-fA-F]{3}$|^[\da-fA-F]{6}$/.test(cleaned)) return null;

  const full = cleaned.length === 3
    ? cleaned.split('').map((c) => `${c}${c}`).join('')
    : cleaned;

  const r = parseInt(full.slice(0, 2), 16);
  const g = parseInt(full.slice(2, 4), 16);
  const b = parseInt(full.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

/**
 * Renders KaTeX math expressions in a given DOM container.
 * Looks for elements with class `math-inline` and `math-display` produced by remark-math + remark-rehype.
 * 
 * Must run on the main thread where DOM is available.
 * KaTeX is only loaded if there is math.
 *
 * @param container The DOM element containing the HTML to process
 */
export async function renderMathInContainer(container: HTMLElement): Promise<void> {
  if (!container.querySelector('code.math-inline, code.math-display')) return;
  const katex = await loadKatex();
  try {
    // Explicitly handle remark-math output which puts math in <code> tags
    // remark-math + remark-rehype produces:
    //   Inline: <code class="language-math math-inline">...</code>
    //   Block:  <pre><code class="language-math math-display">...</code></pre>

    // Inline math
    const mathInline = container.querySelectorAll('code.math-inline');
    mathInline.forEach((el) => {
      const tex = el.textContent || '';
      const span = document.createElement('span');
      try {
        katex.render(tex, span, { throwOnError: false, displayMode: false });
        el.replaceWith(span);
      } catch (e) {
        console.warn('KaTeX inline render failed:', e);
      }
    });

    // Display math
    const mathDisplay = container.querySelectorAll('code.math-display');
    mathDisplay.forEach((el) => {
      const tex = el.textContent || '';
      const div = document.createElement('div');
      div.className = 'katex-display';
      const pre = el.parentElement;
      try {
        katex.render(tex, div, { throwOnError: false, displayMode: true });
        if (pre && pre.tagName === 'PRE') {
          pre.replaceWith(div);
        } else {
          el.replaceWith(div);
        }
      } catch (e) {
        console.warn('KaTeX display render failed:', e);
      }
    });

  } catch (error) {
    console.error('KaTeX rendering error:', error);
  }
}

/** Expands worksheet placeholders into rows. Rows stay separate blocks so they can break across pages. */
export function renderWorksheets(container: HTMLElement): void {
  container.querySelectorAll<HTMLElement>('.md-ws-lines, .md-ws-grid').forEach((el) => {
    const rows = Math.min(500, Math.max(1, Number(el.dataset.wsRows) || 1));
    const row = document.createElement('div');
    row.className = 'md-ws-row';
    if (el.classList.contains('md-ws-grid')) {
      const cells = Array.from({ length: 100 }, (_, i) => `M${i + 1} 0V1`).join('');
      row.innerHTML = `<svg viewBox="0 0 100 1" preserveAspectRatio="xMinYMin slice" aria-hidden="true"><path d="${cells}"/></svg>`;
    }
    el.replaceChildren(...Array.from({ length: rows }, () => row.cloneNode(true)));
  });
  container.querySelectorAll<HTMLElement>('.md-ws-space').forEach((el) => {
    el.style.setProperty('--ws-rows', String(Number(el.dataset.wsRows) || 1));
  });
}

/** Moves the paragraph's nodes into "first line" and "everything after the first line break". */
function splitAtFirstLineBreak(p: Element): { title: DocumentFragment; body: DocumentFragment } {
  const title = document.createDocumentFragment();
  const body = document.createDocumentFragment();
  let target = title;
  for (const node of Array.from(p.childNodes)) {
    if (target === title && node.nodeName === 'BR') { target = body; continue; }
    const at = target === title && node.nodeType === Node.TEXT_NODE ? node.textContent!.indexOf('\n') : -1;
    if (at < 0) { target.append(node); continue; }
    title.append(node.textContent!.slice(0, at));
    target = body;
    body.append(node.textContent!.slice(at + 1));
  }
  return { title, body };
}

/**
 * Transforms blockquote elements that use Obsidian callout syntax
 * (e.g. > [!note] Title) into styled callout HTML structures.
 * 
 * @param container The DOM element to process
 * @param settings Style settings for callout colors
 */
export function transformCallouts(container: HTMLElement, settings?: StyleSettings): void {
  const currentSettings = settings || DEFAULT_STYLE_SETTINGS;
  const blockquotes = container.querySelectorAll('blockquote');

  blockquotes.forEach((bq) => {
    // Get the first paragraph or text content
    const firstP = bq.querySelector('p:first-child');
    if (!firstP) return;

    // The marker is always at the start of the first text node.
    const markerNode = firstP.firstChild;
    const calloutMatch = markerNode?.nodeType === Node.TEXT_NODE
      ? markerNode.textContent!.match(/^\s*\[!([\w-]+)\][ \t]*/)
      : null;
    if (!markerNode || !calloutMatch) return;
    markerNode.textContent = markerNode.textContent!.slice(calloutMatch[0].length);
    const { title, body } = splitAtFirstLineBreak(firstP);

    const rawType = calloutMatch[1];
    const resolvedType = resolveCalloutType(rawType);
    const typeDef = CALLOUT_TYPES[resolvedType] || CALLOUT_TYPES.note;

    // Check for custom color override
    const color = currentSettings.calloutColors[resolvedType] || typeDef.color;

    // Build callout structure
    const callout = document.createElement('div');
    callout.className = 'callout';
    callout.setAttribute('data-callout', resolvedType);
    callout.style.setProperty('--callout-color', color);
    callout.style.borderColor = hexToRgba(color, 0.3) || color;
    callout.style.borderLeftColor = color;
    callout.style.backgroundColor = hexToRgba(color, 0.05) || '#f8fafc';

    // Title: the first line, or the type name capitalized
    const titleDiv = document.createElement('div');
    titleDiv.className = 'callout-title';
    titleDiv.style.color = color;
    titleDiv.style.backgroundColor = hexToRgba(color, 0.1) || '#eef2ff';
    titleDiv.style.borderBottomColor = hexToRgba(color, 0.15) || color;
    const icon = document.createElement('span');
    icon.className = 'callout-icon';
    icon.textContent = typeDef.icon;
    const titleSpan = document.createElement('span');
    titleSpan.className = 'callout-title-text';
    if (title.textContent?.trim()) titleSpan.append(title);
    else titleSpan.textContent = resolvedType.charAt(0).toUpperCase() + resolvedType.slice(1);
    titleDiv.append(icon, titleSpan);

    // Content — everything after the first [!type] line
    const contentDiv = document.createElement('div');
    contentDiv.className = 'callout-content';

    // Get all children of the blockquote
    const children = Array.from(bq.childNodes);
    children.forEach((child) => {
      if (child === firstP) {
        // Keep the lines that followed the title in the same paragraph
        if (body.textContent?.trim() || body.querySelector('img')) {
          const p = document.createElement('p');
          p.append(body);
          contentDiv.appendChild(p);
        }
      } else if (child.nodeType === 1) {
        // Only clone element nodes, skip whitespace-only text nodes
        contentDiv.appendChild(child.cloneNode(true));
      } else if (child.nodeType === 3 && child.textContent && child.textContent.trim()) {
        // Clone non-empty text nodes
        contentDiv.appendChild(child.cloneNode(true));
      }
    });

    callout.appendChild(titleDiv);
    if (contentDiv.childNodes.length > 0) {
      callout.appendChild(contentDiv);
    }

    // Replace the blockquote with the callout
    bq.replaceWith(callout);
  });
}

// Keep a counter for unique mermaid IDs
let mermaidIdCounter = 0;

/**
 * Renders mermaid code blocks into SVG diagrams.
 * 
 * @param container The DOM element to process
 */
export async function renderMermaidDiagrams(container: HTMLElement): Promise<void> {
  const mermaidBlocks = container.querySelectorAll('code.language-mermaid');

  for (const block of Array.from(mermaidBlocks)) {
    const pre = block.parentElement;
    if (!pre || pre.tagName !== 'PRE') continue;

    const source = block.textContent || '';
    if (!source.trim()) continue;

    const blockRemote = block.hasAttribute('data-block-remote');
    if (blockRemote && diagramLoadsRemote(source)) {
      const note = document.createElement('div');
      note.className = 'remote-blocked';
      note.setAttribute('data-blocked-remote', 'Diagram with images from other websites');
      note.textContent = 'Diagram not drawn: it loads images from other websites.';
      pre.replaceWith(note);
      continue;
    }

    const id = `mermaid-${Date.now()}-${mermaidIdCounter++}`;
    try {
      let svg = cachedDiagram(source.trim(), id);
      if (svg === undefined) {
        const mermaid = await loadMermaid();
        // Mermaid measures the labels, so their font has to be there.
        await loadDocumentFonts(document.fonts, source);
        // A diagram that cannot be drawn leaves an error graphic in the page, so it is checked first.
        await mermaid.parse(source.trim());
        svg = (await mermaid.render(id, source.trim())).svg;
        rememberDiagram(source.trim(), id, svg);
      }
      
      const wrapper = document.createElement('div');
      wrapper.className = 'mermaid-diagram';
      // A template loads nothing while the diagram is checked.
      const template = document.createElement('template');
      template.innerHTML = svg;
      if (blockRemote) stripRemote(template.content);
      wrapper.append(template.content);

      pre.replaceWith(wrapper);
    } catch (err) {
      // Not the diagram's fault, so it is not reported as one.
      if (isLoadError(err)) {
        document.getElementById(`d${id}`)?.remove();
        throw err;
      }
      console.warn('Mermaid render failed:', err);
      // The code block stays, with the problem above it.
      document.getElementById(`d${id}`)?.remove();
      const note = document.createElement('div');
      note.className = 'diagram-error';
      // Always as text: the message can contain document text.
      note.textContent = `Diagram error: ${err instanceof Error ? err.message.split('\n')[0] : 'unknown'}`;
      pre.before(note);
    }
  }
}

/**
 * Splits the contents of a <code> element into one block-level line per
 * source line, preserving nested syntax-highlighting elements (e.g.
 * rehype-highlight/hljs spans) even when they span multiple raw lines
 * (like a multi-line comment). Each line becomes a
 * <span class="code-line" data-line="N"> so a CSS ::before can render the
 * line number pinned to that line's own box. Keeping the number and its
 * code as the same DOM node guarantees they can never separate or
 * misalign — including across print/PDF page breaks, where a synced
 * separate gutter column is not reliably supported by the PagedJS polyfill.
 *
 * @param code The <code> element whose contents should be split into lines
 * @returns The number of lines produced
 */
function splitCodeIntoLines(code: HTMLElement): number {
  const originalChildren = Array.from(code.childNodes);
  const lines: HTMLElement[] = [];

  const createLine = (): HTMLElement => {
    const line = document.createElement('span');
    line.className = 'code-line';
    line.setAttribute('data-line', String(lines.length + 1));
    lines.push(line);
    return line;
  };

  let currentLine = createLine();

  // Stack of currently-open ancestor clones, mirroring the original
  // nesting. If a highlighted span crosses a line break, a matching clone
  // is re-opened on the new line so its styling continues seamlessly.
  type OpenAncestor = { original: Element; clone: HTMLElement };
  let openAncestors: OpenAncestor[] = [];

  const cloneShallow = (el: Element): HTMLElement => {
    const clone = document.createElement(el.tagName);
    for (const attr of Array.from(el.attributes)) {
      clone.setAttribute(attr.name, attr.value);
    }
    return clone;
  };

  const currentAppendTarget = (): HTMLElement =>
    openAncestors.length > 0 ? openAncestors[openAncestors.length - 1].clone : currentLine;

  const startNewLine = () => {
    currentLine = createLine();
    let parent: HTMLElement = currentLine;
    const reopened: OpenAncestor[] = [];
    for (const ancestor of openAncestors) {
      const clone = cloneShallow(ancestor.original);
      parent.appendChild(clone);
      reopened.push({ original: ancestor.original, clone });
      parent = clone;
    }
    openAncestors = reopened;
  };

  const walk = (node: Node) => {
    if (node.nodeType === Node.TEXT_NODE) {
      const text = node.textContent ?? '';
      const parts = text.split('\n');
      parts.forEach((part, idx) => {
        if (part.length > 0) {
          currentAppendTarget().appendChild(document.createTextNode(part));
        }
        if (idx < parts.length - 1) {
          startNewLine();
        }
      });
      return;
    }

    if (node.nodeType !== Node.ELEMENT_NODE) return;

    const el = node as Element;
    const clone = cloneShallow(el);
    currentAppendTarget().appendChild(clone);
    openAncestors.push({ original: el, clone });
    Array.from(el.childNodes).forEach(walk);
    openAncestors.pop();
  };

  originalChildren.forEach(walk);

  // A single trailing newline in the source produces one trailing empty
  // line — drop it so line count matches the original source lines.
  if (lines.length > 1 && !lines[lines.length - 1].textContent) {
    lines.pop();
  }

  code.innerHTML = '';
  lines.forEach(line => code.appendChild(line));
  return lines.length;
}

/**
 * Adds language labels to code blocks that have a specified language.
 * Wraps <pre><code class="language-xxx"> blocks in a container with a label.
 * Skips mermaid and math blocks.
 * 
 * @param container The DOM element to process
 */
export function addCodeLanguageLabels(container: HTMLElement, settings?: StyleSettings): void {
  const codeBlocks = container.querySelectorAll('pre > code');

  codeBlocks.forEach((code) => {
    const pre = code.parentElement;
    if (!pre || pre.tagName !== 'PRE') return;

    const classMatch = code.className.match(/language-(\S+)/);
    const lang = classMatch?.[1];

    // Skip mermaid and math blocks (they are handled separately)
    if (lang === 'mermaid' || lang?.startsWith('math')) return;

    const lineNumbersEnabled = settings?.codeBlockLineNumbers ?? false;
    const needsWrapper = Boolean(lang || lineNumbersEnabled);
    if (!needsWrapper) return;

    // Create wrapper
    const wrapper = document.createElement('div');
    wrapper.className = 'code-block-wrapper';
    if (lineNumbersEnabled) {
      wrapper.classList.add('has-line-numbers');
    }
    if (lang) {
      wrapper.classList.add('has-language-label');
    }

    // Create label if the block has a language
    if (lang) {
      const label = document.createElement('span');
      label.className = 'code-language-label';
      label.textContent = lang;
      wrapper.appendChild(label);
    }

    pre.parentNode?.insertBefore(wrapper, pre);
    wrapper.appendChild(pre);

    // Split into per-line blocks so line numbers stay permanently attached
    // to their code (see splitCodeIntoLines for why this replaces a
    // separate synced gutter column).
    if (lineNumbersEnabled) {
      const lineCount = splitCodeIntoLines(code as HTMLElement);
      const digits = String(lineCount).length;
      (pre as HTMLElement).style.setProperty('--code-gutter-width', `calc(${digits}ch + 1.25em)`);
    }
  });
}

type TableOptions = Partial<Pick<StyleSettings, 'tableRepeatHeader' | 'tableSplitShort' | 'tableFitWidth'>>;

/**
 * Restructures every `<table>`'s `<tbody>` so that each row (`<tr>`) is
 * wrapped in its own single-row `<tbody>` element.
 *
 * Why: PagedJS 0.4.3's pagination algorithm (`findOverflow` in
 * node_modules/pagedjs/dist/paged.js) only honors `break-inside: avoid` when
 * it is set on the immediate parent of an overflowing row, and only if that
 * parent's tag name is `TBODY` or `THEAD` — it never checks the `<tr>`
 * element's own computed style. Because remark-gfm emits a single `<tbody>`
 * wrapping ALL rows, a `tr { break-inside: avoid }` rule has no effect
 * (rows get split mid-content at the page boundary), while a
 * `tbody { break-inside: avoid }` rule would treat the entire remaining
 * table as one atomic block (forcing it whole onto the next page).
 *
 * Giving each row its own `<tbody>` makes `tbody { break-inside: avoid }`
 * apply per-row: PagedJS can still split the table between these
 * single-row tbodies, but never in the middle of one.
 *
 * `<thead>`/`<tfoot>` are left untouched.
 *
 * @param container The DOM element containing the rendered HTML
 */
export function normalizeTablesForPagination(container: HTMLElement, options: TableOptions = {}): void {
  const { tableRepeatHeader = true, tableSplitShort = 'half', tableFitWidth = true } = options;
  container.querySelectorAll('table').forEach((table) => {
    // Read by the Paged.js handlers, which do not get the settings.
    table.toggleAttribute('data-repeat-header', tableRepeatHeader);
    table.setAttribute('data-split-short', tableSplitShort);
    table.toggleAttribute('data-fit-width', tableFitWidth);

    table.querySelectorAll(':scope > tbody').forEach((tbody) => {
      const rows = Array.from(tbody.querySelectorAll<HTMLTableRowElement>(':scope > tr'));
      const groups: HTMLElement[] = [];
      let openUntil = 0; // first row index not covered by a rowspan of the current group
      rows.forEach((row, index) => {
        if (index >= openUntil) groups.push(document.createElement('tbody'));
        groups[groups.length - 1].appendChild(row);
        Array.from(row.cells).forEach((cell) => {
          const span = cell.rowSpan === 0 ? rows.length - index : cell.rowSpan;
          openUntil = Math.max(openUntil, index + span);
        });
        openUntil = Math.max(openUntil, index + 1);
      });
      if (groups.length) tbody.replaceWith(...groups);
    });

    const bodies = Array.from(table.querySelectorAll(':scope > tbody'));
    bodies.forEach((body, index) => body.classList.toggle('md-row-even', index % 2 === 1));
    bodies[bodies.length - 1]?.classList.add('md-row-last');
  });
}

/**
 * Converts `<br>`-separated content inside table cells (`<td>`/`<th>`) into
 * separate block-level "line" elements, removing the `<br>` tags.
 *
 * Why: bare `<br>` elements have unreliable/degenerate bounding boxes for
 * geometric layout measurement (PagedJS determines page-break points by
 * walking every node and calling `getBoundingClientRect()`). A table cell
 * with several `<br>`-separated lines (e.g. multiple inline `<code>` spans)
 * is exactly the kind of tall, fragile cell that can cause PagedJS to
 * misjudge where a row overflows, leading to partially-rendered rows
 * (missing columns/borders) when that row lands near a page boundary.
 *
 * Wrapping each line in its own `<span style="display:block">` produces the
 * same visual line breaks as `<br>` while giving PagedJS well-defined block
 * boxes to measure instead.
 *
 * @param container The DOM element containing the rendered HTML
 */
export function normalizeTableCellLineBreaks(container: HTMLElement): void {
  const cells = container.querySelectorAll('td, th');

  cells.forEach((cell) => {
    if (!cell.querySelector('br')) {
      return;
    }

    const lines: ChildNode[][] = [[]];
    Array.from(cell.childNodes).forEach((child) => {
      if (child.nodeName === 'BR') {
        lines.push([]);
      } else {
        lines[lines.length - 1].push(child);
      }
    });

    // Drop a trailing empty line caused by a trailing <br>.
    while (lines.length > 1 && lines[lines.length - 1].length === 0) {
      lines.pop();
    }

    if (lines.length <= 1) {
      return;
    }

    const fragment = document.createDocumentFragment();
    lines.forEach((lineNodes) => {
      const line = document.createElement('span');
      line.className = 'md-table-cell-line';
      lineNodes.forEach((node) => line.appendChild(node));
      fragment.appendChild(line);
    });

    cell.innerHTML = '';
    cell.appendChild(fragment);
  });
}

/** Marks finished tasks, so that styles do not need :has(), which Paged.js cannot handle. */
export function markCheckedTasks(container: HTMLElement): void {
  container.querySelectorAll('li.task-list-item').forEach((item) => {
    // In a list with empty lines between items, the checkbox sits inside a paragraph.
    const box = item.querySelector(':scope > input[type="checkbox"], :scope > p:first-child > input[type="checkbox"]');
    item.classList.toggle('task-checked', !!box?.hasAttribute('checked'));
  });
}

/**
 * Full post-processing pipeline for rendered HTML.
 * Runs all DOM transformations: callouts, mermaid, code labels, math.
 * Call this after setting innerHTML on the preview container.
 * 
 * @param container The DOM element containing the rendered HTML
 * @param settings Optional style settings
 */
export async function postProcessHtml(
  container: HTMLElement,
  settings?: StyleSettings
): Promise<void> {
  // Order matters: table normalization first (structural, independent of
  // other transforms), then callouts (transform blockquotes), then mermaid,
  // then code labels, then math.
  showBlockedImages(container);
  normalizeTablesForPagination(container, settings);
  normalizeTableCellLineBreaks(container);
  renderWorksheets(container);
  markCheckedTasks(container);
  transformCallouts(container, settings);
  // Everything else is still done if the diagrams cannot be loaded.
  let diagramError: unknown;
  await renderMermaidDiagrams(container).catch((error) => { diagramError = error; });
  addCodeLanguageLabels(container, settings);
  await renderMathInContainer(container);
  if (diagramError) throw diagramError;
}
