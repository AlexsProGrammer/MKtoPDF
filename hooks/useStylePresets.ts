import { useMemo } from 'react';
import { BUILT_IN_PRESETS, loadPresets, StylePreset, uniqueName } from '../lib/stylePresets';
import { useLocalStorage } from './useLocalStorage';

const PRESETS_KEY = 'MD_STYLE_PRESETS';
const INCLUDED_NAMES = BUILT_IN_PRESETS.map((preset) => preset.name);

/** The user's presets, stored in the browser. No name is ever used twice, so none is replaced. */
export function useStylePresets() {
  const [stored, setStored] = useLocalStorage<unknown>(PRESETS_KEY, []);
  const presets = useMemo(() => loadPresets(stored), [stored]);
  const taken = (list: StylePreset[]) => [...INCLUDED_NAMES, ...list.map((preset) => preset.name)];

  return {
    presets,
    included: BUILT_IN_PRESETS,
    /** Returns the name the preset got. */
    add(preset: StylePreset): string {
      let name = preset.name;
      setStored((previous: unknown) => {
        const list = loadPresets(previous);
        name = uniqueName(preset.name, taken(list));
        const { customFonts: _runtimeOnly, ...settings } = preset.settings;
        return [...list, { name, settings }];
      });
      return name;
    },
    rename(from: string, to: string) {
      if (from === to) return;
      setStored((previous: unknown) => {
        const list = loadPresets(previous);
        const name = uniqueName(to, taken(list.filter((preset) => preset.name !== from)));
        return list.map((preset) => (preset.name === from ? { ...preset, name } : preset));
      });
    },
    remove(name: string) {
      setStored((previous: unknown) => loadPresets(previous).filter((preset) => preset.name !== name));
    },
  };
}
