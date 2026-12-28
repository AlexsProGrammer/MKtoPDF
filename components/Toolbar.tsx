import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Bold, Italic, Strikethrough, Underline,
  Heading1, Heading2, Heading3,
  List, ListOrdered, CheckSquare,
  Quote, Code, Link, Minus, Image,
  AlignLeft, AlignCenter, AlignRight, AlignJustify,
  Undo2, Redo2, Table,
  Type, Superscript, Subscript, FileText,
  Paintbrush, Upload, WrapText, Grid3x3, Square, CornerDownRight, Images, Globe
} from 'lucide-react';
import { EditorView } from '@codemirror/view';
import type { EditorState, TransactionSpec } from '@codemirror/state';
import { undo, redo } from '@codemirror/commands';
import { CustomFont } from '../lib/styleSettings';
import {
  insertBlock, insertImageLink, insertLineBreak, setAlignment, setBlock, setStyle, toggleInline, toggleLink,
  type ActiveFormats, type Alignment, type BlockKind, type InlineFormat,
} from '../lib/editorCommands';
import { tooltip } from '../lib/shortcuts';
import { DropdownButton, IconButton, Separator, type OpenMenu } from './ui/ToolbarButtons';
import { Menu, MenuItem, MenuSeparator } from './ui/Menu';
import { NARROW, useMediaQuery } from '../hooks/useMediaQuery';

interface ToolbarProps {
  editorView: EditorView | null;
  /** The formats at the cursor, as JSON, so that the toolbar is only redrawn when they change. */
  formats: string;
  onOpenImageManager?: () => void;
  onUploadImages: (files: File[]) => void;
  customFonts?: CustomFont[];
  onUploadFont?: (file: File) => Promise<string | null>;
  wordWrap?: boolean;
  onToggleWordWrap?: () => void;
  orientation?: 'portrait' | 'landscape';
  onOrientationChange?: (o: 'portrait' | 'landscape') => void;
}

const FONT_OPTIONS = [
  { label: 'Default', value: '' },
  { label: 'Inter', value: 'Inter, sans-serif' },
  { label: 'Arial', value: 'Arial, sans-serif' },
  { label: 'Georgia', value: 'Georgia, serif' },
  { label: 'Times New Roman', value: 'Times New Roman, serif' },
  { label: 'Courier New', value: 'Courier New, monospace' },
  { label: 'Fira Code', value: 'Fira Code, monospace' },
  { label: 'Verdana', value: 'Verdana, sans-serif' },
];

const SIZE_OPTIONS = [
  { label: 'Small', value: '12px' },
  { label: 'Normal', value: '' },
  { label: '16px', value: '16px' },
  { label: '18px', value: '18px' },
  { label: '20px', value: '20px' },
  { label: '24px', value: '24px' },
  { label: '28px', value: '28px' },
  { label: '32px', value: '32px' },
];

const PARAGRAPH_OPTIONS: { label: string; short: string; kind: BlockKind }[] = [
  { label: 'Paragraph', short: 'P', kind: 'paragraph' },
  { label: 'Heading 1', short: 'H1', kind: 'h1' },
  { label: 'Heading 2', short: 'H2', kind: 'h2' },
  { label: 'Heading 3', short: 'H3', kind: 'h3' },
  { label: 'Heading 4', short: 'H4', kind: 'h4' },
];

// What the paragraph button shows for lines that the menu does not offer.
const OTHER_BLOCKS: Partial<Record<BlockKind, string>> = { bullet: 'List', numbered: '1.', task: 'Task', quote: 'Quote' };

const INLINE_BUTTONS = [
  { format: 'bold', label: 'Bold', icon: Bold },
  { format: 'italic', label: 'Italic', icon: Italic },
  { format: 'strike', label: 'Strikethrough', icon: Strikethrough },
  { format: 'underline', label: 'Underline', icon: Underline },
  { format: 'code', label: 'Inline code', icon: Code },
] as const;

const ALIGN_BUTTONS = [
  { align: 'left', label: 'Align left', icon: AlignLeft },
  { align: 'center', label: 'Align center', icon: AlignCenter },
  { align: 'right', label: 'Align right', icon: AlignRight },
  { align: 'justify', label: 'Justify', icon: AlignJustify },
] as const;

const LIST_BUTTONS = [
  { kind: 'bullet', label: 'Bulleted list', icon: List },
  { kind: 'numbered', label: 'Numbered list', icon: ListOrdered },
  { kind: 'task', label: 'Task list', icon: CheckSquare },
] as const;

const HEADING_BUTTONS = [
  { kind: 'h1', label: 'Heading 1', icon: Heading1 },
  { kind: 'h2', label: 'Heading 2', icon: Heading2 },
  { kind: 'h3', label: 'Heading 3', icon: Heading3 },
] as const;

const WORKSHEET_OPTIONS = [
  { type: 'space', label: 'Empty space', icon: Square },
  { type: 'lines', label: 'Ruled lines', icon: AlignJustify },
  { type: 'grid', label: 'Graph paper', icon: Grid3x3 },
] as const;

const TABLE = `| Header 1 | Header 2 | Header 3 |
|----------|----------|----------|
| Cell 1   | Cell 2   | Cell 3   |
| Cell 4   | Cell 5   | Cell 6   |`;

const HIGHLIGHT_STYLE = { padding: '0.1em 0.2em', 'border-radius': '3px' };

// Kept from the start: Paged.js switches ResizeObserver off while it lays out pages.
const SizeObserver = typeof ResizeObserver === 'undefined' ? undefined : ResizeObserver;

/** Whether more of a sideways scrolling row is hidden on the left or on the right. */
function useScrollEdges(ref: React.RefObject<HTMLElement | null>) {
  const [left, setLeft] = useState(false);
  const [right, setRight] = useState(false);
  useEffect(() => {
    const row = ref.current!;
    const measure = () => {
      setLeft(row.scrollLeft > 1);
      setRight(row.scrollLeft + row.clientWidth < row.scrollWidth - 1);
    };
    measure();
    row.addEventListener('scroll', measure, { passive: true });
    const observer = SizeObserver && new SizeObserver(measure);
    observer?.observe(row);
    return () => {
      row.removeEventListener('scroll', measure);
      observer?.disconnect();
    };
  }, [ref]);
  return { left, right };
}

const ToolbarComponent: React.FC<ToolbarProps> = ({
  editorView, formats, onOpenImageManager, onUploadImages, customFonts, onUploadFont,
  wordWrap, onToggleWordWrap, orientation, onOrientationChange,
}) => {
  const [openMenu, setOpenMenu] = useState<OpenMenu | null>(null);
  const closeMenu = useCallback(() => setOpenMenu(null), []);
  const [textColor, setTextColor] = useState('#ff0000');
  const [bgColor, setBgColor] = useState('#ffff00');
  const fontInputRef = useRef<HTMLInputElement>(null);
  const imageInputRef = useRef<HTMLInputElement>(null);
  const active: ActiveFormats = JSON.parse(formats);
  const isNarrow = useMediaQuery(NARROW);
  const row = useRef<HTMLDivElement>(null);
  const more = useScrollEdges(row);

  /** Applies a change from lib/editorCommands, returns to the editor and closes the menu. */
  const run = (command: (state: EditorState) => TransactionSpec) => {
    setOpenMenu(null);
    if (!editorView) return;
    editorView.dispatch(command(editorView.state));
    editorView.focus();
  };

  const format = (name: InlineFormat) => run((s) => toggleInline(s, name));
  const block = (kind: BlockKind) => run((s) => setBlock(s, kind));
  const align = (value: Alignment) => run((s) => setAlignment(s, value));
  const style = (declarations: Record<string, string>) => run((s) => setStyle(s, declarations));

  const history = (command: typeof undo) => {
    if (!editorView) return;
    command(editorView);
    editorView.focus();
  };

  const handleFontUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const name = await onUploadFont?.(file);
    if (name) style({ 'font-family': `'${name}', sans-serif` });
  };

  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    e.target.value = '';
    if (files.length) onUploadImages(files);
  };

  /** Closes the menu and returns focus to its button before something else takes over. */
  const leaveMenu = (action: () => void) => {
    openMenu?.button.focus();
    setOpenMenu(null);
    action();
  };

  const menuProps = { button: openMenu?.button as HTMLButtonElement, onClose: closeMenu };
  const dropdown = { openMenu, onToggle: setOpenMenu };

  const colorPicker = (label: string, value: string, onChange: (v: string) => void, apply: () => void) => (
    <Menu {...menuProps} label={label} role="dialog">
      <div className="px-3 py-2 flex flex-col gap-2">
        <label className="text-xs font-medium text-gray-500">
          {label}
          <input
            type="color"
            value={value}
            onChange={(e) => onChange(e.target.value)}
            className="block mt-1 w-full h-8 rounded border border-gray-200 cursor-pointer"
            style={{ padding: 0 }}
          />
        </label>
        <button
          type="button"
          onClick={apply}
          className="w-full px-2 py-1 text-xs font-medium bg-blue-600 text-white rounded hover:bg-blue-700"
        >
          Apply
        </button>
      </div>
    </Menu>
  );

  const groups = {
    history: (
      <>
        {/* Undo / Redo */}
        <div className="flex items-center gap-0.5 px-0.5">
          <IconButton icon={Undo2} label="Undo" title={tooltip('Undo', 'undo')} onClick={() => history(undo)} />
          <IconButton icon={Redo2} label="Redo" title={tooltip('Redo', 'redo')} onClick={() => history(redo)} />
        </div>
      </>
    ),
    paragraph: (
      <>
        <DropdownButton {...dropdown} name="paragraph" title="Paragraph Style">
          {PARAGRAPH_OPTIONS.find((o) => o.kind === active.block)?.short ?? OTHER_BLOCKS[active.block]}
        </DropdownButton>
      </>
    ),
    font: (
      <>
        <DropdownButton {...dropdown} name="font" title="Font Family">Font</DropdownButton>
        <DropdownButton {...dropdown} name="size" title="Font Size">Size</DropdownButton>
      </>
    ),
    inline: (
      <>
        {/* Inline formatting */}
        <div className="flex items-center gap-0.5 px-0.5">
          {INLINE_BUTTONS.map((b) => (
            <IconButton
              key={b.format}
              icon={b.icon}
              label={b.label}
              title={tooltip(b.label, b.format)}
              active={active.inline.includes(b.format)}
              onClick={() => format(b.format)}
            />
          ))}
        </div>
      </>
    ),
    color: (
      <>
        <DropdownButton {...dropdown} name="textColor" title="Text Color" popup="dialog" chevron={false}>
          <Type size={16} strokeWidth={2.5} />
          <span className="block w-4 h-1 rounded-sm" style={{ backgroundColor: textColor }} />
        </DropdownButton>
        <DropdownButton {...dropdown} name="bgColor" title="Background Color" popup="dialog" chevron={false}>
          <Paintbrush size={16} strokeWidth={2.5} />
          <span className="block w-4 h-1 rounded-sm" style={{ backgroundColor: bgColor }} />
        </DropdownButton>
      </>
    ),
    align: (
      <>
        {/* Alignment */}
        <div className="flex items-center gap-0.5 px-0.5">
          {ALIGN_BUTTONS.map((b) => (
            <IconButton key={b.align} icon={b.icon} label={b.label} title={b.label}
              active={active.align === b.align} onClick={() => align(b.align)} />
          ))}
        </div>
      </>
    ),
    list: (
      <>
        {/* Lists */}
        <div className="flex items-center gap-0.5 px-0.5">
          {LIST_BUTTONS.map((b) => (
            <IconButton key={b.kind} icon={b.icon} label={b.label} title={tooltip(b.label, b.kind)}
              active={active.block === b.kind} onClick={() => block(b.kind)} />
          ))}
        </div>
      </>
    ),
    heading: (
      <>
        {/* Headings */}
        <div className="flex items-center gap-0.5 px-0.5">
          {HEADING_BUTTONS.map((b) => (
            <IconButton key={b.kind} icon={b.icon} label={b.label} title={tooltip(b.label, b.kind)}
              active={active.block === b.kind} onClick={() => block(b.kind)} />
          ))}
        </div>
      </>
    ),
    insert: (
      <>
        {/* Insert */}
        <div className="flex items-center gap-0.5 px-0.5">
          <IconButton icon={Link} label="Link" title={tooltip('Link', 'link')} onClick={() => run(toggleLink)} />
          <DropdownButton {...dropdown} name="image" title="Image">
            <Image size={16} strokeWidth={2.5} />
          </DropdownButton>
          <IconButton icon={Quote} label="Quote" title="Quote" active={active.block === 'quote'} onClick={() => block('quote')} />
          <IconButton icon={Table} label="Table" title="Table" onClick={() => run((s) => insertBlock(s, TABLE, 'Header 1'))} />
          <IconButton icon={Minus} label="Horizontal line" title="Horizontal line" onClick={() => run((s) => insertBlock(s, '---'))} />
          <IconButton icon={Superscript} label="Superscript" title="Superscript"
            active={active.inline.includes('sup')} onClick={() => format('sup')} />
          <IconButton icon={Subscript} label="Subscript" title="Subscript"
            active={active.inline.includes('sub')} onClick={() => format('sub')} />
        </div>
      </>
    ),
    page: (
      <>
        {/* Orientation / Word Wrap / Page Break / Line Break */}
        <div className="flex items-center gap-0.5 px-0.5">
          <select
            value={orientation ?? 'portrait'}
            onChange={(e) => onOrientationChange?.(e.target.value as 'portrait' | 'landscape')}
            title="Page Orientation"
            aria-label="Page Orientation"
            className="text-xs font-medium text-gray-600 bg-gray-100 hover:bg-gray-200 border-0 rounded-md px-1.5 py-1 cursor-pointer transition-colors"
          >
            <option value="portrait">Portrait</option>
            <option value="landscape">Landscape</option>
          </select>
          <IconButton icon={WrapText} label="Word wrap" title={wordWrap ? 'Disable Word Wrap' : 'Enable Word Wrap'}
            active={wordWrap} onClick={() => onToggleWordWrap?.()} />
          <IconButton icon={FileText} label="Page break" title="Insert Page Break"
            onClick={() => run((s) => insertBlock(s, '<div class="page-break"></div>'))} />
          <IconButton icon={CornerDownRight} label="Line break" title="Insert Line Break" onClick={() => run(insertLineBreak)} />
        </div>
      </>
    ),
    worksheet: (
      <>
        <DropdownButton {...dropdown} name="worksheet" title="Insert Worksheet Element">
          <Grid3x3 size={16} strokeWidth={2.5} />
        </DropdownButton>
      </>
    ),
  };
  // Where only a part of the row is visible, the most used buttons come first.
  const order: (keyof typeof groups)[] = isNarrow
    ? ['history', 'inline', 'heading', 'list', 'insert', 'paragraph', 'font', 'color', 'align', 'page', 'worksheet']
    : ['history', 'paragraph', 'font', 'inline', 'color', 'align', 'list', 'heading', 'insert', 'page', 'worksheet'];

  return (
    <>
      <div className="relative z-30 bg-white border-b border-gray-200 shadow-sm">
        <div
          ref={row}
          role="group"
          aria-label="Formatting"
          className="flex items-center gap-0.5 p-1.5 [&>*]:flex-shrink-0 flex-nowrap overflow-x-auto overscroll-contain lg:flex-wrap lg:overflow-visible"
        >
          {order.map((name, i) => (
            <React.Fragment key={name}>
              {i > 0 && <Separator />}
              {groups[name]}
            </React.Fragment>
          ))}
        </div>
        {more.left && <div aria-hidden="true" className="pointer-events-none absolute inset-y-0 left-0 w-8 bg-gradient-to-r from-white to-transparent" />}
        {more.right && <div aria-hidden="true" className="pointer-events-none absolute inset-y-0 right-0 w-8 bg-gradient-to-l from-white to-transparent" />}
      </div>

      {openMenu?.name === 'paragraph' && (
        <Menu {...menuProps} label="Paragraph style">
          {PARAGRAPH_OPTIONS.map((opt) => (
            <MenuItem key={opt.kind} onClick={() => block(opt.kind)}>{opt.label}</MenuItem>
          ))}
        </Menu>
      )}

      {openMenu?.name === 'font' && (
        <Menu {...menuProps} label="Font family">
          {FONT_OPTIONS.map((opt) => (
            <MenuItem key={opt.label} style={opt.value ? { fontFamily: opt.value } : undefined}
              onClick={() => style({ 'font-family': opt.value })}>
              {opt.label}
            </MenuItem>
          ))}
          {(customFonts?.length ?? 0) > 0 && <MenuSeparator />}
          {customFonts?.map((font) => (
            <MenuItem key={font.name} style={{ fontFamily: `'${font.name}', sans-serif` }}
              onClick={() => style({ 'font-family': `'${font.name}', sans-serif` })}>
              {font.name}
            </MenuItem>
          ))}
          <MenuSeparator />
          <MenuItem icon={<Upload size={13} />} onClick={() => leaveMenu(() => fontInputRef.current?.click())}>
            Upload font…
          </MenuItem>
        </Menu>
      )}

      {openMenu?.name === 'size' && (
        <Menu {...menuProps} label="Font size">
          {SIZE_OPTIONS.map((opt) => (
            <MenuItem key={opt.label} onClick={() => style({ 'font-size': opt.value })}>{opt.label}</MenuItem>
          ))}
        </Menu>
      )}

      {openMenu?.name === 'textColor' &&
        colorPicker('Text color', textColor, setTextColor, () => style({ color: textColor }))}
      {openMenu?.name === 'bgColor' &&
        colorPicker('Highlight color', bgColor, setBgColor, () => style({ 'background-color': bgColor, ...HIGHLIGHT_STYLE }))}

      {openMenu?.name === 'image' && (
        <Menu {...menuProps} label="Image">
          <MenuItem icon={<Upload size={13} />} onClick={() => leaveMenu(() => imageInputRef.current?.click())}>
            Upload image
          </MenuItem>
          <MenuItem icon={<Globe size={13} />} onClick={() => run(insertImageLink)}>From web address</MenuItem>
          <MenuItem icon={<Images size={13} />} onClick={() => leaveMenu(() => onOpenImageManager?.())}>
            Manage images
          </MenuItem>
        </Menu>
      )}

      {openMenu?.name === 'worksheet' && (
        <Menu {...menuProps} label="Worksheet elements">
          <div role="presentation" className="px-3 pt-2 pb-1 text-xs font-semibold text-gray-500 uppercase tracking-wide border-b border-gray-100">
            Worksheet Elements
          </div>
          {WORKSHEET_OPTIONS.map(({ type, label, icon: Icon }) => (
            <MenuItem key={type} icon={<Icon size={13} className="flex-shrink-0 text-gray-500" />}
              onClick={() => run((s) => insertBlock(s, `:::${type}[5]:::`))}>
              {label}
            </MenuItem>
          ))}
        </Menu>
      )}

      {/* Always mounted, so that they can be clicked after the menu has closed. */}
      <input ref={fontInputRef} type="file" accept=".ttf,.otf,.woff,.woff2" className="hidden" onChange={handleFontUpload} />
      <input ref={imageInputRef} type="file" accept="image/png,image/jpeg,image/webp,image/gif" multiple className="hidden" onChange={handleImageUpload} />
    </>
  );
};

export const Toolbar = React.memo(ToolbarComponent);
