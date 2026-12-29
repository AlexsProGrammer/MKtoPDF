/** Opening and saving files, and the backup of everything. */
import { useCallback } from 'react';
import { toast } from 'sonner';
import { createBackup, MAX_BACKUP_BYTES, parseBackup, planRestore } from '../lib/documents/backup';
import { downloadFile, downloadMarkdown } from '../lib/documents/download';
import {
  decodeDocument, documentTitle, DOCUMENT_EXTENSIONS, embedImages, extractDataImages, MAX_DOCUMENT_BYTES,
} from '../lib/documents/files';
import type { Workspace } from '../lib/documents/workspace';
import { newId } from '../lib/newId';
import type { FontRecord, ImageRecord } from '../lib/storage/db';
import { SETTINGS_KEY } from '../lib/storage/legacy';
import { loadStyleSettings, StyleSettings } from '../lib/styleSettings';

interface Options {
  workspace: Workspace;
  images: ImageRecord[];
  addImages: (records: ImageRecord[]) => Promise<string[]>;
  fonts: FontRecord[];
  addFonts: (records: FontRecord[]) => Promise<number>;
  settings: StyleSettings;
  setSettings: (settings: StyleSettings) => void;
}

export function useDocumentFiles({ workspace, images, addImages, fonts, addFonts, settings, setSettings }: Options) {
  /** Each file becomes a new document; the last one is shown. */
  const openFiles = useCallback(async (files: File[]) => {
    let opened = 0;
    let lastId = '';
    for (const file of files) {
      if (!DOCUMENT_EXTENSIONS.test(file.name)) {
        toast.error(`"${file.name}" is not a Markdown or text file.`);
        continue;
      }
      if (file.size > MAX_DOCUMENT_BYTES) {
        toast.error(`"${file.name}" is too large. Maximum allowed size is 10 MB.`);
        continue;
      }
      try {
        const text = decodeDocument(new Uint8Array(await file.arrayBuffer()));
        if (text === null) {
          toast.error(`"${file.name}" is not a text file in UTF-8.`);
          continue;
        }
        const found: ImageRecord[] = [];
        const content = await extractDataImages(text, async (blob) => {
          const id = newId();
          const name = `image-${found.length + 1}.${blob.type.split('/')[1]}`;
          found.push({ id, name, mimeType: blob.type, size: blob.size, createdAt: Date.now(), blob });
          return id;
        });
        const added = await addImages(found);
        // An image that could not be stored stays in the text.
        const complete = added.length === found.length ? content : text;
        lastId = workspace.create({ title: documentTitle(complete, file.name), content: complete }, false);
        opened += 1;
      } catch (error) {
        console.warn('Could not open a file:', error);
        toast.error(`"${file.name}" could not be read.`);
      }
    }
    if (!opened) return;
    workspace.open(lastId);
    toast.success(opened === 1 ? 'File opened' : `${opened} files opened`);
  }, [workspace, addImages]);

  const save = useCallback(async (id: string, withImages = true): Promise<void> => {
    const doc = workspace.get(id);
    if (!doc) return;
    if (!withImages) return downloadMarkdown(doc.content, doc.title);
    try {
      const blobs = new Map(images.map((image) => [image.id, image.blob]));
      const { markdown, embedded, missing } = await embedImages(doc.content, (imageId) => blobs.get(imageId));
      downloadMarkdown(markdown, doc.title);
      if (missing) toast.warning(missing === 1 ? '1 image is missing from the file.' : `${missing} images are missing from the file.`);
      if (embedded) {
        const size = (new Blob([markdown]).size / (1024 * 1024)).toFixed(1);
        toast.success(`Saved with ${embedded === 1 ? '1 image' : `${embedded} images`} inside (${size} MB)`, {
          action: { label: 'Without images', onClick: () => downloadMarkdown(doc.content, doc.title) },
        });
      }
    } catch (error) {
      console.warn('Could not save the file:', error);
      toast.error('The file could not be saved.');
    }
  }, [workspace, images]);

  const downloadAll = useCallback(async () => {
    try {
      const { customFonts: _runtimeOnly, ...stored } = settings;
      const backup = await createBackup({
        documents: workspace.getSnapshot().docs,
        images,
        fonts,
        settings: stored,
      });
      downloadFile(backup, `mktopdf-backup-${new Date().toISOString().slice(0, 10)}.json`, 'application/json');
    } catch (error) {
      console.warn('Could not create the backup:', error);
      toast.error('The backup could not be created.');
    }
  }, [workspace, images, fonts, settings]);

  const restoreBackup = useCallback(async (file: File) => {
    try {
      if (file.size > MAX_BACKUP_BYTES) throw new Error('This backup is too large.');
      const { data, skipped } = parseBackup(await file.text());
      const add = await planRestore(data, { documents: workspace.allDocuments(), images, fonts });
      const addedImages = await addImages(add.images);
      const badFonts = await addFonts(add.fonts);
      await workspace.add(add.documents);

      // Own settings are kept; a backup only fills in where nothing was chosen yet.
      const keptSettings = data.settings && localStorage.getItem(SETTINGS_KEY) !== null;
      if (data.settings && !keptSettings) setSettings({ ...loadStyleSettings(data.settings), customFonts: [] });

      const count = add.documents.length;
      toast.success(`Restored ${count === 1 ? '1 document' : `${count} documents`}`, {
        description: keptSettings ? 'Your style settings were kept.' : undefined,
      });
      const failed = skipped + badFonts + (add.images.length - addedImages.length);
      if (failed) toast.warning(`${failed === 1 ? '1 entry' : `${failed} entries`} of the backup could not be used.`);
    } catch (error) {
      console.warn('Could not restore the backup:', error);
      toast.error(error instanceof Error ? error.message : 'The backup could not be restored.');
    }
  }, [workspace, images, addImages, fonts, addFonts, setSettings]);

  return { openFiles, save, downloadAll, restoreBackup };
}
