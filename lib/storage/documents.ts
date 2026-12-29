import { db, type DocumentRecord } from './db';

export type { DocumentRecord };

export const listDocuments = async () => (await db()).getAll('documents');
export const getDocument = async (id: string) => (await db()).get('documents', id);
export const saveDocument = async (record: DocumentRecord) => void (await (await db()).put('documents', record));

const sameVersion = (a: DocumentRecord, b: DocumentRecord) =>
  a.title === b.title && a.content === b.content && !a.deletedAt === !b.deletedAt;

/**
 * Saves, unless someone else changed the document since `expected` was read. Then nothing is
 * written and their version is returned. A deletion by someone else is written over.
 */
export async function replaceDocument(record: DocumentRecord, expected: DocumentRecord | undefined) {
  const transaction = (await db()).transaction('documents', 'readwrite');
  const current = await transaction.store.get(record.id);
  const changed = current && !current.deletedAt && !sameVersion(current, record)
    && !(expected && sameVersion(current, expected));
  if (!changed) await transaction.store.put(record);
  await transaction.done;
  return changed ? current : undefined;
}
export const deleteDocument = async (id: string) => (await db()).delete('documents', id);
