import { useCallback, useMemo } from 'react';
import { toast } from 'sonner';
import { listImages, removeImage, saveImage, type ImageRecord } from '../lib/storage/images';
import { dropLegacyImage, readLegacyImages } from '../lib/storage/legacy';
import { newId } from '../lib/newId';
import { SessionImageAsset, validateImageFile } from '../lib/sessionImages';
import { BlobStoreSource, isQuotaError, requestPersistentStorage, useBlobStore } from './useBlobStore';

const SOURCE: BlobStoreSource<ImageRecord> = {
  name: 'images',
  idOf: (record) => record.id,
  list: listImages,
  readLegacy: () => readLegacyImages().records,
};


const toRecord = (id: string, file: File): ImageRecord =>
  ({ id, name: file.name, mimeType: file.type, size: file.size, createdAt: Date.now(), blob: file });

function forgetLegacy(id: string) {
  try {
    dropLegacyImage(id);
  } catch (error) {
    console.warn('Could not remove the old copy of an image:', error);
  }
}

export function useImages() {
  const { entries, persistent, unsaved, changed } = useBlobStore(SOURCE);

  const images = useMemo<SessionImageAsset[]>(
    () => entries
      .map(({ record: { blob: _blob, ...image }, url }) => ({ ...image, objectUrl: url }))
      .sort((a, b) => b.createdAt - a.createdAt),
    [entries],
  );
  const imageSources = useMemo(
    () => Object.fromEntries(images.map((img) => [img.id, img.objectUrl])),
    [images],
  );

  /** 'saved', 'unsaved' (kept for this tab only) or the reason why it was rejected. */
  const store = useCallback(async (record: ImageRecord): Promise<'saved' | 'unsaved' | { error: string }> => {
    try {
      await saveImage(record);
    } catch (error) {
      console.warn('Could not save image:', error);
      if (isQuotaError(error)) return { error: 'Not enough browser storage for this image.' };
      unsaved.current.set(record.id, record);
      return 'unsaved';
    }
    unsaved.current.delete(record.id);
    forgetLegacy(record.id);
    requestPersistentStorage();
    return 'saved';
  }, [unsaved]);

  /** Saves the files and reports the result in one message. Returns the images that were added. */
  const uploadImages = useCallback(async (files: File[]) => {
    const added: ImageRecord[] = [];
    const errors: string[] = [];
    let unsavedCount = 0;
    for (const file of files) {
      const invalid = validateImageFile(file);
      if (invalid) {
        errors.push(invalid);
        continue;
      }
      const record = toRecord(newId(), file);
      const result = await store(record);
      if (typeof result === 'object') {
        errors.push(result.error);
        continue;
      }
      if (result === 'unsaved') unsavedCount += 1;
      added.push(record);
    }
    if (added.length) await changed();

    if (errors.length) {
      toast.error(errors.length === 1 ? errors[0] : `${errors.length} images were not uploaded. ${errors[0]}`);
    }
    if (unsavedCount) {
      toast.warning('Images could not be saved. They will be lost when you close this tab.');
    } else if (added.length) {
      toast.success(added.length === 1 ? `Uploaded ${added[0].name}` : `Uploaded ${added.length} images`);
    }
    return added.map(({ id, name }) => ({ id, name }));
  }, [store, changed]);

  /** Store a file under the ID that the document already refers to. */
  const restoreImage = useCallback(async (id: string, file: File) => {
    const invalid = validateImageFile(file);
    if (invalid) {
      toast.error(invalid);
      return;
    }
    const result = await store(toRecord(id, file));
    if (typeof result === 'object') {
      toast.error(result.error);
      return;
    }
    await changed();
    if (result === 'unsaved') toast.warning('The image could not be saved. It will be lost when you close this tab.');
    else toast.success(`Restored "${file.name}"`);
  }, [store, changed]);

  const deleteImage = useCallback(async (id: string) => {
    const wasUnsaved = unsaved.current.delete(id);
    forgetLegacy(id);
    try {
      await removeImage(id);
    } catch (error) {
      console.warn('Could not delete image:', error);
      if (!wasUnsaved && persistent) {
        toast.error('The image could not be deleted.');
        return;
      }
    }
    await changed();
    toast.success('Image removed');
  }, [unsaved, persistent, changed]);

  /** Stores images from a file or a backup, without messages. Returns the IDs that were added. */
  const addImages = useCallback(async (records: ImageRecord[]) => {
    const added: string[] = [];
    for (const record of records) {
      if (typeof (await store(record)) !== 'object') added.push(record.id);
    }
    if (added.length) await changed();
    return added;
  }, [store, changed]);

  const removeImages = useCallback(async (ids: string[]) => {
    let failed = 0;
    for (const id of ids) {
      unsaved.current.delete(id);
      forgetLegacy(id);
      try {
        await removeImage(id);
      } catch (error) {
        console.warn('Could not delete image:', error);
        failed += 1;
      }
    }
    await changed();
    if (failed) toast.error('Not all images could be deleted.');
    else toast.success(ids.length === 1 ? 'Image removed' : `${ids.length} images removed`);
  }, [unsaved, changed]);

  const records = useMemo(() => entries.map((entry) => entry.record), [entries]);

  return { images, imageSources, records, persistent, uploadImages, addImages, restoreImage, deleteImage, removeImages };
}
