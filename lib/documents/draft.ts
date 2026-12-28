/**
 * The open document, also kept in local storage. It is written at once, so it survives a tab
 * that closes before the database write is done.
 */
export const DRAFT_KEY = 'MD_DRAFT_BUFFER';
export const TITLE_KEY = 'MD_DOC_TITLE';
/** The document the draft belongs to. */
export const DRAFT_DOC_KEY = 'MD_DRAFT_DOC';
export const ACTIVE_DOC_KEY = 'MD_ACTIVE_DOC';

export interface Draft { content?: string; title?: string; owner?: string }

function readText(key: string): string | undefined {
  try {
    const value = JSON.parse(localStorage.getItem(key) ?? 'null');
    return typeof value === 'string' ? value : undefined;
  } catch {
    return undefined;
  }
}

function readRaw(key: string): string | undefined {
  try {
    return localStorage.getItem(key) ?? undefined;
  } catch {
    return undefined;
  }
}

export const readDraft = (): Draft =>
  ({ content: readText(DRAFT_KEY), title: readText(TITLE_KEY), owner: readRaw(DRAFT_DOC_KEY) });

export const draftOwner = () => readRaw(DRAFT_DOC_KEY);
export const activeDocumentId = () => readRaw(ACTIVE_DOC_KEY);

/** After this the draft is no longer used at the next start. */
export function disownDraft() {
  try {
    localStorage.removeItem(DRAFT_DOC_KEY);
  } catch {
    // Storage that cannot be reached holds no draft either.
  }
}

/** False if it could not be saved. The old draft is then not used again. */
export function writeDraft(doc: { id: string; title: string; content: string }): boolean {
  try {
    localStorage.setItem(DRAFT_KEY, JSON.stringify(doc.content));
    localStorage.setItem(TITLE_KEY, JSON.stringify(doc.title));
    localStorage.setItem(DRAFT_DOC_KEY, doc.id);
    return true;
  } catch (error) {
    console.warn('Could not save the draft:', error);
    disownDraft();
    return false;
  }
}

export function rememberActiveDocument(id: string) {
  try {
    localStorage.setItem(ACTIVE_DOC_KEY, id);
  } catch (error) {
    console.warn('Could not remember the open document:', error);
  }
}
