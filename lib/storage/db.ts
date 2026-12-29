import { openDB, type DBSchema, type IDBPDatabase } from 'idb';

export interface ImageRecord { id: string; name: string; mimeType: string; size: number; createdAt: number; blob: Blob }
export interface FontRecord { name: string; createdAt: number; blob: Blob }
export interface DocumentRecord {
  id: string;
  title: string;
  content: string;
  createdAt: number;
  updatedAt: number;
  /** Set while a deletion can still be undone. */
  deletedAt?: number;
}

interface Schema extends DBSchema {
  images: { key: string; value: ImageRecord };
  fonts: { key: string; value: FontRecord };
  documents: { key: string; value: DocumentRecord; indexes: { updatedAt: number } };
}

export const DB_VERSION = 2;

/** `blocked`: another tab keeps the old version open. `outdated`: another tab has a newer one. */
export type DatabaseProblem = 'blocked' | 'outdated';

let connection: Promise<IDBPDatabase<Schema>> | undefined;
let problem: DatabaseProblem | null = null;
let listener: ((problem: DatabaseProblem) => void) | null = null;

/** One listener, which also hears about a problem that happened before it was added. */
export function onDatabaseProblem(callback: (problem: DatabaseProblem) => void) {
  listener = callback;
  if (problem) callback(problem);
  return () => {
    if (listener === callback) listener = null;
  };
}

function report(next: DatabaseProblem) {
  problem = next;
  listener?.(next);
}

/** Forget the open database, for example after it could not be opened. */
export function resetConnection() {
  connection = undefined;
  problem = null;
}

const forget = () => {
  connection = undefined;
};

export function db(): Promise<IDBPDatabase<Schema>> {
  connection ??= openDB<Schema>('mktopdf', DB_VERSION, {
    upgrade(database, oldVersion) {
      if (oldVersion < 1) {
        database.createObjectStore('images', { keyPath: 'id' });
        database.createObjectStore('fonts', { keyPath: 'name' });
      }
      if (oldVersion < 2) {
        database.createObjectStore('documents', { keyPath: 'id' }).createIndex('updatedAt', 'updatedAt');
      }
    },
    blocked: () => report('blocked'),
    // A newer version of the app in another tab must be able to upgrade.
    blocking(_current, _blocked, event) {
      (event.target as IDBDatabase).close();
      forget();
      report('outdated');
    },
    terminated: forget,
  }).catch((error) => {
    forget();
    throw error;
  });
  return connection;
}
