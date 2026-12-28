import { useCallback, useState } from 'react';
import { useLocalStorage } from './useLocalStorage';

export type RemoteImages = 'ask' | 'always' | 'never';

const CHOICE_KEY = 'MD_REMOTE_IMAGES';
const ALLOWED_KEY = 'MD_REMOTE_ALLOWED';

const isChoice = (value: unknown): value is RemoteImages => value === 'ask' || value === 'always' || value === 'never';
const isIdList = (value: unknown): value is string[] => Array.isArray(value) && value.every((id) => typeof id === 'string');

/**
 * Whether documents may load pictures from other servers. Permissions are kept apart from the
 * documents and the style settings, so that a file or a backup can never bring its own.
 */
export function useRemoteImages(persistent: boolean) {
  const [choice, setChoice] = useLocalStorage<RemoteImages>(CHOICE_KEY, 'ask', isChoice);
  const [stored, setStored] = useLocalStorage<string[]>(ALLOWED_KEY, [], isIdList);
  // Without document storage, the one document gets a new ID on every start.
  const [session, setSession] = useState<string[]>([]);
  const allowed = persistent ? stored : session;

  const allow = useCallback((id: string) => {
    const add = (ids: string[]) => (ids.includes(id) ? ids : [...ids, id]);
    if (persistent) setStored(add);
    else setSession(add);
  }, [persistent, setStored]);

  const isBlocked = useCallback(
    (id: string) => choice === 'never' || (choice === 'ask' && !allowed.includes(id)),
    [choice, allowed],
  );

  return { choice, setChoice, allow, isBlocked };
}
