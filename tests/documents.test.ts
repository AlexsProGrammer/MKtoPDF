// Runs without jsdom: its Blob cannot be stored in fake-indexeddb.
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { openDB } from 'idb';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { db, resetConnection } from '../lib/storage/db';
import { listDocuments, saveDocument } from '../lib/storage/documents';
import { loadWorkspace, draftWorkspace, Workspace } from '../lib/documents/workspace';

const data = new Map<string, string>();
let full = false;

beforeEach(() => {
  data.clear();
  full = false;
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => {
      if (full) throw new Error('QuotaExceededError');
      data.set(key, value);
    },
    removeItem: (key: string) => void data.delete(key),
  });
  vi.stubGlobal('indexedDB', new IDBFactory());
  resetConnection();
});

const draft = (content: string, title = 'My Title') => {
  data.set('MD_DRAFT_BUFFER', JSON.stringify(content));
  data.set('MD_DOC_TITLE', JSON.stringify(title));
};
const stored = async () => (await listDocuments()).filter((d) => !d.deletedAt);
const active = (w: Workspace) => {
  const { docs, activeId } = w.getSnapshot();
  return docs.find((d) => d.id === activeId)!;
};
const restart = () => loadWorkspace('demo');

describe('database', () => {
  it('upgrades version 1 and keeps its images and fonts', async () => {
    const old = await openDB('mktopdf', 1, {
      upgrade(database) {
        database.createObjectStore('images', { keyPath: 'id' });
        database.createObjectStore('fonts', { keyPath: 'name' });
      },
    });
    await old.put('images', { id: 'a' });
    old.close();

    const upgraded = await db();
    expect(upgraded.version).toBe(2);
    expect(await upgraded.getAll('images')).toHaveLength(1);
    expect([...upgraded.transaction('documents').store.indexNames]).toEqual(['updatedAt']);
  });
});

describe('first start', () => {
  it('turns the existing draft into the first document and keeps the draft', async () => {
    draft('# Old text');
    const w = await restart();
    expect(active(w)).toMatchObject({ content: '# Old text', title: 'My Title' });
    expect(await stored()).toHaveLength(1);
    expect(data.get('MD_DRAFT_BUFFER')).toBe(JSON.stringify('# Old text'));
  });

  it('starts with the example for a new user', async () => {
    expect(active(await restart())).toMatchObject({ content: 'demo', title: 'Untitled Document' });
  });

  it('ignores a draft that is not text', async () => {
    data.set('MD_DRAFT_BUFFER', '12');
    data.set('MD_DOC_TITLE', '{"not":"text"}');
    expect(active(await restart())).toMatchObject({ content: 'demo', title: 'Untitled Document' });
  });

  it('creates no second document on the next start', async () => {
    draft('text');
    await restart();
    await restart();
    expect(await stored()).toHaveLength(1);
  });
});

describe('the draft and the database', () => {
  it('prefers a newer draft', async () => {
    draft('one');
    const w = await restart();
    w.setContent('two'); // the tab closes before the database write
    expect(active(await restart()).content).toBe('two');
  });

  it('recovers the draft of a document that is no longer the open one', async () => {
    draft('one');
    const w = await restart();
    const first = w.getSnapshot().activeId;
    w.setContent('typed');
    data.set('MD_ACTIVE_DOC', 'other');
    await saveDocument({ id: 'other', title: 'Other', content: 'x', createdAt: 1, updatedAt: 1 });
    const next = await restart();
    expect(active(next).content).toBe('x');
    expect((await stored()).find((d) => d.id === first)!.content).toBe('typed');
  });

  it('does not use an old draft after a draft write failed', async () => {
    draft('old');
    const w = await restart();
    full = true;
    w.setContent('newer text');
    await w.flush();
    full = false;
    expect(active(await restart()).content).toBe('newer text');
    expect(w.getSnapshot().saveFailed).toBe(false);
  });

  it('keeps the draft in step with a rename', async () => {
    draft('text');
    const w = await restart();
    w.rename(w.getSnapshot().activeId, 'Renamed');
    await w.flush();
    expect(data.get('MD_DOC_TITLE')).toBe('"Renamed"');
  });
});

describe('managing documents', () => {
  it('creates, opens, duplicates and keeps each text apart', async () => {
    draft('first');
    const w = await restart();
    const first = w.getSnapshot().activeId;
    const second = w.create({ title: 'Second', content: 'second' });
    w.setContent('second, changed');
    w.open(first);
    expect(active(w).content).toBe('first');
    w.duplicate(second);
    expect(active(w)).toMatchObject({ title: 'Second (copy)', content: 'second, changed' });
    await w.flush();
    expect((await stored()).map((d) => d.content).sort()).toEqual(['first', 'second, changed', 'second, changed']);
    expect(JSON.parse(data.get('MD_DRAFT_BUFFER')!)).toBe('second, changed');
  });

  it('gives an empty title a name', async () => {
    const w = await restart();
    w.rename(w.getSnapshot().activeId, '   ');
    expect(active(w).title).toBe('Untitled Document');
  });

  it('deletes with an undo', async () => {
    draft('first');
    const w = await restart();
    const first = w.getSnapshot().activeId;
    w.create({ content: 'second' });
    w.open(first);
    await w.remove(first);
    expect(active(w).content).toBe('second');
    expect(w.getSnapshot().docs).toHaveLength(1);
    expect(w.allDocuments()).toHaveLength(2);
    await w.restore(first);
    expect(w.getSnapshot().docs).toHaveLength(2);
    expect(await stored()).toHaveLength(2);
  });

  it('removes a deleted document for good, also after a reload', async () => {
    draft('first');
    const w = await restart();
    const first = w.getSnapshot().activeId;
    await w.remove(first);
    expect(active(w).content).toBe('');
    await w.purge(first);
    expect((await listDocuments()).map((d) => d.id)).not.toContain(first);
    expect(active(await restart()).content).toBe('');

    await saveDocument({ id: 'old', title: 't', content: 'c', createdAt: 1, updatedAt: 1, deletedAt: Date.now() - 60_000 });
    await restart();
    expect((await listDocuments()).map((d) => d.id)).not.toContain('old');
  });
});

describe('without a database', () => {
  it('keeps working on the draft and reports documents that would be lost', async () => {
    draft('kept');
    const w = draftWorkspace('demo');
    expect(w.getSnapshot()).toMatchObject({ persistent: false, saveFailed: false });
    w.create({ content: 'new' });
    expect(w.getSnapshot().saveFailed).toBe(true);
  });

  it('does not put the draft text under another document at the next start', async () => {
    draft('one');
    const w = await restart();
    const first = w.getSnapshot().activeId;
    w.setContent('draft of first');
    data.set('MD_ACTIVE_DOC', 'second');
    await saveDocument({ id: 'second', title: 'Second', content: 'second', createdAt: 1, updatedAt: 1 });

    const fallback = draftWorkspace('demo');
    expect(fallback.getSnapshot().activeId).toBe(first);
  });
});

describe('two tabs', () => {
  const settle = () => new Promise((resolve) => setTimeout(resolve, 50));
  async function twoTabs() {
    draft('start');
    const a = await restart();
    const b = await restart();
    const close = [a.connect(), b.connect()];
    return { a, b, close: () => close.forEach((c) => c()) };
  }

  it('reloads a document without local changes', async () => {
    const { a, b, close } = await twoTabs();
    a.setContent('from a');
    await a.flush();
    await settle();
    expect(active(b).content).toBe('from a');
    expect(b.getSnapshot()).toMatchObject({ revision: 1, conflict: null });
    close();
  });

  it('does not overwrite a save it has not heard of yet', async () => {
    draft('start');
    const a = await restart();
    const b = await restart(); // neither tab listens to the other
    a.setContent('from a');
    b.setContent('from b');
    await Promise.all([a.flush(), b.flush()]);
    expect((await stored()).map((d) => d.content)).toEqual(['from a']);
    expect(b.getSnapshot().conflict?.content).toBe('from a');

    b.resolveConflict('mine');
    await b.flush();
    expect((await stored()).map((d) => d.content)).toEqual(['from b']);
  });

  it('does not take two saves of its own for another tab', async () => {
    const w = await restart();
    const id = w.getSnapshot().activeId;
    w.rename(id, 'one');
    w.rename(id, 'two');
    await w.flush();
    expect(w.getSnapshot().conflict).toBeNull();
    expect((await stored())[0].title).toBe('two');
  });

  it('asks which version to keep when both have changes', async () => {
    const { a, b, close } = await twoTabs();
    b.setContent('from b');
    a.setContent('from a');
    await a.flush();
    await settle();
    expect(b.getSnapshot().conflict?.content).toBe('from a');
    expect(active(b).content).toBe('from b');
    await b.flush();
    expect((await stored())[0].content).toBe('from a'); // nothing is overwritten while asking

    b.resolveConflict('both');
    await b.flush();
    expect(active(b).content).toBe('from a');
    expect((await stored()).map((d) => d.content).sort()).toEqual(['from a', 'from b']);
    close();
  });
});
