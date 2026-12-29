import { db, type FontRecord } from './db';

export type { FontRecord };

export const listFonts = async () => (await db()).getAll('fonts');
export const getFont = async (name: string) => (await db()).get('fonts', name);
export const saveFont = async (record: FontRecord) => void (await (await db()).put('fonts', record));
export const removeFont = async (name: string) => (await db()).delete('fonts', name);
