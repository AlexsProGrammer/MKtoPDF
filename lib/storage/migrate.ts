/**
 * Moves images and fonts from local storage into the database. Safe to run again:
 * old data is removed only after every entry was saved and read back.
 */
import { getFont, saveFont } from './fonts';
import { getImage, saveImage } from './images';
import { LEGACY_IMAGES_KEY, SETTINGS_KEY, readLegacyFonts, readLegacyImages } from './legacy';

async function migrateImages() {
  if (localStorage.getItem(LEGACY_IMAGES_KEY) === null) return;
  const { records, broken } = readLegacyImages();
  for (const record of records) await saveImage(record);
  for (const record of records) {
    if ((await getImage(record.id))?.blob.size !== record.blob.size) throw new Error(`Image ${record.id} was not saved`);
  }
  // An unreadable list yields no records; keep it.
  if (!broken && Array.isArray(JSON.parse(localStorage.getItem(LEGACY_IMAGES_KEY)!))) {
    localStorage.removeItem(LEGACY_IMAGES_KEY);
  }
}

async function migrateFonts() {
  const { records, broken } = readLegacyFonts();
  if (!records.length) return;
  for (const record of records) await saveFont(record);
  for (const record of records) {
    if ((await getFont(record.name))?.blob.size !== record.blob.size) throw new Error(`Font ${record.name} was not saved`);
  }
  if (broken) return;
  const { customFonts, ...settings } = JSON.parse(localStorage.getItem(SETTINGS_KEY)!);
  localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
}

/** Never throws. On failure the old data stays and the next start tries again. */
export async function migrateStorage(): Promise<void> {
  for (const migrate of [migrateImages, migrateFonts]) {
    try {
      await migrate();
    } catch (error) {
      console.warn('Could not move stored data:', error);
    }
  }
}
