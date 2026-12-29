import { useCallback, useMemo } from 'react';
import { rawLegacyFonts, SETTINGS_KEY } from '../lib/storage/legacy';
import { paperDefault } from '../lib/paper';
import { loadStyleSettings, StyleSettings } from '../lib/styleSettings';
import { useFonts } from './useFonts';
import { useLocalStorage } from './useLocalStorage';

/** Sliders and color fields change the settings many times a second. */
const SAVE_DELAY_MS = 300;

const load = (stored: unknown) => loadStyleSettings(stored, { pageSize: paperDefault() });

/** The stored style settings, checked and completed, together with the uploaded fonts. */
export function useStyleSettings() {
  const [stored, setStored, saveFailed] = useLocalStorage<unknown>(SETTINGS_KEY, null, undefined, SAVE_DELAY_MS);
  const { fonts, fontRecords, uploadFont, addFonts, removeFont } = useFonts();

  const styleSettings = useMemo<StyleSettings>(
    () => ({ ...load(stored), customFonts: fonts }),
    [stored, fonts]
  );

  const setStyleSettings = useCallback((value: StyleSettings | ((prev: StyleSettings) => StyleSettings)) => {
    setStored((prev: unknown) => {
      const next = value instanceof Function ? value(load(prev)) : value;
      const { customFonts: _runtimeOnly, ...settings } = next;
      // Fonts from an old version that could not be moved yet stay where they are.
      const legacyFonts = rawLegacyFonts();
      return legacyFonts.length ? { ...settings, customFonts: legacyFonts } : settings;
    });
  }, [setStored]);

  return { styleSettings, setStyleSettings, saveFailed, fonts, fontRecords, uploadFont, addFonts, removeFont };
}
