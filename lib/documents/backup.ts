/**
 * One file with documents, images, fonts and settings. A backup file is untrusted input:
 * every entry is checked, and restoring only adds.
 */
import { extractMkimgIds, buildInternalImageUrl } from '../sessionImages';
import { sanitizeFontName } from '../styleSettings';
import { dataUrlToBlob } from '../storage/legacy';
import type { DocumentRecord, FontRecord, ImageRecord } from '../storage/db';
import { newId } from '../newId';
import { blobToDataUrl, imageFromDataUrl } from './files';
import { UNTITLED } from './workspace';

export const MAX_FONT_BYTES = 10 * 1024 * 1024;
export const MAX_BACKUP_BYTES = 500 * 1024 * 1024;

export interface BackupData {
  documents: DocumentRecord[];
  images: ImageRecord[];
  fonts: FontRecord[];
  settings: Record<string, unknown> | null;
}

export type Library = Pick<BackupData, 'documents' | 'images' | 'fonts'>;

export async function createBackup({ documents, images, fonts, settings }: BackupData): Promise<string> {
  return JSON.stringify({
    app: 'mktopdf',
    format: 1,
    documents: documents.map(({ id, title, content, createdAt, updatedAt }) => ({ id, title, content, createdAt, updatedAt })),
    images: await Promise.all(images.map(async ({ id, name, mimeType, createdAt, blob }) =>
      ({ id, name, createdAt, data: await blobToDataUrl(blob, mimeType) }))),
    fonts: await Promise.all(fonts.map(async ({ name, createdAt, blob }) =>
      ({ name, createdAt, data: await blobToDataUrl(blob, blob.type || 'font/ttf') }))),
    settings,
  });
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const isId = (value: unknown): value is string => typeof value === 'string' && /^[A-Za-z0-9_-]{1,100}$/.test(value);
const time = (value: unknown) => (typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : Date.now());

function readDocument(entry: Record<string, unknown>): DocumentRecord | null {
  const { id, title, content } = entry;
  if (!isId(id) || typeof content !== 'string') return null;
  return {
    id,
    title: (typeof title === 'string' && title.trim()) || UNTITLED,
    content: content.replace(/\r\n?/g, '\n'),
    createdAt: time(entry.createdAt),
    updatedAt: time(entry.updatedAt),
  };
}

function readImage(entry: Record<string, unknown>): ImageRecord | null {
  const blob = imageFromDataUrl(entry.data);
  if (!isId(entry.id) || !blob) return null;
  const name = typeof entry.name === 'string' ? entry.name : entry.id;
  return { id: entry.id, name, mimeType: blob.type, size: blob.size, createdAt: time(entry.createdAt), blob };
}

function readFont(entry: Record<string, unknown>): FontRecord | null {
  const name = typeof entry.name === 'string' ? sanitizeFontName(entry.name) : '';
  if (!name || typeof entry.data !== 'string') return null;
  try {
    const blob = dataUrlToBlob(entry.data);
    return blob.size <= MAX_FONT_BYTES ? { name, createdAt: time(entry.createdAt), blob } : null;
  } catch {
    return null;
  }
}

/** `skipped` counts entries that were not usable. */
export function parseBackup(text: string): { data: BackupData; skipped: number } {
  let file: unknown;
  try {
    file = JSON.parse(text);
  } catch {
    file = null;
  }
  if (!isObject(file) || file.app !== 'mktopdf' || file.format !== 1) throw new Error('This is not a MKtoPDF backup.');

  let skipped = 0;
  const list = <T,>(value: unknown, read: (entry: Record<string, unknown>) => T | null): T[] =>
    (Array.isArray(value) ? value : []).flatMap((entry) => {
      const result = isObject(entry) ? read(entry) : null;
      if (result) return [result];
      skipped += 1;
      return [];
    });
  return {
    data: {
      documents: list(file.documents, readDocument),
      images: list(file.images, readImage),
      fonts: list(file.fonts, readFont),
      settings: isObject(file.settings) ? file.settings : null,
    },
    skipped,
  };
}

async function sameBytes(a: Blob, b: Blob) {
  if (a.size !== b.size) return false;
  const [left, right] = await Promise.all([a, b].map(async (blob) => new Uint8Array(await blob.arrayBuffer())));
  return left.every((byte, i) => byte === right[i]);
}

/** What has to be added to `existing`. Nothing there is replaced. */
export async function planRestore(backup: Library, existing: Library): Promise<Library> {
  const images: ImageRecord[] = [];
  const renamed = new Map<string, string>();
  for (const image of backup.images) {
    const all = [...existing.images, ...images];
    const taken = all.find((other) => other.id === image.id);
    if (!taken) {
      images.push(image);
      continue;
    }
    if (await sameBytes(taken.blob, image.blob)) continue;
    let copy: ImageRecord | undefined;
    for (const other of all) {
      if (await sameBytes(other.blob, image.blob)) {
        copy = other;
        break;
      }
    }
    if (!copy) {
      copy = { ...image, id: newId() };
      images.push(copy);
    }
    renamed.set(image.id, copy.id);
  }

  const documents: DocumentRecord[] = [];
  for (const doc of backup.documents) {
    let { content } = doc;
    for (const id of extractMkimgIds(content)) {
      const next = renamed.get(id);
      if (next) content = content.replace(new RegExp(`mkimg:/+${id}(?![A-Za-z0-9_-])`, 'g'), buildInternalImageUrl(next));
    }
    const all = [...existing.documents, ...documents];
    if (all.some((other) => other.title === doc.title && other.content === content)) continue;
    documents.push({ ...doc, content, id: all.some((other) => other.id === doc.id) ? newId() : doc.id });
  }

  const fontNames = new Set(existing.fonts.map((font) => font.name));
  const fonts = backup.fonts.filter((font) => !fontNames.has(font.name));
  return { documents, images, fonts };
}
