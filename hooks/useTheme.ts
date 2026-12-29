import { useEffect } from 'react';
import { useLocalStorage } from './useLocalStorage';
import { useMediaQuery } from './useMediaQuery';

export type Theme = 'system' | 'light' | 'dark';

const isTheme = (value: unknown): value is Theme => value === 'system' || value === 'light' || value === 'dark';

/** The app's colors. The paper of the preview and of the export is not affected. */
export function useTheme() {
  const [theme, setTheme] = useLocalStorage<Theme>('MD_THEME', 'system', isTheme);
  const [dimPage, setDimPage] = useLocalStorage<boolean>('MD_DIM_PAGE', false);
  const systemDark = useMediaQuery('(prefers-color-scheme: dark)');
  const isDark = theme === 'dark' || (theme === 'system' && systemDark);

  // public/theme.js sets this before the app starts.
  useEffect(() => {
    document.documentElement.classList.toggle('dark', isDark);
    document.documentElement.classList.toggle('dim-pages', isDark && dimPage);
  }, [isDark, dimPage]);

  return { theme, setTheme, isDark, dimPage, setDimPage };
}
