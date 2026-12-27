import { db, type ImageRecord } from './db';

export type { ImageRecord };

export const listImages = async () => (await db()).getAll('images');
export const getImage = async (id: string) => (await db()).get('images', id);
export const saveImage = async (record: ImageRecord) => void (await (await db()).put('images', record));
export const removeImage = async (id: string) => (await db()).delete('images', id);
