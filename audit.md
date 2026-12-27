# MKtoPDF Audit

Version 0.7.0, commit `2e686ee`, 27 December 2026

## Summary

| Severity | Count | Meaning |
|---|---|---|
| Critical | 3 | Security hole, lost work, or a main feature producing broken output |
| High | 12 | Common use gives a wrong result, or the app is unusable on some devices |
| Medium | 18 | Limited impact, rarer situations, or maintenance risk |
| UI/UX and quality of life | 20 | Improvements, not bugs |

**Fix these first:**

1. **C2, nested HTML.** One faulty function breaks ruled lines, grids and combined toolbar formatting.
2. **C1, script injection.** A pasted document can run code in the app.
3. **C3, silent data loss.** The app says "Saved" when saving has failed.
4. **H1 and H2.** Small fixes for `&copy;`-style characters and the breaking page preview.

### How this was checked

- All source files were read, except the bundled Paged.js copy.
- The production build was run in desktop Chrome with scripted tests, including phone and tablet screen sizes.
- Existing tests: 92 of 92 unit tests and 47 of 47 browser tests pass. None of them cover the problems below.
- **[Reproduced]** means the problem was seen happening. **[From code]** means it was found by reading and not triggered.
- **Not tested:** Safari, Firefox, real phones or tablets, and the real print dialog.

---

## Critical

### C1. A pasted document can run scripts in the app [Reproduced]

Markdown from someone else can run JavaScript as soon as it is previewed. That script can read the draft, images and settings in local storage and send them away. The draft is saved, so it runs again on every visit.

**Route 1: Mermaid and math blocks skip the sanitizer.** `sanitizeHtml` cuts these blocks out, cleans the rest, then puts them back uncleaned ([lib/markdownEngine.ts:75-96](lib/markdownEngine.ts#L75-L96)). This runs code:

```html
<pre><code class="language-mermaid"><img src=x onerror="alert(1)"></code></pre>
```

**Route 2: callout titles.** The title is read as plain text and inserted as HTML ([lib/markdownEngine.ts:227-230](lib/markdownEngine.ts#L227-L230)). This runs code:

```markdown
> [!note] `<img src=x onerror="alert(1)">`
```

**Route 3: document title on export.** The title goes into the print page unescaped ([hooks/useExport.ts:613](hooks/useExport.ts#L613)). This is less serious, because users type their own title.

**Related:** Mermaid runs with `securityLevel: 'loose'` ([lib/markdownEngine.ts:42](lib/markdownEngine.ts#L42)). `javascript:` links in diagrams stay in the preview.

**Fix**
- Put only the block's *text* back, using `textContent` or by escaping `<`, `>` and `&`.
- Set callout titles with `textContent`, or move the already sanitized nodes.
- Set the export title with `doc.title = title`.
- Set Mermaid to `securityLevel: 'strict'`.
- Add each example above as a unit test.

### C2. Nested HTML is corrupted, which breaks worksheets and combined formatting [Reproduced]

`extractAndProtectHtml` replaces the inner tag first, then the outer tag using its old text and position ([lib/markdownPreprocess.ts:243-251](lib/markdownPreprocess.ts#L243-L251)). Text gets lost, duplicated or replaced by internal markers.

| Input | Result |
|---|---|
| `:::lines[5]:::` or `:::lines[20]:::` | 1 row, followed by loose code such as `r, #aaaaaa);">` in the PDF |
| `:::grid[5]:::` (toolbar default) | Broken in the live preview, "Preview failed" in Page Preview, no print document from Export |
| Text color, then font size from the toolbar | `hello worldHTMLCLOSE0000001` |
| `<div><b>a</b></div> tail` | `<div><b>a</b></div>a</b></div> tail` |

With ruled lines, Page Preview still says "Ready to Print".

**Fix**
- Replace each opening and closing tag separately, from right to left, instead of replacing whole pairs.
- Match a closing tag to the *nearest* opening tag. `findIndex` on line 183 picks the outermost one.
- Insert worksheet HTML after Markdown parsing, so it never goes through this function.
- Add tests that extract and restore nested tags and every worksheet type.

### C3. Work is lost without warning when browser storage is full [Reproduced]

Draft, images, fonts and settings share about 5 million characters of local storage. When it is full, saving fails with only a console message ([hooks/useLocalStorage.ts:35-37](hooks/useLocalStorage.ts#L35-L37), [App.tsx:423-425](App.tsx#L423-L425)). The header still shows "Saved", because that label only means parsing has finished ([App.tsx:550-556](App.tsx#L550-L556)).

- With two 1.85 MB photos loaded, a 90,000-character insert was not saved. The label still said "Saved".
- With storage full, newly typed text was gone after a reload.
- With two 2.2 MB images, both showed "Uploaded", but only one survived a reload.
- A 5 MB font appeared in the list but was never saved. Later style changes then fail to save too.
- The upload limit is 5 MB per image, but an image that size can never fit once encoded.

**Fix**
- Move images and fonts to IndexedDB and keep only text and small settings in local storage.
- Return success or failure from `setValue`, and show "Not saved" with a clear message on failure.
- Offer to download the draft as a `.md` file when saving fails.

---

## High

### H1. Special characters such as `&copy;` print as code [Reproduced]

`AT&amp;T &copy; 2026` appears as exactly that, instead of `AT&T © 2026`. `&nbsp;`, `&mdash;` and `&lt;` are also affected.

The worker uses a fake `document` that always returns empty text ([workers/markdown.worker.ts:7-14](workers/markdown.worker.ts#L7-L14)). The decoding library then treats every named character as invalid.

**Fix:** Point `decode-named-character-reference` to its non-browser `index.js` with a Vite alias, then remove the fake `document`.

### H2. Changing orientation while Page Preview renders breaks it [Reproduced]

Clicking "Landscape" once during rendering gave "Preview failed", or two sets of pages with a spinner still running after 9 seconds. It happened in all four tests with 30 or 80 sections. A 30-section document takes about 5 seconds to render, so this is easy to hit.

Two renders share one container, and an outdated render destroys the *new* one ([components/PagePreviewModal.tsx:415-418](components/PagePreviewModal.tsx#L415-L418)). Nothing checks for a newer render between post-processing and pagination.

**Fix:** Give each render its own container and previewer. Check the run ID after every `await`, and only clean up what that run created. Alternatively, disable the switch while rendering.

### H3. Export cannot be reached on phones and tablets [Reproduced at simulated sizes]

- **375 px:** Export, Page Preview, Style Settings, Reset, Sync Scroll and Page Lines are off screen. The view switch overlaps the version badge.
- **768 px:** Export and Reset are off screen.
- The page cannot scroll sideways, so these buttons are unreachable ([App.tsx:468](App.tsx#L468), [App.tsx:499](App.tsx#L499)).
- On a phone the toolbar is 329 px high, half of a 667 px screen, and split view leaves two very narrow columns.
- The previewed page is 794 px wide on a 375 px screen, with no zoom, and its left side is cut off.

**Fix:** Below about 900 px, move secondary actions into a menu and always show Export. Use tabs instead of split view, make the toolbar a single scrolling row, and scale the page preview to fit.

### H4. Prices with dollar signs turn into math [Reproduced]

`Costs $5 today and $10 tomorrow.` shows "5 today and" as a formula. The parser accepts single `$`, and KaTeX then searches the text for `$` again ([lib/markdownEngine.ts:130-138](lib/markdownEngine.ts#L130-L138)).

**Fix:** Remove the second KaTeX search. Accept `$...$` only when there is no space just inside the signs and no digit follows the closing one, as Obsidian and Pandoc do.

### H5. HTML tags shown as inline code disappear [Reproduced]

`` `<br>` `` gives an empty code box, and `` `<b>bold</b>` `` shows bold text instead of the tags. Tag extraction skips code *blocks* but not inline code ([lib/markdownPreprocess.ts:256-291](lib/markdownPreprocess.ts#L256-L291)).

**Fix:** Skip text between backticks, as `replaceHighlightsOutsideInlineCode` already does.

### H6. Toolbar buttons produce wrong Markdown for selected text [Reproduced]

| Action on two selected lines | Result |
|---|---|
| Heading 1 | `#first line`, second line unchanged (not a heading) |
| Bulleted list | `-first line`, second line unchanged (not a list) |
| Task list | `- [ ]first line`, second line unchanged |
| Bold, clicked twice | `****text****` instead of removing bold |
| Paragraph style "P" on `# head` | `# headtext` |

Cause: selected text always takes the inline path without a space ([components/Toolbar.tsx:147-158](components/Toolbar.tsx#L147-L158)).

**Fix:** Apply block formats to every selected line with a space, replace existing prefixes, and make inline formats toggle.

### H7. Tall diagrams push the following text out of the document [Reproduced]

A top-down Mermaid chart with 25 nodes produced 5 pages, and the text after it was on none of them. A warning appears, but it only says some content "may not fit".

**Fix:** Limit diagrams to the page area with `max-height` and `max-width`, keeping proportions. Do the same for tall images. Say in the warning that content is missing.

### H8. Every diagram typing error adds an error graphic below the app [Reproduced]

Each failed render leaves a "Syntax error in text" bomb graphic in the page. After three keystrokes the page had grown from 900 to 1335 px and could be scrolled. While typing a diagram almost every step is invalid, so they pile up until reload.

**Fix:** Call `mermaid.parse()` first. On failure, remove the leftover `#d<id>` element in the `catch` block ([lib/markdownEngine.ts:299-302](lib/markdownEngine.ts#L299-L302)) and show a short error at the diagram.

### H9. Export removes the print document after 3 seconds [Timing reproduced, effect not tested]

The hidden print frame is deleted 3 seconds after `print()` returns ([hooks/useExport.ts:663-666](hooks/useExport.ts#L663-L666)). Where `print()` does not wait for the dialog, which is common on mobile, the document can vanish while the dialog is open. "Export completed" also appears if the user cancels.

**Fix:** Clean up on the `afterprint` event with a long fallback, or just before the next export. Change the message to "Print dialog opened". Test on iOS Safari, Android Chrome and Firefox.

### H10. The privacy, offline and font promises are not met [Reproduced]

The README says "No external CDNs required" and "Offline Ready".

- Each visit loads the code color stylesheet from Cloudflare, without an integrity check ([index.html:10-13](index.html#L10-L13)). Offline, code has no colors.
- Remote images in a document load automatically, which tells their server that the document was opened.
- "Inter" and "Fira Code" are offered as fonts but not included. Without them installed, another font is used, so line and page breaks differ between devices.
- There is no service worker, so the app does not open offline.

**Fix:** Import the highlight.js style from npm, bundle both fonts, and ask before loading remote images. Add a service worker or change the README.

### H11. Outdated packages with known security problems [Reproduced with `pnpm audit`]

`pnpm audit` lists 104 advisories: 2 critical, 27 high, 58 moderate, 17 low. Most affect only development tools. These matter most:

| Package | Installed | Why it matters | Update to |
|---|---|---|---|
| mermaid | 10.9.0 | Ships to users, processes document content | 10.9.8 or newer |
| dompurify | 3.3.1 | Ships to users, is the main protection against scripts | 3.5.0 or newer |
| vite | 5.4.21 | Critical: remote code execution when the dev server is on the network | 6.4.6 or newer |
| vitest | 4.0.18 | Critical, but only when its UI server runs | 4.1.0 or newer |

The Vite problem applies directly, because the dev server listens on all network interfaces ([vite.config.ts:11](vite.config.ts#L11)).

**Fix:** Change `host` to `127.0.0.1` now, update these packages, and run `pnpm audit` regularly.

### H12. An app crash can lock users out of their draft [From code]

`ErrorBoundary` is rendered *inside* `App`, so it cannot catch errors from `App` itself, and those give a blank page ([App.tsx:467](App.tsx#L467)). Its only option is "Reload". If the saved draft or settings cause the crash, reloading crashes again.

**Fix:** Wrap `<App />` in [index.tsx](index.tsx). Add "Download my draft" and "Reset settings" to the error screen, and validate stored settings on load.

---

## Medium

### Output and engine

**M1. Header or footer text can remove all PDF styling [Reproduced].** The header `a}b;"{c` removed the header and the document styles. Header text is put into CSS unescaped ([lib/styleSettings.ts:182-187](lib/styleSettings.ts#L182-L187)).
*Fix:* Delete these six `--md-header-*` and `--md-footer-*` variables, as `buildPageRules` already escapes the text correctly. Escape font names in `buildFontFaceRules` too.

**M2. The PDF does not match the live preview [Reproduced].** Task lists have styled checkboxes in the preview, but bullets plus default checkboxes in Page Preview. The same styles exist in three separate copies: `index.html`, `useExport.ts` and `PagePreviewModal.tsx`.
*Fix:* Keep one shared stylesheet and one shared pagination function.

**M3. Page break lines can be far off [Reproduced].** In a 900 px window the lines implied 15 pages, but the document has 10. They are calculated from the preview's width, not the paper's ([components/PreviewPane.tsx:63-112](components/PreviewPane.tsx#L63-L112)).
*Fix:* Measure at paper width, or label the lines as approximate.

**M4. "Paragraph Color" does nothing [Reproduced].** `--md-p-color` is set but never used.
*Fix:* Use it in the `p` rules or remove the setting.

**M5. Links to headings do not work [Reproduced].** Headings have no IDs, so `[link](#title)` and tables of contents go nowhere.
*Fix:* Add `rehype-slug`.

**M6. Obsidian front matter appears as a heading [Reproduced].** `title:` and `tags:` at the top of a note print as a large heading.
*Fix:* Add `remark-frontmatter` and hide the block. The title could fill the document name.

**M7. One malformed image link stops image loading [Reproduced].** `![a](mkimg://%E0%A4%A)` throws an unhandled error, so later images in the document are not loaded ([lib/sessionImages.ts:64](lib/sessionImages.ts#L64)).
*Fix:* Catch the `decodeURIComponent` error and return `null`.

**M8. Missing images are exported without warning [From code].** The pagination check counts text only, so a PDF with broken images still reports success.
*Fix:* Warn before export and list the missing images.

**M9. Parsing errors are hidden [From code].** If the worker fails, the preview stays outdated and the header says "Saved". The fallback also uses the text from when the page was opened ([App.tsx:285-296](App.tsx#L285-L296)).
*Fix:* Show an error, and read the current text from a ref.

### Data and performance

**M10. Two open tabs can delete each other's images [From code].** Text syncs between tabs, but images do not. The next image change in one tab overwrites the other tab's images.
*Fix:* Solved by saving each image separately in IndexedDB (see C3).

**M11. Images disappear on reload in development [Reproduced with `pnpm dev`].** On start, an empty list is saved before the stored images load ([App.tsx:407-426](App.tsx#L407-L426)). React's StrictMode then reads that empty list. Production keeps the images.
*Fix:* Load images in the `useState` initializer, or skip saving until loading is done.

**M12. The whole preview is rebuilt on every change [Reproduced].** In a 195 KB document, 5 keystrokes blocked the page for 1.3 seconds in total, up to 192 ms at once. A 19 KB document had no delay. Each slider or color step also rebuilds everything, including diagrams, and saves all settings with embedded fonts.
*Fix:* Cache diagrams by source text, apply colors and sizes through CSS variables only, and delay saving settings.

**M13. Large grids create too many elements [Reproduced].** `:::grid[200]:::` creates about 20,000 elements, and consecutive grids are merged without a limit.
*Fix:* Draw grids as one SVG and limit the merged size.

**M14. The first download is large [Reproduced].** The main file is 1.97 MB (556 KB compressed). Mermaid, KaTeX and Paged.js load even when unused.
*Fix:* Load Mermaid when a diagram appears, and Paged.js when preview or export opens.

### Security and project

**M15. No Content Security Policy [Reproduced on the live site].** The live site sends none of the usual security headers.
*Fix:* In nginx, add a policy that blocks inline scripts, plus `X-Content-Type-Options`, `Referrer-Policy` and `frame-ancestors`. This would limit the damage from bugs like C1.

**M16. Type checking is not working [Reproduced].** `tsc` reports 5 errors, `@types/react` is missing, and strict mode is off. There is no typecheck script, linter or CI.
*Fix:* Add `@types/react`, fix the errors, add a `typecheck` script, then run typecheck, tests, build and audit in GitHub Actions.

**M17. The license is contradictory [Reproduced].** The README says MIT, but `LICENSE` contains GPL version 3.
*Fix:* Decide which applies and correct the other.

**M18. Leftover files and packages [Reproduced].**
- `lib/paged.polyfill.js` (33,251 lines) is unused.
- `rehype-katex` is unused, and `@testing-library/react` is listed twice.
- Empty files such as `.bashrc`, `.gitconfig`, `.mcp.json` and `.claude/agents` are committed.
- `loadEnv` in `vite.config.ts` is unused.

*Fix:* Remove them.

---

## UI/UX and quality of life

### Most useful

1. **Open and save `.md` files.** Neither is possible today. Support drag and drop and `Ctrl+S`.
2. **Several documents.** There is one draft, so starting something new means overwriting it.
3. **Paste and drop images.** Pasting an image into the editor does nothing.
4. **Keyboard shortcuts.** `Ctrl+B` does nothing. Add bold, italic, link and export, and show the shortcuts in tooltips.
5. **Export from Page Preview.** It says "Ready to Print" but offers only "Close" and "Done", which do the same thing.
6. **Keep the chosen orientation.** Switching to landscape in Page Preview does not affect the export.
7. **Handle `Ctrl+P`.** It prints one page showing the app itself. Start the export instead.

### Accessibility

8. **Dialogs.** None close with `Esc`, take keyboard focus or identify themselves as dialogs to screen readers.
9. **Toolbar focus.** Buttons are recreated on every update, so keyboard focus is lost. Move `IconButton` and `DropdownButton` out of the `Toolbar` component ([components/Toolbar.tsx:339-379](components/Toolbar.tsx#L339-L379)).
10. **Labels.** Connect the labels in Style Settings to their inputs and add `aria-label` to icon buttons. Icons currently rely on tooltips, which do not work on touch screens.
11. **Button size.** 9 of 10 header buttons are less than 32 px high. Aim for 44 px on touch screens.

### Clarity

12. **Reset.** It replaces the document with the demo text. Offer "New empty document" and an undo option.
13. **Image window text.** It says "Stored in memory only. Cleared on refresh", but images are saved.
14. **Similar icons.** "Image" inserts sample text while "Upload" opens the image window. Combine them.
15. **Print instructions.** The recommended print settings are only in the README. Show them at the first export.
16. **Mixed languages.** "Leerer Platz", "Zeilen" and "Karo-Muster" appear in an English interface. Choose one language or add a language switch.
17. **Dates.** `{date}` always uses the US format. Use the browser's language or offer a choice.

### Extra features

18. **Paper options.** Add Letter and A5, and adjustable margins. Only A4 with fixed margins is available.
19. **Dark mode and style presets.** Include saving and sharing your own presets.
20. **Page Preview tools.** Add zoom, page numbers and a jump-to-page field, plus a word count in the editor.

---

## Suggested order

| Step | Items | Reason |
|---|---|---|
| 1 | C1, C2, H1, H5, dev server `host` (H11) | Contained changes that remove the worst problems |
| 2 | C3, H12, M10, M11 | Protect users' work; all concern storage and recovery |
| 3 | H2, H7, H8, H9, M1, M2, M8 | Make preview and export reliable; the shared stylesheet makes the rest easier |
| 4 | H4, H6, M4 to M7 | Correct everyday writing |
| 5 | H3, accessibility items | Phones, tablets and keyboard use |
| 6 | H10, H11, M12 to M18 | Privacy promises, updates, speed, automated checks |
| 7 | Remaining items | New features |

## Checked and found fine

- Memory stays stable: 9 MB before and 11 MB after five page previews, with no leftover pages or styles.
- Ordinary unsafe HTML, such as `<script>` or `<img onerror>`, is removed correctly.
- Long tables, repeated headers and merged cells paginate correctly.
- Text typed in two open tabs stays in sync.
