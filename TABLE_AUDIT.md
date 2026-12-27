# Table Pagination Audit

**Date:** 2026-12-27
**Scope:** table rendering in Page Preview and PDF export, including the uncommitted changes on top of `036451d`
**Status:** analysis only. No application code was changed.

## 1. Summary

The table problems have several independent causes, which is why fixing one kept exposing another.

| Symptom | Main cause | Issue |
|---|---|---|
| Rows disappear in long tables, one per page | The repeated header is inserted *after* the page is laid out and pushes the last row off the page | [T1](#t1) |
| Heading alone at the top, rest of the page empty, table starts on the next page | `break-inside: avoid` on rows, re-enabled in the uncommitted changes | [T2](#t2) |
| Preview is blank or export fails | PagedJS crashes because the `pagedjs` patch is not installed | [T3](#t3), [T4](#t4) |
| Everything after a certain point is gone | PagedJS stops silently when a row does not fit on a page | [T5](#t5) |
| Tables in quotes or callouts, and very wide tables, vanish | Unbreakable containers and horizontal overflow | [T6](#t6), [T7](#t7) |

Three facts about the uncommitted changes matter most:

1. **The `pagedjs` patch is currently not applied.** pnpm 12 ignores the place where it is configured.
2. **The new `createBreakToken` recovery code never runs.** It hooks into an object that does not exist.
3. **The table fill handler never fired in any traced working-tree run**, because the re-enabled CSS rule moves the break to a place the handler does not recognise.

A prototype combining four small changes (section 5) lost no content in the 80-case sweep. Quotes, callouts, wide tables and rowspans need separate fixes.

## 2. How this was tested

The real `PagePreviewModal` and `useExport` code was run in headless Chrome 159. Every row, and in some cases every line, carried a unique ID. An ID counts as **lost** if it is absent from the pages or lies outside the visible page area.

The sweep has 80 documents: different start positions, row counts, row heights and orientations. A document passes if nothing is lost, no page except the last is less than 70% full, and no heading is separated from its table.

| Build | Passed |
|---|---|
| Last commit, `pagedjs` patch installed | 59 / 80 |
| Last commit, unpatched | 58 / 80 |
| Working tree, patch installed | 54 / 80 |
| **Working tree as it is now (unpatched)** | **53 / 80** |
| Prototype from section 5 | 79 / 80 (the one failure is a page 59% full, nothing lost) |

By this measure the uncommitted changes are a small step backwards from the last commit.

Limits: only Chrome was tested, and pages were measured in the DOM rather than in a saved PDF file. Items marked *(code reading)* were not reproduced.

## 3. Issues

### T1
**Critical: the repeated header pushes rows off the page**
`lib/pagedTableHeaderHandler.ts:31`

The header is cloned in `afterPageLayout`, when PagedJS has already filled the page. The extra header height pushes the last row below the page edge, where it is hidden. PagedJS believes the row was placed, so it does not appear on the next page either.

| Table | Rows lost |
|---|---|
| Heading + 60 rows | 2 (R038, R059) |
| Heading + 150 rows + text | 6 |
| Heading + 400 rows | 18, one on every full continuation page |
| 60 rows with a two-line header | 4, two per page |

It can also hide the paragraph after a table. In the 60-row case, R038 starts at 977 px on a page 971 px high. Preview and export are both affected, and so is the last commit.

**Proof:** with the header handler switched off, no rows are lost. Tables without a header are not affected.

**Fix:** insert the header while the page is being laid out, using the PagedJS `renderNode` hook, so its height is counted. This removed the row loss in every case above that was retested.

### T2
**High: heading alone on a page, table starts on the next**
`hooks/useExport.ts:449`, `components/PagePreviewModal.tsx:375`

The uncommitted changes set `break-inside: avoid` on `tbody` and `thead` again. If the first row does not fit below the heading, the whole table moves and the heading stays behind.

| Document | Page 1 filled: last commit | Working tree | Working tree without the rule |
|---|---|---|---|
| Heading + 4 rows of 26 lines | 17% | **10%** | 98% |
| 16 paragraphs + heading + 8 rows of 6 lines | 82% | **75%** | 98% |
| Landscape, 5 rows of 8 lines | 67% | 67% | 97% |

In the first case the last commit leaves the heading and the table header alone; the working tree leaves only the heading.

The rule also disables the fill handler. The break now lands *between* two rows, so the range starts at the `<table>` element. `findTableAnchor` (`lib/pagedTableFillHandler.ts:129`) only recognises a break inside a row or on the whole table, and returns `null`. Removing the handler from the working tree changed none of the 8 cases compared.

**Fix:** remove the rule. Trade-off: a row can then split between two lines across pages. If rows must stay whole, `findTableAnchor` has to handle a break between rows, and rows taller than the free space still need a rule for splitting.

### T3
**Critical: the `pagedjs` patch is not installed**
`package.json`, `pnpm-lock.yaml`, `pnpm-workspace.yaml`

`patches/pagedjs.patch` is configured under `pnpm.patchedDependencies` in `package.json`. The installed pnpm (12.14.0) prints:

> The "pnpm" field in package.json is no longer read by pnpm. The following keys were ignored: "pnpm.overrides", "pnpm.patchedDependencies".

As a result:
- `node_modules/pagedjs/dist/paged.js` contains none of the patch's guards.
- The uncommitted lockfile has lost the patch entry and the two CodeMirror version pins.
- Crashes the patch was written for are back. A landscape page with a heading, 5 two-line rows and two paragraphs gives a blank preview.

**Fix:** move both settings to `pnpm-workspace.yaml`, then reinstall:

```yaml
overrides:
  '@codemirror/state': 6.5.4
  '@codemirror/view': 6.39.14
patchedDependencies:
  pagedjs: patches/pagedjs.patch
```

Tested on a copy: this restores both entries in the lockfile.

### T4
**High: crashes in PagedJS, and a recovery that corrupts pages**

**Cause of the crashes.** Preview and export pass `<div class="prose-preview">` to PagedJS as the content root. PagedJS gives reference IDs to elements *inside* the root but not to the root itself. It therefore cannot find the parent of top-level elements, and adds an empty `<div>` after each of them. When a page break lands on such a div, `createBreakToken` crashes on `null`. The empty divs also hide the heading from PagedJS's "keep heading with next element" logic.

**The patch is not a full solution.** With the patch installed, the crash is replaced by `new BreakToken(container, offset)`, where `container` is a node from the *rendered page* and not from the source. PagedJS then copies page frames into each other. A heading followed by 4 rows of 30 lines gave 31 nested page frames and no table content.

**The new recovery code is dead code.** `useExport.ts:170` and `PagePreviewModal.tsx:119` read `previewer.chunker.layoutMethod`. In PagedJS 0.4.3 that property exists on each `Page`, not on the chunker, so it is `undefined` and the function returns early. Do not simply connect it to the right object: its fallback has the same rendered-node problem and lacks the `equals()` method PagedJS calls.

**Fix:** pass a `DocumentFragment` holding the wrapper's children. This removed the empty divs and the landscape crash.

- **Do not ship this alone.** With the T2 rule still active, headings followed by a tall first row lose the entire table.
- **Zebra striping disappears with it.** The likely reason is that PagedJS evaluates `:nth-of-type` against the source, which no longer contains `.prose-preview`. The `tbody:last-of-type` border rule probably has the same problem. Setting a class on even rows in `normalizeTablesForPagination` avoids both.

### T5
**High: rows taller than a page lose content**

When a row cannot fit, PagedJS logs `Unable to layout item` or `Layout repeated` to the console and then skips content or stops.

| Document | Last commit | Working tree |
|---|---|---|
| Row 4 has 60 lines | 31 lines lost | 31 lines lost |
| Row 1 has 60 lines | 31 lines lost | **blank preview** |
| 4 rows of 34 lines | 20 lines lost | **blank preview** |

**Fix:** the section 5 combination lost nothing in these three cases.

### T6
**High: long tables in quotes and callouts are lost**
`hooks/useExport.ts:485` and `:523`, `components/PagePreviewModal.tsx:391` and `:417`

- **Quote:** 60 rows give a blank preview. The rule `blockquote { page-break-inside: avoid }` asks for something impossible.
- **Callout:** all 40 rows are lost. The likely cause is `overflow: hidden` on `.callout`, which makes browsers treat a box as unbreakable.

Short tables in quotes work. Section 5 does **not** fix this.

**Fix to try:** drop both rules for containers that hold a table. Not tested.

### T7
**High: very wide tables break pagination**

A table with 14 columns of long words and only 10 rows produced 13 almost empty pages, and the last column was missing everywhere. PagedJS treats content past the right edge as overflow and keeps breaking. Section 5 makes this case worse: the whole document disappeared.

**Fix to try:** force tables to fit the page width, for example `overflow-wrap: anywhere` on cells, with a smaller font or `table-layout: fixed` for many columns. Not tested.

### T8
**Medium: rowspans are broken**
`lib/markdownEngine.ts:480`

`normalizeTablesForPagination` puts each row in its own `<tbody>`. A `rowspan` cannot cross a `<tbody>`, so following cells move into the wrong column. This happens on short tables too. It only concerns HTML tables, since Markdown tables have no rowspan.

**Fix:** keep rows connected by a rowspan in the same `<tbody>`.

### T9
**Medium: failures are not shown to the user**

- After a crash the preview is blank but says "Ready to Print" (`PagePreviewModal.tsx:501`). The export shows an error message.
- When PagedJS stops early, neither shows anything, and the PDF is simply incomplete.
- The retry now runs on every `TypeError`, but only adds page breaks before `h2`. Without an `h2` it repeats the same failure.

**Fix:** after pagination, compare the source with the rendered pages and warn if content is missing.

### T10
**Low: smaller points**

- **Extra blank page in export.** The landscape document from T3 exports with an empty second page. The likely cause is the helper element added by `appendPagedJSSentinel`, which only export uses.
- **Nested line breaks.** `normalizeTableCellLineBreaks` only handles `<br>` directly in the cell, not inside `<font>` or `<strong>`. `<br><br>` probably loses its blank line. *(code reading)*
- **Duplicated code.** Table CSS and the PagedJS workarounds exist separately in preview and export and must be kept in sync by hand.

### The "repeat table header" setting does not exist

Header repetition is always on. There is no such option in `lib/styleSettings.ts` or `StylesModal.tsx`; the table settings are four colours. If it was meant to be optional, it still has to be built.

## 4. Review of the uncommitted files

| File | Assessment | Recommendation |
|---|---|---|
| `lib/pagedTableHeaderHandler.ts` | Removing duplicate `data-ref` values is correct, but does not address the row loss | Keep, and move insertion to `renderNode` (T1) |
| `lib/pagedTableFillHandler.ts` | Measuring rows directly is sound, but never runs with the current CSS. The header comment (lines 21–24) still says the CSS rule is not set | Keep, and remove the CSS rule (T2) |
| `hooks/useExport.ts`, `components/PagePreviewModal.tsx` | CSS rule causes T2; recovery code is dead (T4); wider retry is of little use (T9) | Revert the CSS rule and the recovery code |
| `tests/pagedTableRowLoss.test.ts` | Fails. See below | Replace with a browser test |
| `pnpm-lock.yaml` | Records the loss of the patch (T3) | Do not commit; regenerate after fixing T3 |
| `pnpm-workspace.yaml` | Contains placeholders ("set this to true or false") | Fill in, and add the T3 settings |
| `.bashrc`, `.zshrc`, `.gitconfig`, `.mcp.json`, `.vscode` and similar | Empty, read-only files | Do not commit |

**The new test does not test pagination.** Current suite result: 103 passed, 1 failed.

- The second test fails with `document is not defined`, because the file lacks the `@vitest-environment jsdom` line.
- The first test reports success but skips itself: under Vitest the `pagedjs` import comes back empty. This stays true with jsdom enabled.
- jsdom has no layout engine, so it cannot detect any of these bugs. A real browser is needed, for example through Playwright.

## 5. Recommended order

**Step 1: restore the patch (T3).** Without it, results differ between machines.

**Step 2: apply these together.** They depend on each other:
1. Remove `break-inside: avoid` from `tbody` and `thead` (T2).
2. Insert the repeated header in `renderNode` (T1).
3. Pass a `DocumentFragment` to PagedJS (T4), and set striping by class.
4. Delete the dead recovery code (T4).

The prototype covered points 1 to 3 with the patch installed. It did not include the striping replacement.

Header insertion, as used in the prototype:

```ts
renderNode(clone: Node) {
  const el = clone.nodeType === 1 ? (clone as Element) : clone.parentElement;
  const table = el?.closest('table[data-split-from]');
  if (!table || table.querySelector(':scope > thead')) return;

  const ref = table.getAttribute('data-split-from');
  const thead = this.chunker.source
    .querySelector(`[data-ref="${ref}"]`)
    ?.querySelector(':scope > thead');
  if (!thead) return;

  const copy = thead.cloneNode(true) as HTMLElement;
  copy.removeAttribute('data-ref');
  copy.querySelectorAll('[data-ref]').forEach((n) => n.removeAttribute('data-ref'));
  table.insertBefore(copy, table.firstChild);
}
```

**Step 3: add a browser test** that gives every row an ID and checks that each one is visible exactly once. Useful cases: 60 and 400 rows, a tall first row, a landscape page, and a table in a quote.

**Step 4: fix the remaining cases:** wide tables (T7, which step 2 makes worse), quotes and callouts (T6), rowspans (T8), and a warning for missing content (T9).

### Decisions needed

1. **May a row split across two pages?** Allowing it fills pages and handles very tall rows. Forbidding it leaves gaps. This audit recommends allowing it.
2. **Should header repetition be optional?** If so, a setting has to be added.
