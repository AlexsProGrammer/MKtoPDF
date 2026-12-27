import { useCallback, useEffect, useRef, useState } from 'react';

interface Versioned { blob: Blob; createdAt: number }

export interface BlobStoreSource<R extends Versioned> {
  name: 'images' | 'fonts';
  idOf: (record: R) => string;
  list: () => Promise<R[]>;
  /** Entries from old versions that have not been moved into the database. */
  readLegacy: () => R[];
}

export interface BlobEntry<R> { record: R; url: string }

const CHANNEL = 'mktopdf';

/**
 * Loads files from the database, gives each one an object URL and follows changes made
 * in other tabs. It never writes. `source` must be a constant.
 */
export function useBlobStore<R extends Versioned>(source: BlobStoreSource<R>) {
  const [entries, setEntries] = useState<BlobEntry<R>[]>([]);
  const [persistent, setPersistent] = useState(true);
  /** Files that could not be saved and only exist while the tab is open. */
  const unsaved = useRef(new Map<string, R>());
  const urls = useRef(new Map<string, { url: string; version: string }>());
  const latestLoad = useRef(0);
  const channel = useRef<BroadcastChannel | null>(null);

  const reload = useCallback(async () => {
    const load = ++latestLoad.current;
    let stored: R[] = [];
    let available = true;
    try {
      stored = await source.list();
    } catch (error) {
      console.warn(`Could not read ${source.name}:`, error);
      available = false;
    }
    if (load !== latestLoad.current) return;

    const records = new Map(
      [...source.readLegacy(), ...stored, ...unsaved.current.values()].map((r) => [source.idOf(r), r]),
    );
    for (const [id, { url, version }] of urls.current) {
      const record = records.get(id);
      if (record && `${record.createdAt}:${record.blob.size}` === version) continue;
      URL.revokeObjectURL(url);
      urls.current.delete(id);
    }
    setPersistent(available);
    setEntries([...records].map(([id, record]) => {
      let cached = urls.current.get(id);
      if (!cached) {
        cached = { url: URL.createObjectURL(record.blob), version: `${record.createdAt}:${record.blob.size}` };
        urls.current.set(id, cached);
      }
      return { record, url: cached.url };
    }));
  }, [source]);

  /** Show a change here and tell other tabs about it. */
  const changed = useCallback(async () => {
    channel.current?.postMessage(source.name);
    await reload();
  }, [reload, source]);

  useEffect(() => {
    if (typeof BroadcastChannel !== 'undefined') {
      channel.current = new BroadcastChannel(CHANNEL);
      channel.current.onmessage = (e) => {
        if (e.data === source.name) reload();
      };
    }
    reload();
    return () => {
      latestLoad.current += 1;
      channel.current?.close();
      channel.current = null;
      urls.current.forEach(({ url }) => URL.revokeObjectURL(url));
      urls.current.clear();
    };
  }, [reload, source]);

  return { entries, persistent, unsaved, changed };
}

export const isQuotaError = (error: unknown) => (error as { name?: string } | null)?.name === 'QuotaExceededError';

/** Ask the browser not to delete the data on its own. */
export function requestPersistentStorage() {
  navigator.storage?.persist?.().catch(() => {});
}
