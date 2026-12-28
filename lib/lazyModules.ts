/** Large parts of the app, which are loaded the first time they are needed. */
import { FONT_FAMILIES } from './fonts';

/** A part could not be loaded, for example because the connection is gone. Trying again can work. */
export class LoadError extends Error {
  constructor(cause: unknown) {
    super('A part of the app could not be loaded');
    this.name = 'LoadError';
    this.cause = cause;
  }
}

/** Also matches a failed import inside a library, such as Mermaid loading one diagram type. */
export const isLoadError = (error: unknown) =>
  error instanceof LoadError ||
  (error instanceof Error && /dynamically imported module|importing a module script|preload CSS/i.test(error.message));

/** Loads once, and again after a failure. */
function loader<T>(load: () => Promise<T>) {
  let loading: Promise<T> | undefined;
  return () =>
    (loading ??= load().catch((error) => {
      loading = undefined;
      throw new LoadError(error);
    }));
}

export const loadMermaid = loader(async () => {
  const { default: mermaid } = await import('mermaid');
  mermaid.initialize({
    startOnLoad: false,
    theme: 'default',
    securityLevel: 'strict',
    fontFamily: FONT_FAMILIES.sans.inline,
  });
  return mermaid;
});

export const loadKatex = loader(async () => {
  const [{ default: katex }] = await Promise.all([import('katex'), import('katex/dist/katex.min.css')]);
  return katex;
});

export const loadPaged = loader(() => import('pagedjs/dist/paged.js'));

/** Called when the pointer reaches Export or Page Preview, so that the click has less to wait for. */
export function preloadPrint(): void {
  loadPaged().catch(() => undefined);
}
