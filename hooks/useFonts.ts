import { useCallback, useEffect, useMemo } from 'react';
import { toast } from 'sonner';
import { listFonts, removeFont as removeStoredFont, saveFont, type FontRecord } from '../lib/storage/fonts';
import { dropLegacyFont, readLegacyFonts } from '../lib/storage/legacy';
import { buildFontFaceRules, CustomFont, sanitizeFontName } from '../lib/styleSettings';
import { BlobStoreSource, isQuotaError, requestPersistentStorage, useBlobStore } from './useBlobStore';

const MAX_FONT_SIZE_BYTES = 10 * 1024 * 1024;

const SOURCE: BlobStoreSource<FontRecord> = {
  name: 'fonts',
  idOf: (record) => record.name,
  list: listFonts,
  readLegacy: () => readLegacyFonts().records,
};

function forgetLegacy(name: string) {
  try {
    dropLegacyFont(name);
  } catch (error) {
    console.warn('Could not remove the old copy of a font:', error);
  }
}

export function useFonts() {
  const { entries, unsaved, changed } = useBlobStore(SOURCE);

  const fonts = useMemo<CustomFont[]>(
    () => entries.map(({ record, url }) => ({ name: record.name, url })),
    [entries],
  );

  // Makes the fonts available to the editor preview, and to the print frame which copies it.
  useEffect(() => {
    const styleId = 'mktopdf-custom-font-faces';
    let el = document.getElementById(styleId) as HTMLStyleElement | null;
    if (!el) {
      el = document.createElement('style');
      el.id = styleId;
      document.head.appendChild(el);
    }
    el.textContent = buildFontFaceRules(fonts);
  }, [fonts]);

  /** Returns the name of the added font, or null if it was rejected. */
  const uploadFont = useCallback(async (file: File): Promise<string | null> => {
    if (!/\.(ttf|otf|woff2?)$/i.test(file.name)) {
      toast.error('Unsupported font type. Use a .ttf, .otf, .woff or .woff2 file.');
      return null;
    }
    if (file.size > MAX_FONT_SIZE_BYTES) {
      toast.error('This font is too large. Maximum allowed size is 10 MB.');
      return null;
    }
    const name = sanitizeFontName(file.name.replace(/\.[^.]+$/, '')) || 'Font';
    const buffer = await file.arrayBuffer();
    try {
      await new FontFace(name, buffer).load();
    } catch {
      toast.error(`"${file.name}" is not a usable font file.`);
      return null;
    }

    const record: FontRecord = { name, createdAt: Date.now(), blob: new Blob([buffer], { type: file.type }) };
    try {
      await saveFont(record);
      unsaved.current.delete(name);
      forgetLegacy(name);
      requestPersistentStorage();
    } catch (error) {
      console.warn('Could not save font:', error);
      if (isQuotaError(error)) {
        toast.error('Not enough browser storage for this font.');
        return null;
      }
      unsaved.current.set(name, record);
      toast.warning('The font could not be saved. It will be lost when you close this tab.');
    }
    await changed();
    return name;
  }, [unsaved, changed]);

  const removeFont = useCallback(async (name: string) => {
    unsaved.current.delete(name);
    forgetLegacy(name);
    try {
      await removeStoredFont(name);
    } catch (error) {
      console.warn('Could not delete font:', error);
    }
    await changed();
  }, [unsaved, changed]);

  /** Adds fonts from a backup. Returns how many could not be used. */
  const addFonts = useCallback(async (records: FontRecord[]) => {
    let failed = 0;
    for (const record of records) {
      try {
        await new FontFace(record.name, await record.blob.arrayBuffer()).load();
      } catch {
        failed += 1;
        continue;
      }
      try {
        await saveFont(record);
      } catch (error) {
        console.warn('Could not save font:', error);
        unsaved.current.set(record.name, record);
      }
    }
    await changed();
    return failed;
  }, [unsaved, changed]);

  const fontRecords = useMemo(() => entries.map((entry) => entry.record), [entries]);

  return { fonts, fontRecords, uploadFont, addFonts, removeFont };
}
