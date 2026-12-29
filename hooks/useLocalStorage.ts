import { useState, useEffect, useCallback, useRef } from 'react';

/**
 * A hook that persists state to localStorage.
 * Handles hydration to avoid SSR mismatches.
 * The third value is true while the latest value could not be saved.
 * A stored value that fails `isValid` counts as missing.
 * With `delayMs`, saving waits until the value has not changed for that long.
 */
export function useLocalStorage<T>(key: string, initialValue: T, isValid?: (value: unknown) => value is T, delayMs = 0) {
  // Pass initial state function to useState so logic is only executed once
  const [storedValue, setStoredValue] = useState<T>(() => {
    if (typeof window === "undefined") {
      return initialValue;
    }
    try {
      const item = window.localStorage.getItem(key);
      if (!item) return initialValue;
      const value = JSON.parse(item);
      return !isValid || isValid(value) ? value : initialValue;
    } catch (error) {
      console.warn(`Error reading localStorage key "${key}":`, error);
      return initialValue;
    }
  });
  const [saveFailed, setSaveFailed] = useState(false);
  // Updated at once, so that two updates in a row build on each other.
  const latest = useRef(storedValue);
  const failed = useRef(false);
  const pending = useRef<ReturnType<typeof setTimeout> | null>(null);

  const save = useCallback(() => {
    if (pending.current) clearTimeout(pending.current);
    pending.current = null;
    try {
      window.localStorage.setItem(key, JSON.stringify(latest.current));
      failed.current = false;
    } catch (error) {
      console.warn(`Error setting localStorage key "${key}":`, error);
      failed.current = true;
    }
    setSaveFailed(failed.current);
  }, [key]);

  // A delayed value is saved before the page can be closed.
  useEffect(() => {
    if (!delayMs) return;
    const flush = () => { if (pending.current) save(); };
    const onVisibilityChange = () => { if (document.visibilityState === 'hidden') flush(); };
    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('pagehide', flush);
    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('pagehide', flush);
      flush();
    };
  }, [delayMs, save]);

  // Return a wrapped version of useState's setter function that
  // persists the new value to localStorage.
  const setValue = useCallback((value: T | ((val: T) => T)) => {
    // Allow value to be a function so we have same API as useState
    const next = value instanceof Function ? value(latest.current) : value;
    latest.current = next;
    setStoredValue(next);
    if (!delayMs) {
      save();
      return;
    }
    if (pending.current) clearTimeout(pending.current);
    pending.current = setTimeout(save, delayMs);
  }, [delayMs, save]);

  // Listen for changes in other tabs/windows
  useEffect(() => {
    const handleStorageChange = (e: StorageEvent) => {
      // While saving fails, the value here is the only copy and must not be replaced.
      if (e.key === key && e.newValue && !failed.current) {
        try {
          const value = JSON.parse(e.newValue);
          if (isValid && !isValid(value)) return;
          // The other tab is newer than a value still waiting to be saved here.
          if (pending.current) clearTimeout(pending.current);
          pending.current = null;
          latest.current = value;
          setStoredValue(value);
        } catch (error) {
          console.error("Error parsing storage event value:", error);
        }
      }
    };

    window.addEventListener('storage', handleStorageChange);
    return () => window.removeEventListener('storage', handleStorageChange);
  }, [key, isValid]);

  return [storedValue, setValue, saveFailed] as const;
}
