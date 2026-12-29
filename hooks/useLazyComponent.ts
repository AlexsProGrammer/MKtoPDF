import { ComponentType, useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';

/**
 * Loads a window of the app when it is first opened, and keeps it afterwards.
 * Unlike React.lazy, a failed load can be tried again.
 */
export function useLazyComponent<P>(
  load: () => Promise<ComponentType<P>>,
  wanted: boolean,
  setWanted: (wanted: boolean) => void,
  name: string,
): ComponentType<P> | null {
  const [component, setComponent] = useState<ComponentType<P> | null>(null);
  const loading = useRef(false);

  useEffect(() => {
    if (!wanted || component || loading.current) return;
    loading.current = true;
    load()
      // Wrapped, because a state setter would call a component as an update function.
      .then((loaded) => setComponent(() => loaded))
      .catch((error) => {
        console.warn(`Could not load ${name}:`, error);
        setWanted(false);
        toast.error(`${name} could not be loaded. Check your connection.`, {
          id: `load-${name}`,
          action: { label: 'Try again', onClick: () => setWanted(true) },
        });
      })
      .finally(() => { loading.current = false; });
  }, [wanted, component, load, setWanted, name]);

  return component;
}
