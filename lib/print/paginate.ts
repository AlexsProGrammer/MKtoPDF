/** Turns document HTML into finished pages. Used by Page Preview and by export. */
import type { Previewer as PreviewerType } from 'pagedjs';
import { fitDiagrams } from '../fitDiagrams';
import { loadDocumentFonts } from '../fontFaces';
import { isLoadError, loadPaged } from '../lazyModules';
import { checkPagination, PaginationReport, registerTableHandlers, toPagedContent } from '../pagedDocument';
import { findBrokenImages, findMissingImages, inlineImageSourcesForExport, replaceInternalImageSources } from '../sessionImages';
import { hasCustomHeaderFooter } from '../headerFooter';
import type { StyleSettings } from '../styleSettings';
import { buildDocumentCss } from './documentCss';
import { getPageGeometry, Orientation } from './geometry';

export interface PaginateInput {
  html: string;
  settings: StyleSettings;
  orientation: Orientation;
  title: string;
  images: Record<string, string>;
  target: HTMLElement;
  isStale?: () => boolean;
}

export interface PaginateResult {
  pageCount: number;
  report: PaginationReport;
  missingImages: string[];
  /** True if a diagram had to be made so small that it is hard to read. */
  tinyDiagrams: boolean;
  brokenDiagrams: number;
  /** CSS created by Paged.js for these pages. */
  css: string;
  destroy(): void;
}

export class StaleRenderError extends Error {
  constructor() {
    super('A newer render replaced this one');
    this.name = 'StaleRenderError';
  }
}

/** Below this scale the text in a diagram can hardly be read. */
const TINY_SCALE = 0.5;
/** Leaves room for the diagram's own spacing. */
const DIAGRAM_SPACING_MM = 15;

/** An invisible place to lay pages out. Paged.js has to measure them, so it is part of the page. */
export function createRenderTarget(settings: StyleSettings, orientation: Orientation): HTMLDivElement {
  const geometry = getPageGeometry(orientation, hasCustomHeaderFooter(settings));
  const target = document.createElement('div');
  target.setAttribute('aria-hidden', 'true');
  target.setAttribute('data-render-target', '');
  Object.assign(target.style, {
    // Not moved off screen: Paged.js takes anything to the right of the page as overflow, and
    // elements without a box, such as the styles inside a diagram, are at position 0.
    position: 'fixed',
    left: '0',
    top: '0',
    zIndex: '-1',
    width: `${geometry.contentWidthMm}mm`,
    minHeight: `${geometry.contentHeightMm}mm`,
    pointerEvents: 'none',
    opacity: '0',
  });
  document.body.appendChild(target);
  return target;
}

// Only one render at a time: Paged.js shares handlers and styles, and rendering
// switches off ResizeObserver for the whole page.
let queue: Promise<unknown> = Promise.resolve();

export function paginate(input: PaginateInput): Promise<PaginateResult> {
  const result = queue.then(() => render(input));
  queue = result.catch(() => undefined);
  return result;
}

function destroyPreviewer(previewer: PreviewerType) {
  for (const part of [previewer.chunker, previewer.polisher]) {
    try {
      part?.destroy?.();
    } catch {
      // A previewer that failed early has nothing to remove.
    }
  }
}

async function withoutResizeObserver<T>(run: () => Promise<T>): Promise<T> {
  const original = globalThis.ResizeObserver;
  try {
    (globalThis as any).ResizeObserver = undefined;
    return await run();
  } finally {
    globalThis.ResizeObserver = original;
  }
}

/** Paged.js can lose a horizontal line at the end of a page, so lines become blocks. */
function replaceHrsForPagedJS(container: HTMLElement) {
  for (const hr of Array.from(container.querySelectorAll('hr:not(.print-page-break)'))) {
    const replacement = document.createElement('div');
    replacement.className = 'md-hr-block';
    replacement.setAttribute('aria-hidden', 'true');
    const inner = document.createElement('span');
    inner.className = 'md-hr-inner';
    inner.textContent = '\u00A0';
    replacement.appendChild(inner);
    hr.replaceWith(replacement);
  }
}

function applyRetryPageBreaks(container: HTMLElement) {
  for (const heading of Array.from(container.querySelectorAll('h2'))) {
    heading.style.breakBefore = 'page';
    heading.style.pageBreakBefore = 'always';
  }
}

async function render({ html, settings, orientation, title, images, target, isStale }: PaginateInput): Promise<PaginateResult> {
  const checkStale = () => {
    if (isStale?.()) throw new StaleRenderError();
  };
  checkStale();

  // Loaded late, so that importing this module does not load Mermaid and Paged.js.
  const { postProcessHtml } = await import('../markdownEngine');
  const { Previewer } = await loadPaged();
  await registerTableHandlers();

  const content = document.createElement('div');
  content.innerHTML = html;
  let missingImages: string[] = [];
  let tinyDiagrams = false;
  let brokenDiagrams = 0;
  const geometry = getPageGeometry(orientation, hasCustomHeaderFooter(settings));
  try {
    await postProcessHtml(content, settings);
    const blocked = Array.from(content.querySelectorAll('[data-blocked-remote]'), (el) => el.getAttribute('data-blocked-remote')!);
    // Page breaks depend on the fonts, and `document.fonts.ready` does not load unused ones.
    const marginText = [settings.headerLeft, settings.headerCenter, settings.headerRight,
      settings.footerLeft, settings.footerCenter, settings.footerRight, title, '0123456789'].join(' ');
    await loadDocumentFonts(document.fonts, `${content.textContent} ${marginText}`, !!content.querySelector('.katex'));
    tinyDiagrams = fitDiagrams(content, geometry.contentWidthMm, geometry.contentHeightMm - DIAGRAM_SPACING_MM) < TINY_SCALE;
    missingImages = [...blocked, ...findMissingImages(content, images)];
    const notes = content.querySelectorAll('.diagram-error');
    brokenDiagrams = notes.length;
    notes.forEach((note) => note.remove());
    replaceInternalImageSources(content, images);
    await inlineImageSourcesForExport(content, images);
    missingImages.push(...(await findBrokenImages(content)));
  } catch (error) {
    // Pages without their diagrams or formulas must not be printed.
    if (isLoadError(error)) throw error;
    console.warn('Post-processing warning:', error);
  }
  replaceHrsForPagedJS(content);
  checkStale();

  const stylesUrl = URL.createObjectURL(new Blob([buildDocumentCss(settings, orientation, title)], { type: 'text/css' }));
  let previewer: PreviewerType | undefined;
  let finished = false;

  const layOut = async (wrapper: HTMLElement) => {
    const current: PreviewerType = new Previewer();
    previewer = current;
    // Stops an outdated render at its next page. The queue waits until it has ended.
    current.chunker.hooks.beforePageLayout.register(checkStale);
    await withoutResizeObserver(() => current.preview(toPagedContent(wrapper), [stylesUrl], target));
  };

  try {
    try {
      await layOut(content.cloneNode(true) as HTMLElement);
    } catch (error) {
      checkStale();
      if (!(error instanceof TypeError)) throw error;
      console.warn('Page layout failed, trying again with forced page breaks:', error);
      destroyPreviewer(previewer!);
      target.innerHTML = '';
      const retry = content.cloneNode(true) as HTMLElement;
      applyRetryPageBreaks(retry);
      await layOut(retry);
    }
    checkStale();

    const done = previewer!;
    const pageCount = target.querySelectorAll('.pagedjs_page').length;
    if (!pageCount) throw new Error('No printable pages were generated');
    // Must run while the pages are in the live DOM, so they can be measured.
    const report = checkPagination(done.chunker.source, target);
    if (report.missing > 0 || report.clipped > 0) {
      console.warn('Content may be missing or cut off', report);
    }
    const css = (done.polisher.inserted as HTMLStyleElement[]).map((style) => style.textContent ?? '').join('\n');
    finished = true;
    return { pageCount, report, missingImages, tinyDiagrams, brokenDiagrams, css, destroy: () => destroyPreviewer(done) };
  } finally {
    URL.revokeObjectURL(stylesUrl);
    if (!finished && previewer) destroyPreviewer(previewer);
  }
}

export const TINY_DIAGRAM_MESSAGE = 'A diagram was made much smaller to fit the page. Try another direction or split it.';

export const brokenDiagramsTitle = (count: number) => (count === 1 ? '1 diagram is broken' : `${count} diagrams are broken`);

export const isIncomplete = (report: PaginationReport) => report.missing > 0 || report.clipped > 0;
