/** Opens the print dialog for finished pages and cleans up afterwards. */
import { loadDocumentFonts } from '../fontFaces';
import { buildFrameDocument, FrameInput } from './frameDocument';

/** Some mobile browsers report "afterprint" while the print dialog is still open. */
const KEEP_AFTER_PRINT_MS = 60_000;
const IMAGE_WAIT_MS = 5000;

let current: { frame: HTMLIFrameElement; timer?: ReturnType<typeof setTimeout> } | null = null;

export function removePrintFrame() {
  if (!current) return;
  clearTimeout(current.timer);
  current.frame.remove();
  current = null;
}

async function waitUntilReady(view: Window, doc: Document): Promise<void> {
  // The frame has font faces of its own, which are only loaded when asked for.
  await loadDocumentFonts(doc.fonts, doc.body.textContent ?? '', !!doc.querySelector('.katex'));
  await doc.fonts?.ready.catch(() => undefined);
  await Promise.race([
    Promise.all(Array.from(doc.images, (img) => img.decode().catch(() => undefined))),
    new Promise((resolve) => setTimeout(resolve, IMAGE_WAIT_MS)),
  ]);
  for (let i = 0; i < 2; i++) {
    await new Promise((resolve) => view.requestAnimationFrame(resolve));
  }
}

export interface PrintResult {
  /** False if the browser refused to open the print dialog. */
  printed: boolean;
  /** For when it did. Call from a click, or the browser blocks the new window. */
  openInNewTab(): void;
}

export async function printPages(input: FrameInput & { title: string }): Promise<PrintResult> {
  removePrintFrame();

  const html = await buildFrameDocument(input, 'print');
  const frame = document.createElement('iframe');
  frame.setAttribute('data-print-frame', '');
  frame.setAttribute('aria-hidden', 'true');
  frame.tabIndex = -1;
  Object.assign(frame.style, {
    position: 'fixed', right: '0', bottom: '0', width: '1280px', height: '900px',
    border: 'none', opacity: '0', pointerEvents: 'none', visibility: 'hidden',
  });
  // `srcdoc`, not `document.write`: only then does the frame get fonts without a connection.
  frame.srcdoc = html;
  const loaded = new Promise((resolve) => frame.addEventListener('load', resolve, { once: true }));
  document.body.appendChild(frame);
  const mine: NonNullable<typeof current> = { frame };
  current = mine;

  await loaded;
  // A newer export has taken this frame away.
  if (current !== mine) return { printed: true, openInNewTab: () => undefined };

  const view = frame.contentWindow;
  const doc = view?.document;
  if (!view || !doc) {
    removePrintFrame();
    throw new Error('Could not access the print frame');
  }
  // Set as text, never as markup. Browsers suggest it as the PDF file name.
  doc.title = input.title;

  await waitUntilReady(view, doc);
  view.addEventListener('afterprint', () => {
    clearTimeout(mine.timer);
    mine.timer = setTimeout(() => {
      if (current === mine) removePrintFrame();
    }, KEEP_AFTER_PRINT_MS);
  });

  const openInNewTab = () => {
    const tab = window.open('', '_blank');
    if (!tab) return;
    tab.document.write(html);
    tab.document.close();
    tab.document.title = input.title;
    tab.focus();
    tab.print();
  };

  try {
    view.focus();
    view.print();
    return { printed: true, openInNewTab };
  } catch (error) {
    console.warn('Print failed:', error);
    return { printed: false, openInNewTab };
  }
}
