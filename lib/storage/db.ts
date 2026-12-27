import { openDB, type DBSchema, type IDBPDatabase } from 'idb';

export interface ImageRecord { id: string; name: string; mimeType: string; size: number; createdAt: number; blob: Blob }
export interface FontRecord { name: string; createdAt: number; blob: Blob }

interface Schema extends DBSchema {
  images: { key: string; value: ImageRecord };
  fonts: { key: string; value: FontRecord };
}

let connection: Promise<IDBPDatabase<Schema>> | undefined;

/** Forget the open database, for example after it could not be opened. */
export function resetConnection() {
  connection = undefined;
}

export function db(): Promise<IDBPDatabase<Schema>> {
  connection ??= openDB<Schema>('mktopdf', 1, {
    upgrade(database) {
      database.createObjectStore('images', { keyPath: 'id' });
      database.createObjectStore('fonts', { keyPath: 'name' });
    },
    // A newer version of the app in another tab must be able to upgrade.
    blocking(_current, _blocked, event) {
      (event.target as IDBDatabase).close();
      resetConnection();
    },
    terminated: resetConnection,
  }).catch((error) => {
    resetConnection();
    throw error;
  });
  return connection;
}
