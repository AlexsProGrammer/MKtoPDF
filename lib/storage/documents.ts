import { db, type DocumentRecord } from './db';

export type { DocumentRecord };

export const listDocuments = async () => (await db()).getAll('documents');
export const getDocument = async (id: string) => (await db()).get('documents', id);
export const saveDocument = async (record: DocumentRecord) => void (await (await db()).put('documents', record));
export const deleteDocument = async (id: string) => (await db()).delete('documents', id);
