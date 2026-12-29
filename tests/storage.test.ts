// Runs without jsdom: its Blob cannot be stored in fake-indexeddb.
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { resetConnection } from '../lib/storage/db';
import { listImages, removeImage, saveImage } from '../lib/storage/images';
import { listFonts } from '../lib/storage/fonts';
import { dropLegacyImage } from '../lib/storage/legacy';
import { migrateStorage } from '../lib/storage/migrate';

const data = new Map<string, string>();
const dataUrl = (type: string, text: string) => `data:${type};base64,${btoa(text)}`;
const image = (id: string, url = dataUrl('image/png', 'pixels-' + id)) =>
  ({ id, name: `${id}.png`, mimeType: 'image/png', size: 8, createdAt: 1, dataUrl: url });
const seed = (images: unknown[], settings: object = {}) => {
  data.set('MD_SESSION_IMAGES', JSON.stringify(images));
  data.set('MD_STYLE_SETTINGS', JSON.stringify(settings));
};
const settings = () => JSON.parse(data.get('MD_STYLE_SETTINGS')!);
const fontSettings = { fontSize: 18, fontFamily: 'My Font', customFonts: [{ name: 'My Font', dataUrl: dataUrl('font/ttf', 'glyphs') }] };

beforeEach(() => {
  data.clear();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => void data.set(key, value),
    removeItem: (key: string) => void data.delete(key),
  });
  vi.stubGlobal('indexedDB', new IDBFactory());
  resetConnection();
});

describe('image store', () => {
  it('keeps one record per image', async () => {
    const record = { id: 'a', name: 'a.png', mimeType: 'image/png', size: 1, createdAt: 1, blob: new Blob(['x']) };
    await saveImage(record);
    await saveImage({ ...record, id: 'b' });
    await removeImage('a');
    expect((await listImages()).map((r) => r.id)).toEqual(['b']);
  });
});

describe('migration', () => {
  it('moves images and fonts, then removes the old data', async () => {
    seed([image('a'), image('b')], fontSettings);
    await migrateStorage();

    const images = await listImages();
    expect(images.map((r) => r.id).sort()).toEqual(['a', 'b']);
    expect(await images[0].blob.text()).toBe('pixels-a');
    expect(await (await listFonts())[0].blob.text()).toBe('glyphs');
    expect(data.has('MD_SESSION_IMAGES')).toBe(false);
    expect(settings()).toEqual({ fontSize: 18, fontFamily: 'My Font' });
  });

  it('has no effect when run twice or from two tabs at once', async () => {
    seed([image('a')], fontSettings);
    await Promise.all([migrateStorage(), migrateStorage()]);
    await migrateStorage();
    expect(await listImages()).toHaveLength(1);
    expect(await listFonts()).toHaveLength(1);
  });

  it('keeps the old data when one image is broken', async () => {
    seed([image('a'), image('bad', 'data:image/png;base64,%%%')]);
    const before = data.get('MD_SESSION_IMAGES');
    await migrateStorage();
    expect((await listImages()).map((r) => r.id)).toEqual(['a']);
    expect(data.get('MD_SESSION_IMAGES')).toBe(before);
  });

  it('keeps the old data when the database fails', async () => {
    seed([image('a')], fontSettings);
    const before = [...data];
    vi.stubGlobal('indexedDB', { open: () => { throw new Error('blocked'); } });
    resetConnection();
    await expect(migrateStorage()).resolves.toBeUndefined();
    expect([...data]).toEqual(before);
  });

  it('does not bring back an image the user deleted while the old data still exists', async () => {
    seed([image('a'), image('bad', 'nonsense')]);
    await migrateStorage();
    dropLegacyImage('a');
    await removeImage('a');
    await migrateStorage();
    expect(await listImages()).toEqual([]);
  });

  it('keeps fonts whose names become equal after cleaning', async () => {
    seed([], { customFonts: ['A', 'A"'].map((name) => ({ name, dataUrl: dataUrl('font/ttf', name) })) });
    await migrateStorage();
    expect((await listFonts()).map((f) => f.name).sort()).toEqual(['A', 'A 2']);
  });
});
