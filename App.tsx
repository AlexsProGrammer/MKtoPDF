import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Toaster } from 'sonner';
import { EditorPane } from './components/EditorPane';
import { PreviewPane } from './components/PreviewPane';
import { Toolbar } from './components/Toolbar';
import { ImageManagerModal } from './components/ImageManagerModal';
import { BrokenDiagramsDialog, MissingImagesDialog, PrintHelpDialog } from './components/ExportDialogs';
import { EditorView } from '@codemirror/view';
import { worksheetVars } from './lib/worksheetCss';
import { useExport } from './hooks/useExport';
import { useLazyComponent } from './hooks/useLazyComponent';
import { preloadPrint } from './lib/lazyModules';
import { useLocalStorage } from './hooks/useLocalStorage';
import { useImages } from './hooks/useImages';
import { useStyleSettings } from './hooks/useStyleSettings';
import { useMarkdownPreview } from './hooks/useMarkdownPreview';
import { SaveStatus } from './components/SaveStatus';
import { ShortcutsDialog } from './components/ShortcutsDialog';
import { ViewMode } from './types';
import { HelpCircle, Keyboard, Printer, RefreshCw, Palette, Edit2, Link as LinkIcon, Unlink, FileText, Ruler } from 'lucide-react';
import clsx from 'clsx';
import { toast } from 'sonner';
import { buildInternalImageUrl } from './lib/sessionImages';

const DEFAULT_MARKDOWN = `# Welcome to MKtoPDF

This is **Phase 6**: **Obsidian Features & Styling**.

## ✨ New Features

### Obsidian Callouts
Use \`> [!type] Title\` syntax for beautiful callout blocks:

> [!note] Note
> This is a note callout with useful information.

> [!tip] Pro Tip
> You can use **bold**, *italic*, and \`code\` inside callouts!

> [!warning] Be Careful
> This is a warning. Pay attention to this.

> [!danger] Red Flags
> * Outliers distort Pearson extremely!
> * $r=0$ only means "no *linear* relationship"

> [!success] All Tests Passing
> The application is fully functional.

> [!example] Example
> Here's how you use a code block inside a callout.

> [!question] FAQ
> How do I use callouts? Just start a blockquote with \`[!type]\`!

### Highlight Syntax
Use ==double equals== to highlight text.

### Math & Diagrams
$$
\\sum_{i=0}^n i^2 = \\frac{(n^2+n)(2n+1)}{6}
$$

\`\`\`mermaid
graph TD
    A[Markdown] -->|Worker| B(HTML)
    B -->|DOM| C{Preview}
    C -->|Print| D[PDF]
    
    style A fill:#f9f,stroke:#333,stroke-width:2px
    style D fill:#69f,stroke:#333,stroke-width:2px
\`\`\`

### Task Lists
- [x] Mermaid diagrams
- [x] KaTeX math
- [x] Obsidian callouts
- [x] Style customization
- [ ] More features coming soon!

---

### Tables
| Feature | Status | Notes |
|---------|--------|-------|
| Callouts | ✅ Done | 12+ types |
| Highlights | ✅ Done | ==like this== |
| Style Modal | ✅ Done | Click the palette icon |
`;

const loadStylesModal = () => import('./components/StylesModal').then((m) => m.StylesModal);
const loadPagePreview = () => import('./components/PagePreviewModal').then((m) => m.PagePreviewModal);

const isText = (value: unknown): value is string => typeof value === 'string';

const App: React.FC = () => {
  // Persistence using localStorage
  const [markdownInput, setMarkdownInput, draftFailed] = useLocalStorage<string>('MD_DRAFT_BUFFER', DEFAULT_MARKDOWN, isText);
  const [viewMode, setViewMode] = useLocalStorage<ViewMode>('MD_VIEW_MODE', 'split');
  const [documentTitle, setDocumentTitle, titleFailed] = useLocalStorage<string>('MD_DOC_TITLE', 'Untitled Document', isText);
  const { styleSettings, setStyleSettings, saveFailed: settingsFailed, fonts, uploadFont, removeFont } = useStyleSettings();
  const [isSyncScrollEnabled, setIsSyncScrollEnabled] = useLocalStorage<boolean>('MD_SYNC_SCROLL', true);
  const [wordWrap, setWordWrap] = useLocalStorage<boolean>('MD_WORD_WRAP', false);
  const [showPageBreakLines, setShowPageBreakLines] = useState(false);

  // Inject worksheet CSS custom properties for the live preview
  useEffect(() => {
    const styleId = 'mktopdf-worksheet-vars';
    let el = document.getElementById(styleId) as HTMLStyleElement | null;
    if (!el) {
      el = document.createElement('style');
      el.id = styleId;
      document.head.appendChild(el);
    }
    el.textContent = `:root {${worksheetVars(styleSettings)}}`;
  }, [
    styleSettings.worksheetLineHeightMm,
    styleSettings.worksheetGridSizeMm,
    styleSettings.worksheetLineColor,
    styleSettings.worksheetGridColor,
    styleSettings.worksheetBorderColor,
    styleSettings.worksheetSpaceBorder,
  ]);

  const { html: htmlOutput, blocks: htmlBlocks, isProcessing, previewFailed, reportRenderTime } = useMarkdownPreview(markdownInput);
  // The pages counted by Page Preview, which stay true until the document or its style changes.
  const [counted, setCounted] = useState<{ count: number; html: string; settings: object } | null>(null);
  const reportPageCount = useCallback(
    (count: number, html: string, settings: object) => setCounted({ count, html, settings }),
    []
  );
  const [editorView, setEditorView] = useState<EditorView | null>(null);
  const [formats, setFormats] = useState('{"block":"paragraph","inline":[],"align":null}');
  const [isShortcutsOpen, setIsShortcutsOpen] = useState(false);
  const previewRef = useRef<HTMLDivElement>(null);
  
  // Modal states
  const [isStylesOpen, setIsStylesOpen] = useState(false);
  const [isPagePreviewOpen, setIsPagePreviewOpen] = useState(false);
  const [isImageManagerOpen, setIsImageManagerOpen] = useState(false);
  const StylesModal = useLazyComponent(loadStylesModal, isStylesOpen, setIsStylesOpen, 'Style settings');
  const PagePreviewModal = useLazyComponent(loadPagePreview, isPagePreviewOpen, setIsPagePreviewOpen, 'Page Preview');
  const { images, imageSources, persistent: imagesPersistent, uploadImages, restoreImage, deleteImage } = useImages();
  
  // Title editing state
  const [isEditingTitle, setIsEditingTitle] = useState(false);
  const titleInputRef = useRef<HTMLInputElement>(null);

  const [isPrintHelpHidden, setIsPrintHelpHidden] = useLocalStorage<boolean>('MD_PRINT_HELP_HIDDEN', false);
  const [isPrintHelpOpen, setIsPrintHelpOpen] = useState(false);
  const openImageManager = useCallback(() => setIsImageManagerOpen(true), []);
  const { printPdf, isExporting, prompt: exportPrompt } = useExport({
    needsPrintHelp: !isPrintHelpHidden,
    onOpenImages: openImageManager,
  });

  // Scroll Sync Refs
  //
  // Each flag means "I just called scrollTo() on this pane — the NEXT scroll
  // event on that pane is the programmatic feedback; consume the flag and
  // skip that event."  The flag is cleared BY the feedback event itself, not
  // by a timer or rAF.  This is critical: the browser schedules the feedback
  // scroll event for the frame AFTER the scrollTo() call (because scroll steps
  // already ran for the current frame), so any time-based approach (rAF, short
  // setTimeout) clears the flag too early and lets the feedback through.
  //
  // A 100 ms safety timer clears the flag if scrollTo() turns out to be a
  // no-op (element already at target ⇒ no scroll event ever fires).
  const isEditorSyncingRef = useRef(false);
  const isPreviewSyncingRef = useRef(false);
  const editorSyncTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const previewSyncTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Sync scroll effect
  useEffect(() => {
    if (!isSyncScrollEnabled || viewMode !== 'split' || !editorView || !previewRef.current) return;

    const editorScroller = editorView.scrollDOM;
    const previewScroller = previewRef.current;

    // Called when the PREVIEW scrolls — syncs the editor to match.
    const syncEditorToPreview = () => {
      if (isPreviewSyncingRef.current) {
        // Consume the expected feedback event from our own scrollTo() call.
        isPreviewSyncingRef.current = false;
        if (previewSyncTimerRef.current) { clearTimeout(previewSyncTimerRef.current); previewSyncTimerRef.current = null; }
        return;
      }

      const scrollable = previewScroller.scrollHeight - previewScroller.clientHeight;
      const percentage = scrollable > 0 ? previewScroller.scrollTop / scrollable : 0;
      const targetScrollTop = percentage * (editorScroller.scrollHeight - editorScroller.clientHeight);

      isEditorSyncingRef.current = true;
      if (editorSyncTimerRef.current) clearTimeout(editorSyncTimerRef.current);
      editorSyncTimerRef.current = setTimeout(() => { isEditorSyncingRef.current = false; }, 100);

      editorScroller.scrollTo({ top: targetScrollTop, behavior: 'instant' });
    };

    // Called when the EDITOR scrolls — syncs the preview to match.
    const syncPreviewToEditor = () => {
      if (isEditorSyncingRef.current) {
        // Consume the expected feedback event from our own scrollTo() call.
        isEditorSyncingRef.current = false;
        if (editorSyncTimerRef.current) { clearTimeout(editorSyncTimerRef.current); editorSyncTimerRef.current = null; }
        return;
      }

      const scrollable = editorScroller.scrollHeight - editorScroller.clientHeight;
      const percentage = scrollable > 0 ? editorScroller.scrollTop / scrollable : 0;
      const targetScrollTop = percentage * (previewScroller.scrollHeight - previewScroller.clientHeight);

      isPreviewSyncingRef.current = true;
      if (previewSyncTimerRef.current) clearTimeout(previewSyncTimerRef.current);
      previewSyncTimerRef.current = setTimeout(() => { isPreviewSyncingRef.current = false; }, 100);

      previewScroller.scrollTo({ top: targetScrollTop, behavior: 'instant' });
    };

    editorScroller.addEventListener('scroll', syncPreviewToEditor);
    previewScroller.addEventListener('scroll', syncEditorToPreview);

    return () => {
      editorScroller.removeEventListener('scroll', syncPreviewToEditor);
      previewScroller.removeEventListener('scroll', syncEditorToPreview);
      if (editorSyncTimerRef.current) clearTimeout(editorSyncTimerRef.current);
      if (previewSyncTimerRef.current) clearTimeout(previewSyncTimerRef.current);
    };
  }, [isSyncScrollEnabled, viewMode, editorView]);

  const orientation = styleSettings.orientation ?? 'portrait';

  const insertImages = useCallback((inserted: { id: string; name: string }[]) => {
    if (!inserted.length) return;
    if (!editorView) {
      toast.info('Image uploaded. Open editor to insert markdown.');
      return;
    }

    const state = editorView.state;
    const selection = state.selection.main;
    const altText = (name: string) => name.replace(/\.[^/.]+$/, '') || 'alt text';
    const insert = inserted.map(({ id, name }) => `![${altText(name)}](${buildInternalImageUrl(id)})`).join('\n');

    editorView.dispatch(state.update({
      changes: { from: selection.from, to: selection.to, insert },
      selection: { anchor: selection.from + 2, head: selection.from + 2 + altText(inserted[0].name).length },
    }));
    editorView.focus();
  }, [editorView]);

  const handleUploadFiles = useCallback(
    async (files: File[]) => insertImages(await uploadImages(files)),
    [uploadImages, insertImages]
  );

  const toggleWordWrap = useCallback(() => setWordWrap((v) => !v), [setWordWrap]);

  const handleExport = () => {
    // OLD BUGGY WAY: reading innerHTML from the DOM (which is already processed) causing double-processing
    // NEW FIX: use the raw sanitized HTML from the worker
    printPdf(htmlOutput, orientation, styleSettings, documentTitle, imageSources);
  };

  const setOrientation = useCallback(
    (value: 'portrait' | 'landscape') => setStyleSettings((prev) => ({ ...prev, orientation: value })),
    [setStyleSettings]
  );

  // Ctrl+P (Cmd+P on a Mac) exports instead of printing the app.
  const exportRef = useRef(handleExport);
  exportRef.current = handleExport;
  useEffect(() => {
    const isMac = /Mac|iPhone|iPad/.test(navigator.platform);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() !== 'p' || !(isMac ? e.metaKey : e.ctrlKey) || e.altKey || e.shiftKey) return;
      e.preventDefault();
      if (!e.repeat) exportRef.current();
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, []);

  const handleReset = () => {
    if (confirm("Are you sure you want to reset the document? This cannot be undone.")) {
      setMarkdownInput(DEFAULT_MARKDOWN);
    }
  };

  // Title edit handling
  useEffect(() => {
    if (isEditingTitle && titleInputRef.current) {
      titleInputRef.current.focus();
    }
  }, [isEditingTitle]);

  const handleTitleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setIsEditingTitle(false);
  };

  return (
      <div className="h-screen w-screen flex flex-col bg-gray-50 text-gray-900 font-sans overflow-hidden">
        <Toaster position="bottom-right" richColors />
        
        {/* Modals */}
        {StylesModal && <StylesModal
          isOpen={isStylesOpen}
          onClose={() => setIsStylesOpen(false)}
          settings={styleSettings}
          onSettingsChange={setStyleSettings}
          onUploadFont={uploadFont}
          onRemoveFont={removeFont}
        />}
        {PagePreviewModal && <PagePreviewModal
          isOpen={isPagePreviewOpen}
          onClose={() => setIsPagePreviewOpen(false)}
          onExport={handleExport}
          isExporting={isExporting}
          htmlContent={htmlOutput}
          orientation={orientation}
          onOrientationChange={setOrientation}
          styleSettings={styleSettings}
          imageSources={imageSources}
          docTitle={documentTitle}
          onPageCount={reportPageCount}
        />}
        <ImageManagerModal
          isOpen={isImageManagerOpen}
          onClose={() => setIsImageManagerOpen(false)}
          images={images}
          persistent={imagesPersistent}
          onUploadFiles={handleUploadFiles}
          onInsertImage={(id, name) => insertImages([{ id, name: name ?? '' }])}
          onDeleteImage={deleteImage}
          markdownContent={markdownInput}
          onRestoreImage={restoreImage}
        />

        {exportPrompt?.type === 'missing-images' && (
          <MissingImagesDialog names={exportPrompt.names} onAnswer={exportPrompt.answer} />
        )}
        {exportPrompt?.type === 'broken-diagrams' && (
          <BrokenDiagramsDialog title={exportPrompt.title} onAnswer={exportPrompt.answer} />
        )}
        {exportPrompt?.type === 'print-help' && (
          <PrintHelpDialog
            onClose={() => exportPrompt.answer(false)}
            onContinue={(dontShowAgain) => {
              if (dontShowAgain) setIsPrintHelpHidden(true);
              exportPrompt.answer(true);
            }}
          />
        )}
        {isPrintHelpOpen && <PrintHelpDialog onClose={() => setIsPrintHelpOpen(false)} />}
        {isShortcutsOpen && <ShortcutsDialog onClose={() => setIsShortcutsOpen(false)} />}

        {/* Header */}
        <header className="h-14 bg-white border-b border-gray-200 flex items-center px-4 justify-between shadow-sm z-10 flex-shrink-0">
          <div className="flex items-center gap-2 max-w-[40%]">
            <span className="text-xl font-bold bg-clip-text text-transparent bg-gradient-to-r from-blue-600 to-indigo-600 flex-shrink-0">
              MKtoPDF
            </span>
            <span className="text-xs px-2 py-0.5 rounded-full bg-blue-100 text-blue-800 flex-shrink-0">v0.9.0</span>
            
            <div className="h-6 w-px bg-gray-300 mx-2 flex-shrink-0"></div>
            
            {/* Editable Title */}
            {isEditingTitle ? (
              <form onSubmit={handleTitleSubmit} className="flex-1 min-w-0">
                <input
                  ref={titleInputRef}
                  type="text"
                  value={documentTitle}
                  onChange={(e) => setDocumentTitle(e.target.value)}
                  onBlur={() => setIsEditingTitle(false)}
                  className="w-full px-2 py-1 text-sm font-medium border border-blue-400 rounded focus:outline-none focus:ring-2 focus:ring-blue-100"
                />
              </form>
            ) : (
                <button 
                  onClick={() => setIsEditingTitle(true)}
                  className="group flex items-center gap-2 hover:bg-gray-100 px-2 py-1 rounded transition-colors truncate min-w-0"
                  title="Click to rename"
                >
                  <span className="text-sm font-medium text-gray-700 truncate">{documentTitle}</span>
                  <Edit2 size={12} className="text-gray-400 opacity-0 group-hover:opacity-100 transition-opacity flex-shrink-0" />
                </button>
            )}
          </div>

          <div className="flex bg-gray-100 p-1 rounded-lg">
            {(['editor', 'split', 'preview'] as ViewMode[]).map((mode) => (
              <button
                key={mode}
                onClick={() => setViewMode(mode)}
                className={clsx(
                  "px-3 py-1 text-sm rounded-md transition-all capitalize",
                  viewMode === mode
                    ? "bg-white shadow-sm text-blue-600 font-medium"
                    : "text-gray-500 hover:text-gray-700"
                )}
              >
                {mode}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-3 justify-end">
            <SaveStatus
              saveFailed={draftFailed || titleFailed || settingsFailed}
              isProcessing={isProcessing}
              previewFailed={previewFailed}
              markdown={markdownInput}
              title={documentTitle}
            />

            <div className="h-4 w-px bg-gray-300 mx-1"></div>

            {/* Sync Scroll Button (Only visible in Split mode) */}
            {viewMode === 'split' && (
               <button
                 onClick={() => setIsSyncScrollEnabled(!isSyncScrollEnabled)}
                 className={clsx(
                   "p-1.5 rounded transition-colors",
                   isSyncScrollEnabled 
                     ? "text-blue-600 bg-blue-50" 
                     : "text-gray-400 hover:text-gray-600 hover:bg-gray-100"
                 )}
                 title={isSyncScrollEnabled ? "Sync Scroll On" : "Sync Scroll Off"}
               >
                 {isSyncScrollEnabled ? <LinkIcon size={16} /> : <Unlink size={16} />}
               </button>
            )}

            <button
              onClick={() => setShowPageBreakLines(!showPageBreakLines)}
              className={clsx(
                "p-1.5 rounded transition-colors",
                showPageBreakLines
                  ? "text-indigo-600 bg-indigo-50"
                  : "text-gray-500 hover:text-indigo-600 hover:bg-indigo-50"
              )}
              title={showPageBreakLines ? "Hide Page Break Lines" : "Show Page Break Lines"}
            >
              <Ruler size={16} />
            </button>

            <button
              onClick={() => setIsPagePreviewOpen(true)}
              onPointerEnter={preloadPrint}
              className="p-1.5 text-gray-500 hover:text-indigo-600 hover:bg-indigo-50 rounded transition-colors"
              title="Page Preview"
            >
              <FileText size={16} />
            </button>

            <button
              onClick={() => setIsStylesOpen(true)}
              className="p-1.5 text-gray-500 hover:text-indigo-600 hover:bg-indigo-50 rounded transition-colors"
              title="Style Settings"
            >
              <Palette size={16} />
            </button>

            <button
              onClick={handleReset}
              className="p-1.5 text-gray-500 hover:text-red-600 hover:bg-red-50 rounded transition-colors"
              title="Reset Document"
            >
              <RefreshCw size={16} />
            </button>

            <button
              onClick={() => setIsShortcutsOpen(true)}
              className="p-1.5 text-gray-500 hover:text-indigo-600 hover:bg-indigo-50 rounded transition-colors"
              title="Keyboard shortcuts"
            >
              <Keyboard size={16} />
            </button>

            <button
              onClick={() => setIsPrintHelpOpen(true)}
              className="p-1.5 text-gray-500 hover:text-indigo-600 hover:bg-indigo-50 rounded transition-colors"
              title="Print help"
            >
              <HelpCircle size={16} />
            </button>

            <button
              onClick={handleExport}
              onPointerEnter={preloadPrint}
              disabled={isExporting}
              className="flex items-center gap-2 px-3 py-1.5 bg-blue-600 text-white text-sm font-medium rounded hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors ml-2"
            >
              {isExporting ? (
                <span className="animate-spin text-white">⟳</span>
              ) : (
                <Printer size={16} />
              )}
              <span>Export</span>
            </button>
          </div>
        </header>

        {/* Main Content Area */}
        <main className="flex-1 flex overflow-hidden relative">

          {/* Editor Pane Container */}
          <div className={clsx(
            "h-full border-r border-gray-200 bg-white flex flex-col transition-all duration-300 ease-in-out",
            viewMode === 'preview' ? "hidden" : "block",
            viewMode === 'split' ? "w-1/2" : "w-full"
          )}>
            {/* Toolbar - Only visible in editor/split mode */}
            <Toolbar 
              editorView={editorView}
              formats={formats}
              onOpenImageManager={openImageManager}
              onUploadImages={handleUploadFiles}
              customFonts={fonts}
              onUploadFont={uploadFont}
              wordWrap={wordWrap}
              onToggleWordWrap={toggleWordWrap}
              orientation={orientation}
              onOrientationChange={setOrientation}
            />

            <div className="flex-1 overflow-hidden">
              <EditorPane
                content={markdownInput}
                onChange={setMarkdownInput}
                onEditorMount={setEditorView}
                wordWrap={wordWrap}
                onFormatsChange={setFormats}
              />
            </div>
          </div>

          {/* Preview Pane Container */}
          <div className={clsx(
            "h-full bg-gray-50 transition-all duration-300 ease-in-out",
            viewMode === 'editor' ? "hidden" : "block",
            viewMode === 'split' ? "w-1/2" : "w-full"
          )}>
            {/* Forward ref to get scroll container */}
            <PreviewPane 
                ref={previewRef}
                htmlBlocks={htmlBlocks}
                onRendered={reportRenderTime}
                pageCount={counted?.html === htmlOutput && counted.settings === styleSettings ? counted.count : undefined}
                styleSettings={styleSettings}
                showPageBreakLines={showPageBreakLines}
                orientation={orientation}
                imageSources={imageSources}
            />
          </div>

        </main>
      </div>
  );
};

export default App;
