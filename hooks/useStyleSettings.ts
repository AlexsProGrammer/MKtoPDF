import { useCallback, useMemo, useRef, useState } from 'react';
import { SettingsHistory } from '../lib/settingsHistory';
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

  // Kept while the window is open.
  const [history] = useState(() => new SettingsHistory<StyleSettings>());
  const [undoSteps, setUndoSteps] = useState(0);
  const restoring = useRef(false);

  const setStyleSettings = useCallback((value: StyleSettings | ((prev: StyleSettings) => StyleSettings)) => {
    setStored((prev: unknown) => {
      const before = load(prev);
      const next = value instanceof Function ? value(before) : value;
      const { customFonts: _runtimeOnly, ...settings } = next;
      const changed = (Object.keys(settings) as (keyof typeof settings)[])
        .filter((key) => JSON.stringify(settings[key]) !== JSON.stringify(before[key]));
      if (changed.length && !restoring.current) {
        history.record(before, changed.join());
        setUndoSteps(history.size);
      }
      // Fonts from an old version that could not be moved yet stay where they are.
      const legacyFonts = rawLegacyFonts();
      return legacyFonts.length ? { ...settings, customFonts: legacyFonts } : settings;
    });
  }, [setStored, history]);

  const undo = useCallback(() => {
    const previous = history.undo();
    if (!previous) return;
    restoring.current = true;
    setStyleSettings(previous);
    restoring.current = false;
    setUndoSteps(history.size);
  }, [history, setStyleSettings]);

  return { styleSettings, undo, canUndo: undoSteps > 0, setStyleSettings, saveFailed, fonts, fontRecords, uploadFont, addFonts, removeFont };
}
