# Changelog

## [Unreleased]

### Added
- **Tables** tab in the style settings: split short tables only if more than half of their rows fit (the default), always, or never, repeat the header (moved here from "Colors"), scale down wide tables or break their words instead, table size from 50 to 120 %, and a color for odd rows next to the one for even rows

### Changed
- **Wide tables** are scaled just as far as needed, not in fixed steps
- **Reset**: table colors belong to "Tables", no longer to "Colors"

### Fixed
- **Rows lost at the end of a page**: a row or a line of a tall row that only just fitted could be missing from the PDF
- **Table headers** are no longer cut in two at the end of a page
- **Wide tables** are measured with your fonts and sizes

## [1.0.0] - 2026-12-29

Choose the paper, save your style as a preset, look closer at the pages, and work in dark mode. Existing documents and settings keep working, and stay on A4.

### Added
- **Paper**: A4, A5, Letter and Legal, and margins from 5 to 50 mm with the choices Normal, Narrow, Wide and Custom. New users in the United States and Canada start with Letter. You are warned if a margin is too small for a header or footer
- **Dates**: choose the format in "Header & Footer", or write it into one place, such as `{date:DD.MM.YYYY}`. A click on a command inserts it
- **Page Preview**: zoom from 50 to 200 %, "Fit width" and "Fit page", also with `Ctrl` and the mouse wheel or with two fingers. Jump to a page by number, with `Page Up` and `Page Down`, or with the small pages at the side
- **Status bar**: words, characters, reading time and cursor position below the editor. Code and link addresses are not counted. With a selection, the selection is counted
- **Presets**: "Default", "Academic", "Compact", "Print friendly" and "Worksheet", with an example before you apply one. Save your own, rename, delete, download and load them
- **Undo**: the last 20 style changes can be taken back while the app is open
- **No colored backgrounds**: a new switch under "Colors", to save ink
- **Dark mode**: "System", "Light" or "Dark" in **Appearance**. The paper keeps its own colors, and can be dimmed in the preview

### Changed
- **Dates** follow the browser language. Before, they were always written as in the United States. The time is still shown with 24 hours
- **Header**: below 1280 px wide, "Appearance", "Keyboard shortcuts" and "Print help" are in the **More** menu
- **Print settings** also name the paper size

### Fixed
- **Keyboard and screen readers**: the editor is recognized as reachable when long lines make it scroll sideways

### For the server
- Update the nginx settings from [docs/nginx-security.conf](docs/nginx-security.conf): the new file `theme.js` must not be cached

## [0.9.3] - 2026-12-29

Nothing is loaded from other websites without your permission, the app works offline, and a document looks the same on every device.

**Page breaks can change** in existing documents if Inter was not installed on your device, because the app now brings its own.

### Added
- **Offline**: after one visit the app opens and exports without a connection. It can also be installed. A new version shows "Update available" and waits for you to reload
- **Remote images**: images from other websites are not loaded until you choose "Load images" (remembered for that document) or "Always load". The **Remote images** button changes this, also to "Never load". This covers styles, videos, SVG and diagrams too: a diagram that would load something is not drawn until then
- **Fonts**: Inter and Fira Code are part of the app. The other built-in fonts are marked "depends on device"
- **Icon**: the app has one

### Changed
- **`<style>` elements** in documents are removed. They could load files and restyle the app itself. Use `style="..."` or the style settings
- **Code colors** are part of the app and no longer come from a public file server
- **Referrer**: websites are not told which page asks for an image
- **Privacy information**: the README lists what is stored and what is loaded

### For the server
- Update the nginx settings from [docs/nginx-security.conf](docs/nginx-security.conf): the policy no longer allows the file server, and `sw.js` and `index.html` must not be cached

## [0.9.2] - 2026-12-28

Every function can be reached on a phone, with the keyboard alone and with a screen reader.

### Added
- **Phones**: one pane with the tabs "Edit" and "Preview". Your split view comes back on a wider screen
- **More menu**: below 1024 px wide, header actions that do not fit are in one menu
- **Page Preview**: whole pages are scaled to the window, with the same page breaks. On phones it fills the screen
- **Keyboard**: windows take the focus, keep it, close with `Esc` and give it back. Arrow keys move between tabs, and `Esc` then `Tab` leaves the editor
- **Screen readers**: names for buttons, fields and main areas. Save and preview problems are announced

### Changed
- **Toolbar**: below 1024 px it is one row that scrolls sideways, with the most used buttons first
- **Document list**: on phones it lies over the page and closes after you choose
- **Word wrap**: on by default on phones
- **Sizes**: buttons are at least 32 px, and 44 px on touch screens, where fields also no longer make iOS zoom
- **Header**: the logo and version number show only from 1280 px, so that the title has room
- **Contrast and motion**: darker gray and green text, and no animations if your system asks for less motion

### Fixed
- **Narrow windows**: Export and other header buttons were off screen
- **Mobile browsers**: their bars covered the lower edge of the app
- **Image window**: after an upload, typing went into the editor behind the window

## [0.9.1] - 2026-12-28

Keep several documents, open and save Markdown files, and paste or drop images. Your existing draft appears as the first document.

### Added
- **Documents**: a list next to the title with search, new, rename, duplicate, download and delete. A deleted document can be brought back for 10 seconds
- **Open**: `Ctrl+O`, a button, or dropping `.md`, `.markdown` and `.txt` files anywhere in the window. Several files at once are fine
- **Save**: `Ctrl+S` or a button. Uploaded images are put inside the file, or left out if you choose "Without images"
- **Backup**: "Download all" makes one file with documents, images, fonts and style settings. "Restore backup" adds them without replacing anything
- **Images**: paste or drop them into the editor. The image window shows where each one is used and can remove unused ones
- **Two tabs**: if both change the same document, you are asked which version to keep
- **Open example**: the example text as a new document

### Changed
- **Reset** is gone. "New document" gives you an empty page and destroys nothing
- **Saving**: documents are kept in IndexedDB, so a full local storage no longer stops them from being saved
- **Deleting an image** that a document uses asks first
- **Shortcuts**: `Ctrl+P`, `Ctrl+S` and `Ctrl+O` do nothing while a window is open, except `Ctrl+P` in Page Preview
- **Example text**: rewritten

### Fixed
- **Title**: an empty title left only a tiny, invisible button. `Enter` now accepts and `Esc` cancels

## [0.9.0] - 2026-12-28

Formatting works on any selection, can be undone with a second click and has keyboard shortcuts.

### Added
- **Shortcuts**: bold, italic, underline, strikethrough, inline code, link, headings, paragraph and lists. The keyboard button in the header lists them, and tooltips show them
- **Toolbar**: buttons are highlighted when the cursor is in that format, and the paragraph button shows the format of the line
- **Image menu**: "Upload image", "From web address" and "Manage images"
- **Menus**: arrow keys, `Home`, `End` and `Esc` work, and menus stay inside the window

### Changed
- **Second click**: bold, italic, other inline formats, links, lists, headings, quotes and alignment are removed again
- **Color, size and font**: change the existing setting instead of adding another one. "Normal" and "Default" remove it
- **Inserted blocks**: horizontal line, table, page break and worksheet elements go after the current line with empty lines around them, and no longer replace the selection
- **Language**: the worksheet menu and settings are in English

### Fixed
- **Block formats**: on several lines only the first one was changed, and the space after `#` or `-` was missing
- **Paragraph style "P"**: added text to a heading instead of removing the heading
- **Alignment**: Markdown inside aligned text was not formatted
- **Horizontal line**: could turn the line above into a heading
- **Keyboard focus**: was lost on toolbar buttons whenever the app redrew

## [0.8.3] - 2026-12-28

Diagrams fit the page, typing stays smooth in long documents, and the app loads faster.

### Added
- **Diagrams**: a typing error is shown at the diagram, and you are asked before a broken diagram is exported
- **Page Preview and export**: a warning when a diagram had to be made much smaller to fit the page
- **Loading**: a "Try again" button when a part of the app cannot be loaded

### Changed
- **Speed**: only the parts of the preview that changed are rebuilt. In a 195 KB test document, typing no longer blocks the page for more than 50 ms at a time
- **First load**: diagrams, math, page layout and some windows are loaded when first needed. The download at startup is about a third smaller
- **Style settings**: saved shortly after your last change instead of on every slider step
- **Page break lines**: measured at the width of the paper and labelled "about page 2". After Page Preview they also show the real number of pages

### Fixed
- **Diagrams**: a diagram taller than a page pushed the following text out of the document
- **Diagrams**: a diagram near the end of a page could be cut in two, lose its colors and leave a nearly empty page
- **Diagrams**: every typing error added a "Syntax error" graphic below the app
- **Images**: a very tall image is now limited to the page
- **Page break lines**: they were drawn slightly too high

## [0.8.2] - 2026-12-28

Page Preview and export now share one print process and one stylesheet.

### Added
- **Page Preview**: an "Export PDF" button, the number of pages, and a list of missing images
- **Export**: a warning before printing when images are missing
- **Export**: the print settings are explained until you choose "Do not show again"; the "?" button opens them again
- **Shortcut**: `Ctrl+P` / `Cmd+P` starts the export

### Changed
- **Page Preview**: changing the orientation changes the saved setting, so export uses it. Old pages stay visible while new ones are made
- **Export**: the message is now "Print dialog opened", because the app cannot know whether you saved the file
- **Printing from the browser menu**: prints a hint to use the Export button, not the app

### Fixed
- **Page Preview**: changing a setting while it was rendering could show "Preview failed"
- **Export**: the document was removed 3 seconds after the print dialog opened
- **Task lists**: looked different in Page Preview and the PDF, and bold text or nested tasks were placed in columns
- **Paragraph color**: the setting had no effect
- **Header and footer**: quotes or braces in the text could break the styles of the document
- **Fonts**: names with quotes or backslashes gave invalid styles
- **Colors**: an incomplete or invalid color is marked and not applied

## [0.8.1] - 2026-12-27

Maintenance release. The app works as before.

### Security
- **Dependencies**: updated, `pnpm audit` went from 72 findings to 1. The remaining one is a low-severity KaTeX advisory

### Changed
- **Build**: Vite 6 and Vitest 4.1. Development needs Node.js 22.13 or newer
- **Code**: TypeScript strict mode, and ESLint

### Added
- **Scripts**: `pnpm typecheck`, `pnpm lint` and `pnpm check`
- **GitHub**: automatic checks on pull requests, and weekly dependency updates

### Removed
- Unused files and packages
- The KaTeX copy step in the installation, which is not needed

## [0.8.0] - 2026-12-27

**Before you update:** images and fonts are moved to a new place in the browser. If you go back to an older version afterwards, they are not visible there.

### Added
- **Save status**: "Not saved" with a "Download .md" button and a warning before closing the tab when browser storage is full
- **Preview**: "Preview not updated" when a document could not be processed
- **Error screen**: buttons to download your document, reset style settings and reload
- **Images**: the image window shows the space used, and open tabs stay up to date

### Changed
- **Storage**: images and custom fonts are stored as files in IndexedDB, so large ones no longer hit the local storage limit
- **Fonts**: uploads must be `.ttf`, `.otf`, `.woff` or `.woff2` up to 10 MB, and must be a working font
- **Images**: "Session Images" is now "Images"; uploading several files shows one message

### Fixed
- **Data loss**: "Saved" was shown although saving had failed
- **Images**: large images, and images added in another tab, disappeared after a reload
- **Images**: with `pnpm dev`, stored images could be erased on start
- **Images**: uploading several files at once produced broken image links
- **Settings**: damaged stored settings could keep the app from working
- **Crashes**: errors in the main app showed a blank page
- **Preview**: a slow, older result could replace a newer one

## [0.7.2] - 2026-12-27

### Added
- **Headings**: `[text](#heading)` links jump to the heading
- **Front matter**: a YAML block at the start of a document is no longer printed

### Changed
- **Math**: `$…$` is only math if there is no space just inside the dollars and no digit after the closing one, so `$ x $` is now plain text. Inline math must start and end on the same line
- **Math**: math inside raw HTML blocks such as `<table>` or `<pre>` is no longer rendered
- **Worksheets**: long ruled lines and grids continue on the next page; merged blocks are limited to 500 rows
- **Browsers**: Safari 16.4 or newer is required

### Fixed
- **Formatting**: nested HTML tags, for example text color plus font size from the toolbar, produced broken output
- **Symbols**: `&copy;`, `&amp;` and other named references were shown as code or lost
- **Prices**: text such as `$5 today and $10 tomorrow` turned into math
- **Code**: tags such as `` `<br>` `` disappeared from inline code, and code inside quotes and callouts could be changed
- **Highlights**: `==` inside math, links and tag attributes is left alone
- **Links**: a link directly before an HTML tag pointed to a wrong address
- **Worksheets**: grids are much lighter and faster, and preview and PDF use the same styles
- **Images**: a malformed image link no longer breaks rendering

## [0.7.1] - 2026-12-27

### Security
- **Documents**: a pasted document can no longer run scripts through diagram or math blocks, callout titles, or math in sequence diagram labels
- **Export**: a document title can no longer add HTML to the print page, also when `{doc_name}` is used in a header or footer
- **Dependencies**: updated `mermaid` to 10.9.8 and `dompurify` to 3.5.2
- **Dev server**: only reachable from this computer by default (use `pnpm dev --host` to open it to the network)
- **Hosting**: recommended security headers for nginx in `docs/nginx-security.conf`; they must be added to the web server by hand

### Changed
- **Diagrams**: Mermaid now runs in strict mode, so links and click actions inside diagrams no longer work

### Fixed
- **Callouts**: formatting such as **bold** in titles was lost

## [0.7.0] - 2026-12-27

### Added
- **Style Settings**: "Repeat table header on every page" (Colors tab, Tables section), on by default
- **Tables**: wide tables shrink to fit the page, and column widths stay the same on every page
- **Page Preview / Export**: warning when content may be missing or cut off, and an error message with a retry button when the preview fails
- **Tests**: browser tests for table pagination (`pnpm test:e2e`)

### Changed
- **Tables**: rows taller than a quarter of the page split across pages; shorter rows stay whole
- **Tables**: a heading moves to the next page together with its table
- **Project**: pnpm settings moved from `package.json` to `pnpm-workspace.yaml`

### Fixed
- **Tables**: rows disappeared at page ends in long tables when the header repeated
- **Tables**: a heading was left alone on a page while its table started on the next one
- **Tables**: rows taller than a page, and long tables in quotes or callouts, lost content or gave a blank preview
- **Tables**: merged cells (`rowspan`) shifted other cells into the wrong column
- **Export**: the PagedJS patch was not installed with current pnpm versions, causing blank previews and failed exports
- **Export**: some documents ended with an empty page

## [0.6.8] - 2026-06-25

### Added
- **Image Upload / Manage**: Allow reupload not found images, uses same url/id
- **Editor Toolbar**: impl empty spaces, lines, Karo-Muster for Work Tasks
- **Editor Toolbar**: Added line break
- **Editor Toolbar**: Added Portrait/Landscape dropdown select; also added settings to style settings; default is Portrait


## [0.6.7] - 2026-06-25

### Fixed
- **Style Settings**: Fixed missing fonts

### Added
- **Style Settings**: Added custom font upload support
- **Style Settings**: Reset with custom confirm modal with checkboxes what to reset
- **Editor Toolbar**: Added custom fonts support
- **Editor Toolbar**: Added word wrap toggle button


## [0.6.6] - 2026-06-25

### Fixed
- style settings: color for header/footer, font families, background color of page
- smooth scrolling in split view
- fix content after page break in browser print

### Added
- style settings: add own font families; text color for code, callouts and links
- browser print screen: set default margins=None and deactivate "print headers and footers"


## [0.6.5] - 2026-02-16

### Fixed
- **Page Break**: `<div class="page-break">` now correctly triggers `break-before: page` / `page-break-before: always` in both print preview and PDF export.
- **Preview Modal Blank on First Open**: Fixed the PagedJS render effect not firing on initial modal open — content now renders immediately.
- **Export "item doesn't belong to list" Error**: Fixed PagedJS `Previewer` crash by creating fresh instances and running post-processing before pagination.
- **`==text==` Highlight Syntax**: Added `preprocessMarkdown()` step that converts `==text==` to `<mark>text</mark>` before parsing, enabling the yellow highlight styling.
- **Obsidian Callout Blocks**: `> [!type] Title` syntax now renders as styled callout boxes with icons, colors, and proper structure (note, tip, warning, danger, etc.).
- **Mermaid Diagrams**: Mermaid code blocks are now rendered as interactive SVG diagrams instead of showing as raw code blocks.
- **Rich Text in PDF**: Verified that inline HTML styles (color, font-size, font-family) survive DOMPurify sanitization and render in PDF exports — added callout, mark, and code-label CSS to export styles.

### Added
- **Code Block Language Labels**: Fenced code blocks with a specified language (e.g. ```javascript) now display the language name as an uppercase label above the code block.
- **Page Break Indicator Lines**: New toggle button (ruler icon) in the header to show dotted page-boundary lines in the preview pane with page numbers, helping visually plan PDF page layout. Calculation adapts to Portrait/Landscape orientation.


## [0.6.4] - 2024-02-16

### Fixed

- **PagedJS Export Crashes**: Resolved "item doesn't belong to list" and "nextSibling is null" errors during PDF export. We switched to direct CSS interpolation for `@page` content (avoiding `var()` issues) and now inject styles via Blob URLs for better stability.
- **Preview Orientation Sync**: The preview modal now correctly opens in the orientation selected in the main toolbar, instead of defaulting to portrait.
- **Style Injection**: Improved how dynamic styles are injected into the previewer to prevent parsing errors.


## [0.6.3] - 2024-02-16

### Fixed
- **Critical PDF Export Bug**: Fixed an issue where the print dialog would capture the preview modal UI instead of the document content. Export now correctly targets the generated PDF content.
- **Preview Line Breaks**: Added `white-space: pre-wrap` to preview and print styles, ensuring empty lines and manual breaks are preserved.
- **Preview Orientation**: Added toggle for Portrait/Landscape inside the preview modal.

### Changed
- **UI**: Moved "Page Preview" button from the editor toolbar to the main header (next to Export) for better visibility.


## [0.6.2] - 2024-02-15

### Added
- **Advanced Page Preview**: Integrated `pagedjs` for accurate pagination.
- **Improved PDF Export**: PDF export uses `pagedjs` rendering.
- **Header & Footer**: Custom customization via Style Settings.
- **Synchronized Scrolling**: Sync editor and preview scroll.

### Fixed
- **Toolbar Dropdown Scroll**: Fixed closing on scroll.
- **Page Breaks**: Manual page breaks now working.
- **Import Error**: Resolved `pagedjs` polyfill import issue.

## [0.6.1] - 2024-02-15

### Added
- **Page Preview Modal**: Visualize page breaks.
- **Rich Text Toolbar**: Redesigned toolbar.
- **Portal Dropdowns**: Fixed clipping issues.
