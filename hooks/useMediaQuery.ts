import { useCallback, useSyncExternalStore } from 'react';

/** The window widths at which the layout changes. */
export const PHONE = '(max-width: 767px)';
export const NARROW = '(max-width: 1023px)';

export const matches = (query: string) => typeof window !== 'undefined' && !!window.matchMedia?.(query).matches;

/** True while the media query matches, for example `(max-width: 767px)`. */
export function useMediaQuery(query: string): boolean {
  const subscribe = useCallback((onChange: () => void) => {
    const list = window.matchMedia?.(query);
    list?.addEventListener('change', onChange);
    return () => list?.removeEventListener('change', onChange);
  }, [query]);
  return useSyncExternalStore(subscribe, () => matches(query), () => false);
}
