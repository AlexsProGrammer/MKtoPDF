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
import { HelpCircle, Keyboard, Printer, Palette, Link as LinkIcon, Unlink, FileText, Ruler, PanelLeft, FolderOpen, Download } from 'lucide-react';
import clsx from 'clsx';
import { toast } from 'sonner';
import { buildInternalImageUrl, extractMkimgIds, imageAltText, SUPPORTED_IMAGE_MIME_TYPES } from './lib/sessionImages';
import { ConflictDialog } from './components/ConflictDialog';
import { DocumentPanel } from './components/DocumentPanel';
import { DocumentTitle } from './components/DocumentTitle';
import { useDocuments } from './hooks/useDocuments';
import { useDocumentFiles } from './hooks/useDocumentFiles';
import { isModalOpen, useFileDrop } from './hooks/useFileDrop';
import { DOCUMENT_EXTENSIONS } from './lib/documents/files';
import { EXAMPLE_DOCUMENT } from './lib/documents/example';
import type { Workspace } from './lib/documents/workspace';
import { listDocuments } from './lib/storage/documents';
import { isMac, tooltip } from './lib/shortcuts';
import { newId } from './lib/newId';

const imageMarkdown = (images: { id: string; name: string }[]) =>
  images.map(({ id, name }) => `![${imageAltText(name)}](${buildInternalImageUrl(id)})`).join('\n');

const loadStylesModal = () => import('./components/StylesModal').then((m) => m.StylesModal);
const loadPagePreview = () => import('./components/PagePreviewModal').then((m) => m.PagePreviewModal);

const App: React.FC<{ workspace: Workspace }> = ({ workspace }) => {
  const documents = useDocuments(workspace);
  const { active, setContent } = documents;
  const markdownInput = active.content;
  const documentTitle = active.title;
  // A new key gives a new editor, so that undo never crosses documents.
  const editorKey = `${documents.activeId}:${documents.revision}`;
  const [viewMode, setViewMode] = useLocalStorage<ViewMode>('MD_VIEW_MODE', 'split');
  const { styleSettings, setStyleSettings, saveFailed: settingsFailed, fonts, fontRecords, uploadFont, addFonts, removeFont } = useStyleSettings();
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

  const { html: htmlOutput, blocks: htmlBlocks, isProcessing, previewFailed, reportRenderTime } = useMarkdownPreview(markdownInput, documents.activeId);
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
  const { images, imageSources, records: imageRecords, persistent: imagesPersistent, uploadImages, addImages, restoreImage, deleteImage, removeImages } = useImages();
  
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

  const [isDocumentListOpen, setIsDocumentListOpen] = useLocalStorage<boolean>('MD_DOCUMENT_LIST', false);
  const { openFiles, save, downloadAll, restoreBackup } = useDocumentFiles({
    workspace, images: imageRecords, addImages, fonts: fontRecords, addFonts,
    settings: styleSettings, setSettings: setStyleSettings,
  });
  const fileInputRef = useRef<HTMLInputElement>(null);
  const openFileDialog = () => fileInputRef.current?.click();

  // Another document starts at its top.
  useEffect(() => {
    previewRef.current?.scrollTo({ top: 0 });
  }, [documents.activeId]);

  // Counted over all documents, also deleted ones that can still be restored.
  const imageUsage: Record<string, number> = {};
  if (isImageManagerOpen) {
    for (const doc of workspace.allDocuments()) {
      for (const id of extractMkimgIds(doc.content)) imageUsage[id] = (imageUsage[id] ?? 0) + 1;
    }
  }
  const removeUnusedImages = async (ids: string[]) => {
    // Read after the latest changes are in, and with what other tabs have saved.
    await workspace.flush();
    const used = new Set<string>();
    const stored = await listDocuments().catch(() => null);
    if (!stored) return void toast.error('The documents could not be checked, so no image was removed.');
    for (const doc of [...stored, ...workspace.allDocuments()]) {
      for (const id of extractMkimgIds(doc.content)) used.add(id);
    }
    await removeImages(ids.filter((id) => !used.has(id)));
  };

  const insertImages = useCallback((inserted: { id: string; name: string }[]) => {
    if (!inserted.length) return;
    if (!editorView) {
      toast.info('Image uploaded. Open editor to insert markdown.');
      return;
    }

    const state = editorView.state;
    const selection = state.selection.main;
    const insert = imageMarkdown(inserted);

    editorView.dispatch(state.update({
      changes: { from: selection.from, to: selection.to, insert },
      selection: { anchor: selection.from + 2, head: selection.from + 2 + imageAltText(inserted[0].name).length },
    }));
    editorView.focus();
  }, [editorView]);

  const handleUploadFiles = useCallback(
    async (files: File[]) => insertImages(await uploadImages(files)),
    [uploadImages, insertImages]
  );

  /** Pasted and dropped images. Typing can continue while they are saved. */
  const uploadAndInsert = useCallback(async (files: File[], position?: number) => {
    if (!editorView) return void uploadImages(files);
    const documentId = workspace.getSnapshot().activeId;
    const placeholder = `![Uploading...](#upload-${newId()})`;
    const { from, to } = position === undefined ? editorView.state.selection.main : { from: position, to: position };
    editorView.dispatch({
      changes: { from, to, insert: placeholder },
      selection: { anchor: from + placeholder.length },
      userEvent: 'input.paste',
    });

    const insert = imageMarkdown(await uploadImages(files));
    // The editor is gone if another document was opened in the meantime.
    if (!editorView.dom.isConnected) {
      return workspace.updateContent(documentId, (content) => content.replace(placeholder, () => insert));
    }
    const at = editorView.state.doc.toString().indexOf(placeholder);
    if (at >= 0) editorView.dispatch({ changes: { from: at, to: at + placeholder.length, insert } });
  }, [editorView, uploadImages, workspace]);

  const isDraggingFiles = useFileDrop(
    (file) => DOCUMENT_EXTENSIONS.test(file.name),
    (files) => {
      const pictures = files.filter((file) => SUPPORTED_IMAGE_MIME_TYPES.has(file.type));
      const others = files.filter((file) => !pictures.includes(file));
      if (others.length) void openFiles(others);
      if (!pictures.length) return;
      if (viewMode === 'preview') toast.info('Show the editor to insert images.');
      else void uploadAndInsert(pictures);
    },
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

  // Ctrl+P, Ctrl+S and Ctrl+O (Cmd on a Mac) work wherever the focus is, but not in a dialog.
  const shortcuts = useRef<Record<string, () => void>>({});
  shortcuts.current = { p: handleExport, s: () => void save(documents.activeId), o: openFileDialog };
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const key = e.key.toLowerCase();
      if (!Object.hasOwn(shortcuts.current, key) || !(isMac ? e.metaKey : e.ctrlKey) || e.altKey || e.shiftKey) return;
      // The browser would print or save the app itself.
      e.preventDefault();
      // Page Preview is the one window from which exporting makes sense.
      const blocked = isModalOpen() && !(key === 'p' && document.querySelector('[aria-label="Page Preview"][aria-modal]'));
      if (!e.repeat && !blocked) shortcuts.current[key]();
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, []);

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
          usage={imageUsage}
          onRemoveUnused={documents.persistent && imagesPersistent ? removeUnusedImages : undefined}
        />

        {documents.conflict && (
          <ConflictDialog title={documents.conflict.title} onAnswer={documents.resolveConflict} />
        )}
        <input
          ref={fileInputRef}
          type="file"
          multiple
          accept=".md,.markdown,.txt,text/markdown,text/plain"
          aria-label="Markdown files"
          className="hidden"
          onChange={(e) => {
            const files = Array.from(e.target.files ?? []);
            e.target.value = '';
            if (files.length) void openFiles(files);
          }}
        />
        {isDraggingFiles && (
          <div className="fixed inset-0 z-[130] pointer-events-none p-4">
            <div className="h-full flex items-center justify-center rounded-2xl border-4 border-dashed border-blue-500 bg-blue-50/80 text-lg font-semibold text-blue-700">
              Drop Markdown files to open them, or images to insert them
            </div>
          </div>
        )}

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
            <span className="text-xs px-2 py-0.5 rounded-full bg-blue-100 text-blue-800 flex-shrink-0">v0.9.1</span>
            
            <div className="h-6 w-px bg-gray-300 mx-2 flex-shrink-0"></div>
            
            <button
              onClick={() => setIsDocumentListOpen(!isDocumentListOpen)}
              className={clsx(
                "p-1.5 rounded transition-colors flex-shrink-0",
                isDocumentListOpen ? "text-blue-600 bg-blue-50" : "text-gray-500 hover:text-indigo-600 hover:bg-indigo-50"
              )}
              title="Documents"
              aria-pressed={isDocumentListOpen}
            >
              <PanelLeft size={16} />
            </button>
            <DocumentTitle
              key={documents.activeId}
              title={documentTitle}
              onRename={(title) => documents.rename(documents.activeId, title)}
            />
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
              saveFailed={documents.saveFailed || settingsFailed}
              persistent={documents.persistent}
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
              onClick={openFileDialog}
              className="p-1.5 text-gray-500 hover:text-indigo-600 hover:bg-indigo-50 rounded transition-colors"
              title={tooltip('Open file', 'open')}
            >
              <FolderOpen size={16} />
            </button>

            <button
              onClick={() => void save(documents.activeId)}
              className="p-1.5 text-gray-500 hover:text-indigo-600 hover:bg-indigo-50 rounded transition-colors"
              title={tooltip('Save file', 'save')}
            >
              <Download size={16} />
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

          {isDocumentListOpen && (
            <DocumentPanel
              documents={documents.docs}
              activeId={documents.activeId}
              onOpen={documents.open}
              onCreate={() => documents.create()}
              onOpenExample={() => documents.create({ title: 'Example', content: EXAMPLE_DOCUMENT })}
              onOpenFile={openFileDialog}
              onRename={documents.rename}
              onDuplicate={documents.duplicate}
              onDownload={save}
              onDelete={documents.remove}
              onDownloadAll={downloadAll}
              onRestoreBackup={restoreBackup}
              onClose={() => setIsDocumentListOpen(false)}
            />
          )}

          {/* Editor Pane Container */}
          <div className={clsx(
            "h-full border-r border-gray-200 bg-white flex flex-col transition-all duration-300 ease-in-out",
            viewMode === 'preview' ? "hidden" : "block",
            viewMode === 'split' ? "w-1/2 min-w-0" : "w-full min-w-0"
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
                key={editorKey}
                content={markdownInput}
                onChange={setContent}
                onImageFiles={uploadAndInsert}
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
            viewMode === 'split' ? "w-1/2 min-w-0" : "w-full min-w-0"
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
