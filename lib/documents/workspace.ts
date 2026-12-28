/**
 * All documents and the open one. Changes go to the draft at once and to the database shortly
 * after. Other tabs are told about every write.
 */
import { newId } from '../newId';
import { deleteDocument, getDocument, listDocuments, replaceDocument, saveDocument, type DocumentRecord } from '../storage/documents';
import {
  activeDocumentId, disownDraft, draftOwner, readDraft, rememberActiveDocument, writeDraft, type Draft,
} from './draft';

export type { DocumentRecord };

export const UNTITLED = 'Untitled Document';
export const UNDO_DELETE_MS = 10_000;
const SAVE_DELAY_MS = 500;
const CHANNEL = 'mktopdf';

export interface WorkspaceState {
  /** Without deleted documents. */
  docs: DocumentRecord[];
  activeId: string;
  /** Goes up when the open document was replaced from outside the editor. */
  revision: number;
  /** False when there is no database, so only the draft outlives the tab. */
  persistent: boolean;
  saveFailed: boolean;
  /** The version another tab saved while this one had changes of its own. */
  conflict: DocumentRecord | null;
}

export type ConflictChoice = 'mine' | 'theirs' | 'both';

const cleanTitle = (title: string) => title.trim() || UNTITLED;
const differs = (a: DocumentRecord, b: { content: string; title: string }) => a.content !== b.content || a.title !== b.title;

function newDocument(values: Partial<DocumentRecord> = {}): DocumentRecord {
  const now = Date.now();
  return { id: newId(), content: '', createdAt: now, updatedAt: now, ...values, title: cleanTitle(values.title ?? '') };
}

export class Workspace {
  private all: Map<string, DocumentRecord>;
  private activeId: string;
  private persistent: boolean;
  private revision = 0;
  private conflict: DocumentRecord | null = null;
  /** Changed here and not yet in the database. */
  private dirty = new Set<string>();
  private failed = new Set<string>();
  /** What the database held when this tab last read or wrote each document. */
  private base: Map<string, DocumentRecord>;
  /** Database work runs one after the other, so that `base` is current for each step. */
  private queue: Promise<unknown> = Promise.resolve();
  private draftFailed = false;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private channel: BroadcastChannel | null = null;
  private listeners = new Set<() => void>();
  private state!: WorkspaceState;

  private onDeletedElsewhere?: () => void;

  constructor(docs: DocumentRecord[], activeId: string, persistent: boolean) {
    this.all = new Map(docs.map((doc) => [doc.id, doc]));
    this.base = new Map(this.all);
    this.activeId = activeId;
    this.persistent = persistent;
    this.update();
  }

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  };

  getSnapshot = () => this.state;

  /** Including deleted documents that can still be restored. */
  allDocuments = () => [...this.all.values()];

  get = (id: string) => this.all.get(id);

  private get active() {
    return this.all.get(this.activeId)!;
  }

  private update() {
    const docs = this.allDocuments().filter((doc) => !doc.deletedAt);
    this.state = {
      docs,
      activeId: this.activeId,
      revision: this.revision,
      persistent: this.persistent,
      saveFailed: this.persistent
        ? this.failed.size > 0
        // Only the open document is in the draft.
        : this.draftFailed || docs.some((doc) => doc.id !== this.activeId && doc.content !== ''),
      conflict: this.conflict,
    };
    this.listeners.forEach((listener) => listener());
  }

  private saveDraft() {
    this.draftFailed = !writeDraft(this.active);
  }

  private post(id: string) {
    this.channel?.postMessage({ document: id });
  }

  private inTurn<T>(work: () => Promise<T>): Promise<T> {
    const result = this.queue.then(work);
    this.queue = result.catch(() => {});
    return result;
  }

  /** Another tab saved a different version than the one changed here. */
  private collide(remote: DocumentRecord) {
    const { id } = remote;
    if (id === this.activeId) {
      this.conflict = remote;
      return;
    }
    // Nobody is looking at it, so both versions are kept.
    this.keepCopy(this.all.get(id)!);
    this.adopt(remote);
    void this.flush();
  }

  /** Take over the version from the database. */
  private adopt(doc: DocumentRecord) {
    this.all.set(doc.id, doc);
    this.base.set(doc.id, doc);
    this.dirty.delete(doc.id);
    this.failed.delete(doc.id);
  }

  private async write(id: string) {
    let doc = this.all.get(id);
    if (!doc || !this.persistent || !this.dirty.has(id) || this.conflict?.id === id) return;
    try {
      const theirs = await replaceDocument(doc, this.base.get(id));
      if (theirs) {
        if (!doc.deletedAt) {
          this.collide(theirs);
          this.update();
          return;
        }
        // Their changes are deleted with the document, so that an undo brings them back.
        doc = { ...theirs, deletedAt: doc.deletedAt };
        this.all.set(id, doc);
        await saveDocument(doc);
      }
    } catch (error) {
      console.warn('Could not save the document:', error);
      this.failed.add(id);
      this.update();
      return;
    }
    this.base.set(id, doc);
    if (this.all.get(id) === doc) this.dirty.delete(id);
    // A draft of an older version would undo this write at the next start.
    if (id !== this.activeId && !doc.deletedAt && draftOwner() === id) writeDraft(doc);
    this.post(id);
    if (this.failed.delete(id)) this.update();
  }

  /** Writes everything that is waiting. */
  flush = async () => {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    await Promise.all([...this.dirty].map((id) => this.inTurn(() => this.write(id))));
  };

  private put(doc: DocumentRecord) {
    this.all.set(doc.id, doc);
    this.dirty.add(doc.id);
  }

  private change(id: string, values: Partial<DocumentRecord>) {
    this.put({ ...this.all.get(id)!, ...values, updatedAt: Date.now() });
  }

  setContent = (content: string) => {
    if (content === this.active.content) return;
    this.change(this.activeId, { content });
    this.saveDraft();
    if (this.timer) clearTimeout(this.timer);
    // Without a draft, the database is the only copy, so it is written at once.
    this.timer = setTimeout(this.flush, this.draftFailed ? 0 : SAVE_DELAY_MS);
    this.update();
  };

  rename = (id: string, title: string) => {
    const doc = this.all.get(id);
    if (!doc || doc.title === cleanTitle(title)) return;
    this.change(id, { title: cleanTitle(title) });
    if (id === this.activeId) this.saveDraft();
    void this.flush();
    this.update();
  };

  /** For changes that arrive when the editor of the document is gone, such as a finished upload. */
  updateContent = (id: string, edit: (content: string) => string) => {
    const doc = this.all.get(id);
    if (!doc) return;
    const content = edit(doc.content);
    if (content === doc.content) return;
    this.change(id, { content });
    if (id === this.activeId) {
      this.revision += 1;
      this.saveDraft();
    }
    void this.flush();
    this.update();
  };

  open = (id: string) => {
    const doc = this.all.get(id);
    if (!doc || doc.deletedAt || id === this.activeId) return;
    this.activeId = id;
    rememberActiveDocument(id);
    // The draft of the previous document is replaced once that one is in the database.
    void this.flush().then(() => {
      if (this.activeId === id) {
        this.saveDraft();
        this.update();
      }
    });
    this.update();
  };

  create = (values: { title?: string; content?: string } = {}, open = true) => {
    const doc = newDocument(values);
    this.put(doc);
    if (open) this.open(doc.id);
    else {
      void this.flush();
      this.update();
    }
    return doc.id;
  };

  duplicate = (id: string) => {
    const doc = this.all.get(id);
    return doc && this.create({ title: `${doc.title} (copy)`, content: doc.content });
  };

  /** Adds documents from a backup. */
  add = async (docs: DocumentRecord[]) => {
    docs.forEach((doc) => this.put(doc));
    this.update();
    await this.flush();
  };

  private openAnother() {
    const next = this.allDocuments()
      .filter((doc) => !doc.deletedAt && doc.id !== this.activeId)
      .sort((a, b) => b.updatedAt - a.updatedAt)[0];
    if (next) this.open(next.id);
    else this.create();
  }

  remove = async (id: string) => {
    const doc = this.all.get(id);
    if (!doc || doc.deletedAt) return;
    this.put({ ...doc, deletedAt: Date.now() });
    if (draftOwner() === id) disownDraft();
    if (this.conflict?.id === id) this.conflict = null;
    if (id === this.activeId) this.openAnother();
    this.update();
    await this.flush();
  };

  restore = async (id: string) => {
    const doc = this.all.get(id);
    if (!doc?.deletedAt) return;
    const { deletedAt: _deleted, ...restored } = doc;
    this.put(restored);
    this.update();
    await this.flush();
  };

  /** Ends the time in which a deletion can be undone. */
  purge = async (id: string) => {
    if (!this.all.get(id)?.deletedAt) return;
    this.all.delete(id);
    this.dirty.delete(id);
    this.failed.delete(id);
    this.base.delete(id);
    this.update();
    if (!this.persistent) return;
    try {
      await this.inTurn(() => deleteDocument(id));
      this.post(id);
    } catch (error) {
      console.warn('Could not delete the document:', error);
    }
  };

  /** Keeps a version under a second name, so that taking the other one loses nothing. */
  private keepCopy(doc: DocumentRecord) {
    this.put(newDocument({ title: `${doc.title} (this tab)`, content: doc.content }));
  }

  resolveConflict = (choice: ConflictChoice) => {
    const remote = this.conflict;
    if (!remote) return;
    this.conflict = null;
    if (choice === 'mine') {
      this.base.set(remote.id, remote);
      this.change(remote.id, {});
      this.saveDraft();
    } else {
      if (choice === 'both') this.keepCopy(this.all.get(remote.id)!);
      this.adopt(remote);
      this.revision += 1;
      this.saveDraft();
    }
    void this.flush();
    this.update();
  };

  /** Another tab wrote or removed a document. */
  private async receive(id: string) {
    let remote: DocumentRecord | undefined;
    try {
      remote = await getDocument(id);
    } catch (error) {
      console.warn('Could not read the document:', error);
      return;
    }
    const local = this.all.get(id);
    const unsaved = this.dirty.has(id);
    const known = this.base.get(id);
    // Nothing that this tab has not seen already.
    if (remote && known && !remote.deletedAt === !known.deletedAt && !differs(known, remote)) return;

    if (!remote || remote.deletedAt) {
      if (!local) return;
      // Changes made here bring the document back.
      if (unsaved && !local.deletedAt) return void this.flush();
      if (remote) this.adopt(remote);
      if (id === this.activeId) {
        this.openAnother();
        this.onDeletedElsewhere?.();
      }
      if (!remote) {
        this.all.delete(id);
        this.base.delete(id);
      }
    } else if (!local || !differs(local, remote) || !unsaved) {
      const replaced = id === this.activeId && local && differs(local, remote);
      this.adopt(remote);
      if (this.conflict?.id === id) this.conflict = null;
      if (replaced) this.revision += 1;
    } else {
      this.collide(remote);
    }
    this.update();
  }

  /**
   * Starts saving for this tab. Returns a function that stops it.
   * `onDeletedElsewhere` is called when another tab deleted the open document.
   */
  connect = (onDeletedElsewhere?: () => void) => {
    this.onDeletedElsewhere = onDeletedElsewhere;
    rememberActiveDocument(this.activeId);
    this.saveDraft();
    this.update();
    if (typeof BroadcastChannel !== 'undefined') {
      this.channel = new BroadcastChannel(CHANNEL);
      this.channel.onmessage = (e) => {
        const id = e.data?.document;
        if (typeof id === 'string') void this.inTurn(() => this.receive(id));
      };
    }
    const onHidden = () => {
      if (document.visibilityState === 'hidden') void this.flush();
    };
    if (typeof window !== 'undefined') {
      document.addEventListener('visibilitychange', onHidden);
      window.addEventListener('pagehide', this.flush);
    }
    return () => {
      if (typeof window !== 'undefined') {
        document.removeEventListener('visibilitychange', onHidden);
        window.removeEventListener('pagehide', this.flush);
      }
      void this.flush();
      this.channel?.close();
      this.channel = null;
    };
  };
}

const firstDocument = (draft: Draft, example: string) => newDocument({
  id: draft.owner ?? activeDocumentId() ?? newId(),
  title: draft.title,
  content: draft.content ?? example,
});

/** For browsers without a usable database: the draft is the only document. */
export function draftWorkspace(example: string): Workspace {
  const doc = firstDocument(readDraft(), example);
  return new Workspace([doc], doc.id, false);
}

export async function loadWorkspace(example: string): Promise<Workspace> {
  let records = await listDocuments();

  const expired = records.filter((doc) => doc.deletedAt && Date.now() - doc.deletedAt >= UNDO_DELETE_MS);
  for (const doc of expired) await deleteDocument(doc.id);
  records = records.filter((doc) => !expired.includes(doc));

  const draft = readDraft();
  const owned = records.find((doc) => doc.id === draft.owner);
  const recovered = (doc: DocumentRecord) => {
    records = [...records.filter((other) => other.id !== doc.id), doc];
    return saveDocument(doc);
  };

  if (!records.length) {
    await recovered(firstDocument(draft, example));
  } else if (draft.owner && draft.content !== undefined) {
    // The draft is written before the database, so where they differ it is newer.
    const next = { content: draft.content, title: cleanTitle(draft.title ?? owned?.title ?? '') };
    if (owned && !owned.deletedAt && differs(owned, next)) await recovered({ ...owned, ...next, updatedAt: Date.now() });
    else if (!owned && next.content) await recovered(newDocument({ id: draft.owner, ...next }));
  }

  const alive = records.filter((doc) => !doc.deletedAt).sort((a, b) => b.updatedAt - a.updatedAt);
  let active = alive.find((doc) => doc.id === activeDocumentId()) ?? alive.find((doc) => doc.id === draft.owner) ?? alive[0];
  if (!active) {
    active = newDocument();
    await recovered(active);
  }
  return new Workspace(records, active.id, true);
}
