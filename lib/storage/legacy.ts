/**
 * Data written by version 0.7 and older: images and fonts as data URLs in local storage.
 * It is only removed after the database copy has been read back, or when the user deletes it.
 */
import { sanitizeFontName } from '../styleSettings';
import type { FontRecord, ImageRecord } from './db';

export const LEGACY_IMAGES_KEY = 'MD_SESSION_IMAGES';
export const SETTINGS_KEY = 'MD_STYLE_SETTINGS';

export function dataUrlToBlob(url: string): Blob {
  const match = /^data:([^;,]*)((?:;[^;,]*)*),(.*)$/s.exec(url);
  if (!match) throw new Error('Not a data URL');
  const [, type, parameters, payload] = match;
  const text = parameters.includes(';base64') ? atob(payload) : decodeURIComponent(payload);
  if (!text) throw new Error('Empty data URL');
  return new Blob([Uint8Array.from(text, (c) => c.charCodeAt(0))], { type });
}

function readJson(key: string): any {
  try {
    return JSON.parse(localStorage.getItem(key) ?? 'null');
  } catch {
    return null;
  }
}

/** `broken` counts entries that could not be converted. */
export function readLegacyImages(): { records: ImageRecord[]; broken: number } {
  const stored = readJson(LEGACY_IMAGES_KEY);
  const records: ImageRecord[] = [];
  let broken = 0;
  for (const entry of Array.isArray(stored) ? stored : []) {
    try {
      if (typeof entry.id !== 'string') throw new Error('Image without ID');
      const blob = dataUrlToBlob(entry.dataUrl);
      records.push({
        id: entry.id,
        name: String(entry.name ?? entry.id),
        mimeType: String(entry.mimeType ?? blob.type),
        size: blob.size,
        createdAt: Number(entry.createdAt) || 0,
        blob,
      });
    } catch {
      broken += 1;
    }
  }
  return { records, broken };
}

export const rawLegacyFonts = (): any[] => {
  const fonts = readJson(SETTINGS_KEY)?.customFonts;
  return Array.isArray(fonts) ? fonts : [];
};

/** Names that become equal after cleaning get a number, so that no font replaces another. */
function namedLegacyFonts() {
  const used = new Set<string>();
  return rawLegacyFonts().map((entry) => {
    const base = sanitizeFontName(String(entry?.name ?? '')) || 'Font';
    let name = base;
    for (let n = 2; used.has(name); n++) name = `${base} ${n}`;
    used.add(name);
    return { name, entry };
  });
}

export function readLegacyFonts(): { records: FontRecord[]; broken: number } {
  const records: FontRecord[] = [];
  let broken = 0;
  for (const { name, entry } of namedLegacyFonts()) {
    try {
      records.push({ name, createdAt: 0, blob: dataUrlToBlob(entry.dataUrl) });
    } catch {
      broken += 1;
    }
  }
  return { records, broken };
}

/** Called when the user deletes or replaces an image, so that it does not come back. */
export function dropLegacyImage(id: string) {
  const stored = readJson(LEGACY_IMAGES_KEY);
  if (!Array.isArray(stored) || !stored.some((entry) => entry?.id === id)) return;
  localStorage.setItem(LEGACY_IMAGES_KEY, JSON.stringify(stored.filter((entry) => entry?.id !== id)));
}

export function dropLegacyFont(name: string) {
  const named = namedLegacyFonts();
  if (!named.some((font) => font.name === name)) return;
  const customFonts = named.filter((font) => font.name !== name).map((font) => font.entry);
  localStorage.setItem(SETTINGS_KEY, JSON.stringify({ ...readJson(SETTINGS_KEY), customFonts }));
}
